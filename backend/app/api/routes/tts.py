"""POST /api/tts — listen to an answer via Sarvam text-to-speech (public, rate-limited).

The answer text is cleaned, chunked to the provider's per-request limit, and
synthesized with Bulbul. The returned WAV is assembled in memory and sent to
the browser as base64; nothing is written to disk or the database.
"""

from __future__ import annotations

import base64
import logging

from fastapi import APIRouter, Request

from app.core.config import settings
from app.core.errors import error_response
from app.core.rate_limit import RateLimitExceeded, check_rate_limit, client_ip
from app.schemas.tts import TtsRequest, TtsResponse
from app.services.sarvam_client import SarvamClient, SarvamError
from app.services.tts import chunk_text, concatenate_wav, plain_text_for_speech

logger = logging.getLogger("sarvam_intelligence.tts_route")

router = APIRouter()

# Sarvam REST accepts up to 2,500 characters per request; keep headroom.
_CHUNK_CHARS = 2400


@router.post("/tts", response_model=None)
async def tts(request: Request, payload: TtsRequest):
    try:
        await check_rate_limit("tts", client_ip(request), settings.tts_rate_limit_per_minute)
    except RateLimitExceeded as exc:
        response = error_response("rate_limited", "Too many requests; please retry shortly.", 429)
        response.headers["Retry-After"] = str(exc.retry_after_seconds)
        return response

    text = plain_text_for_speech(payload.text)
    if not text:
        return error_response("empty_text", "There is no speakable text in this answer.", 422)
    if len(text) > settings.tts_max_chars:
        text = text[: settings.tts_max_chars]

    chunks = chunk_text(text, max_chars=_CHUNK_CHARS)
    client = SarvamClient()
    segments: list[bytes] = []
    try:
        for chunk in chunks:
            segments.extend(
                await client.text_to_speech(
                    chunk,
                    language_code=payload.language_code,
                    speech_sample_rate=settings.sarvam_tts_sample_rate,
                )
            )
    except SarvamError as exc:
        logger.warning("Text-to-speech failed: %s: %s", exc.code, exc.message)
        status_code = 503 if exc.code == "provider_not_configured" else 502
        return error_response(exc.code, exc.message, status_code)

    try:
        audio = concatenate_wav(segments)
    except ValueError:
        logger.warning("Text-to-speech returned inconsistent audio segments")
        return error_response("provider_error", "The generated audio could not be assembled.", 502)

    return TtsResponse(
        audio_base64=base64.b64encode(audio).decode("ascii"),
        mime_type="audio/wav",
        language_code=payload.language_code,
    )
