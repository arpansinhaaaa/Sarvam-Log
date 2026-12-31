"""POST /api/transcribe — voice questions via Sarvam speech-to-text (public, rate-limited).

The audio clip is forwarded to Sarvam's REST speech-to-text endpoint and is
never written to disk or the database. The response carries only the
transcript and the detected language code.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, File, Form, Request, UploadFile

from app.core.config import settings
from app.core.errors import error_response
from app.core.rate_limit import RateLimitExceeded, check_rate_limit, client_ip
from app.schemas.transcribe import TranscribeResponse
from app.services.sarvam_client import SarvamClient, SarvamError

logger = logging.getLogger("sarvam_intelligence.transcribe_route")

router = APIRouter()

# Base MIME types the Sarvam REST speech-to-text endpoint accepts that a
# browser MediaRecorder can produce (WebM/Opus, MP4/M4A, WAV, MP3, OGG/Opus).
ALLOWED_AUDIO_TYPES = {
    "audio/webm",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/wav",
    "audio/x-wav",
    "audio/mpeg",
    "audio/ogg",
    "video/webm",
}


def _base_content_type(content_type: str | None) -> str:
    return (content_type or "").split(";", 1)[0].strip().lower()


@router.post("/transcribe", response_model=None)
async def transcribe(
    request: Request,
    file: UploadFile = File(...),
    language_code: str = Form(default="unknown"),
):
    try:
        await check_rate_limit(
            "transcribe", client_ip(request), settings.transcribe_rate_limit_per_minute
        )
    except RateLimitExceeded as exc:
        response = error_response("rate_limited", "Too many requests; please retry shortly.", 429)
        response.headers["Retry-After"] = str(exc.retry_after_seconds)
        return response

    content_type = _base_content_type(file.content_type)
    if content_type not in ALLOWED_AUDIO_TYPES:
        return error_response(
            "unsupported_audio",
            "Unsupported audio format. Please record a short clip in your browser.",
            422,
        )

    audio = await file.read(settings.transcribe_max_bytes + 1)
    if not audio:
        return error_response("empty_audio", "The audio clip was empty. Please try again.", 422)
    if len(audio) > settings.transcribe_max_bytes:
        return error_response(
            "audio_too_large",
            "The audio clip is too large. Please keep recordings under 30 seconds.",
            413,
        )

    client = SarvamClient()
    try:
        result = await client.speech_to_text(
            audio=audio,
            filename=file.filename or "question.webm",
            content_type=content_type,
            language_code=language_code or "unknown",
        )
    except SarvamError as exc:
        logger.warning("Transcription failed: %s: %s", exc.code, exc.message)
        status_code = 503 if exc.code == "provider_not_configured" else 502
        return error_response(exc.code, exc.message, status_code)

    return TranscribeResponse(
        transcript=result["transcript"],
        language_code=result.get("language_code"),
    )
