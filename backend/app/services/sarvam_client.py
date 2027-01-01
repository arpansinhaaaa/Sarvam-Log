"""Central server-side Sarvam AI client.

Every Sarvam API call in the application originates here. The module owns:

- Base URL and model IDs (configurable, PRD defaults).
- Authentication (the `api-subscription-key` header).
- Timeouts and bounded retries with exponential backoff.
- Error mapping to typed exceptions.
- Request/response validation.

Verified API behaviour (docs.sarvam.ai, 2026-12-22; see docs/TECHNICAL_RESEARCH.md):

- Chat: POST /v2/chat/completions — OpenAI-compatible. Auth failures return
  403 with error.code "invalid_api_key_error". Unknown model IDs return 404
  "not_found_error". Overload returns 503. Rate limits return 429
  "rate_limit_exceeded_error". 402 "insufficient_quota_error" must not be retried.
- Embeddings: POST /v2/embeddings — OpenAI-compatible; model `embeddinggemma-2`
  returns 768-dimension unit vectors; task prefixes must be prepended by the caller.
- Translate: POST /translate — model `sarvam-translate:v1`; input capped at
  2,000 characters; `source_language_code` must be a concrete code such as
  `hi-IN` (the live API rejects `"auto"` with 400); response field
  `translated_text`.

The client takes an injectable httpx transport so tests mock the HTTP layer
without any network access or credit spend.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger("sarvam_intelligence.sarvam")

_RETRYABLE_STATUS = {429, 502, 503, 504}
_NON_RETRYABLE_CODES = {"insufficient_quota_error", "invalid_api_key_error", "not_found_error"}


class SarvamError(Exception):
    """Provider error with a public-safe message and a machine-readable code."""

    def __init__(self, code: str, message: str, status_code: int | None = None) -> None:
        self.code = code
        self.message = message
        self.status_code = status_code
        super().__init__(message)


class SarvamAuthError(SarvamError):
    pass


class SarvamNotConfigured(SarvamError):
    """Raised when live provider calls are attempted without an API key."""

    def __init__(self, capability: str) -> None:
        super().__init__(
            "provider_not_configured",
            f"SARVAM_API_KEY is not configured; {capability} is unavailable on this deployment.",
        )


def _headers(api_key: str, *, json_content: bool = True) -> dict[str, str]:
    headers = {"api-subscription-key": api_key}
    if json_content:
        headers["Content-Type"] = "application/json"
    return headers


def _parse_error_body(body: str) -> tuple[str, str]:
    """Extract (code, message) from a Sarvam/OpenAI-style error body."""
    try:
        data = json.loads(body) if body else {}
    except json.JSONDecodeError:
        return "provider_error", (body or "Provider returned an error.")[:300]
    error = data.get("error", data) if isinstance(data, dict) else {}
    if isinstance(error, dict):
        code = str(error.get("code", "provider_error"))
        message = str(error.get("message") or error.get("detail") or "Provider returned an error.")
        return code, message
    detail = data.get("detail") if isinstance(data, dict) else None
    if detail:
        return "provider_error", str(detail)
    return "provider_error", "Provider returned an error."


class SarvamClient:
    """Async client for the three Sarvam capabilities this product uses."""

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        timeout: float | None = None,
        max_retries: int | None = None,
    ) -> None:
        self._api_key = api_key if api_key is not None else settings.sarvam_api_key
        self._base_url = (base_url or settings.sarvam_api_base_url).rstrip("/")
        self._transport = transport
        self._timeout = timeout if timeout is not None else settings.sarvam_timeout_seconds
        self._max_retries = max_retries if max_retries is not None else settings.sarvam_max_retries

    @property
    def configured(self) -> bool:
        return bool(self._api_key)

    def _require_key(self, capability: str) -> str:
        if not self._api_key:
            raise SarvamNotConfigured(capability)
        return self._api_key

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=self._base_url,
            timeout=self._timeout,
            transport=self._transport,  # None -> real network transport
        )

    async def _request(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None,
        capability: str,
        *,
        files: dict[str, Any] | None = None,
        data: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """POST JSON or multipart with bounded retries; map provider errors to typed exceptions."""
        api_key = self._require_key(capability)
        attempt = 0
        is_multipart = files is not None or data is not None
        headers = _headers(api_key, json_content=not is_multipart)
        async with self._client() as client:
            while True:
                attempt += 1
                try:
                    if is_multipart:
                        response = await client.request(
                            method, path, headers=headers, data=data, files=files
                        )
                    else:
                        response = await client.request(
                            method, path, headers=headers, json=payload
                        )
                except httpx.TimeoutException as exc:
                    if attempt > self._max_retries:
                        raise SarvamError("provider_timeout", f"Provider request timed out: {exc}") from exc
                    await asyncio.sleep(min(2 ** attempt, 8))
                    continue
                except httpx.TransportError as exc:
                    if attempt > self._max_retries:
                        raise SarvamError("provider_unreachable", f"Provider network error: {exc}") from exc
                    await asyncio.sleep(min(2 ** attempt, 8))
                    continue

                if response.status_code < 400:
                    try:
                        return response.json()
                    except json.JSONDecodeError as exc:
                        raise SarvamError("provider_error", "Provider returned a non-JSON body.") from exc

                code, message = _parse_error_body(response.text)

                if response.status_code == 403 and code == "invalid_api_key_error":
                    raise SarvamAuthError(code, "Sarvam API rejected the configured key.")
                if code in _NON_RETRYABLE_CODES:
                    raise SarvamError(code, message, response.status_code)
                if response.status_code in _RETRYABLE_STATUS and attempt <= self._max_retries:
                    logger.warning(
                        "Sarvam %s returned %s (attempt %s); retrying",
                        path, response.status_code, attempt,
                    )
                    await asyncio.sleep(min(2 ** attempt, 8))
                    continue
                raise SarvamError(code or "provider_error", message, response.status_code)

    # --- Chat completions (Sarvam 105B) ---

    async def chat_completion(
        self,
        messages: list[dict[str, str]],
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
        reasoning_effort: str | None = "low",
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": model or settings.sarvam_chat_model,
            "messages": messages,
            "max_tokens": max_tokens or settings.chat_max_tokens,
        }
        if temperature is not None:
            payload["temperature"] = temperature
        if reasoning_effort is None:
            # Request no thinking (the documented off-switch). Measured live
            # (2026-12-23): the API accepts it but sarvam-105b still reasons,
            # and reasoning tokens count toward max_tokens, so callers must
            # budget for reasoning + answer (settings.chat_max_tokens).
            payload["reasoning_effort"] = None
        else:
            payload["reasoning_effort"] = reasoning_effort
        data = await self._request("POST", "/v2/chat/completions", payload, "answer generation")
        choices = data.get("choices") or []
        if not choices or not isinstance(choices, list):
            raise SarvamError("provider_error", "Provider chat response had no choices.")
        content = choices[0].get("message", {}).get("content")
        if not isinstance(content, str) or not content.strip():
            # finish_reason distinguishes budget exhaustion ("length") from a
            # genuinely empty provider response ("stop") at a glance in logs.
            finish_reason = choices[0].get("finish_reason")
            raise SarvamError(
                "provider_error",
                f"Provider chat response had no content (finish_reason={finish_reason}).",
            )
        return data

    # --- Embeddings (EmbeddingGemma 2) ---

    async def embed(self, inputs: list[str]) -> list[list[float]]:
        """Embed prefixed strings; returns one 768-dim unit vector per input, in order.

        The caller is responsible for the official task prefixes:
          query:    "task: search result | query: {text}"
          document: "title: {title} | text: {content}"
        """
        if not inputs:
            return []
        payload = {"model": settings.sarvam_embedding_model, "input": inputs}
        data = await self._request("POST", "/v2/embeddings", payload, "embeddings")
        rows = data.get("data") or []
        if len(rows) != len(inputs):
            raise SarvamError(
                "provider_error",
                f"Provider returned {len(rows)} embeddings for {len(inputs)} inputs.",
            )
        vectors: list[list[float]] = []
        for row in sorted(rows, key=lambda r: r.get("index", 0)):
            vector = row.get("embedding")
            if not isinstance(vector, list) or not vector:
                raise SarvamError("provider_error", "Provider embedding response was empty.")
            if len(vector) != settings.embedding_dimensions:
                raise SarvamError(
                    "provider_error",
                    f"Provider returned a {len(vector)}-dimensional vector; "
                    f"expected {settings.embedding_dimensions}.",
                )
            vectors.append([float(x) for x in vector])
        return vectors

    # --- Translation (Sarvam-Translate) ---

    async def translate(
        self,
        text: str,
        source_language_code: str,
        target_language_code: str = "en-IN",
    ) -> str:
        if not text.strip():
            return text
        if len(text) > 2000:  # Verified per-request cap for sarvam-translate:v1.
            text = text[:2000]
        payload = {
            "input": text,
            "source_language_code": source_language_code,
            "target_language_code": target_language_code,
            "model": settings.sarvam_translation_model,
        }
        data = await self._request("POST", "/translate", payload, "translation")
        translated = data.get("translated_text")
        if not isinstance(translated, str) or not translated.strip():
            raise SarvamError("provider_error", "Provider translation response was empty.")
        return translated

    # --- Speech to text (Saaras) ---

    async def speech_to_text(
        self,
        audio: bytes,
        filename: str,
        content_type: str,
        language_code: str = "unknown",
        model: str | None = None,
        mode: str = "transcribe",
    ) -> dict[str, Any]:
        """Transcribe a short clip (REST limit: 30 seconds) with Saaras.

        Returns the transcript and the detected language code. An empty
        transcript is returned as-is (silence is not a provider error); the
        caller decides how to present it.
        """
        if not audio:
            raise SarvamError("invalid_audio", "The audio clip was empty.")
        form = {
            "model": model or settings.sarvam_speech_model,
            "mode": mode,
            "language_code": language_code or "unknown",
        }
        files = {
            "file": (
                filename or "question.webm",
                audio,
                content_type or "application/octet-stream",
            )
        }
        data = await self._request(
            "POST", "/speech-to-text", None, "speech-to-text", files=files, data=form
        )
        transcript = data.get("transcript")
        if not isinstance(transcript, str):
            raise SarvamError(
                "provider_error", "Provider speech-to-text response had no transcript."
            )
        detected = data.get("language_code")
        return {
            "transcript": transcript.strip(),
            "language_code": detected if isinstance(detected, str) else None,
        }

    # --- Text to speech (Bulbul) ---

    async def text_to_speech(
        self,
        text: str,
        language_code: str = "en-IN",
        model: str | None = None,
        speaker: str | None = None,
        pace: float | None = None,
        output_audio_codec: str = "wav",
        speech_sample_rate: int | None = None,
    ) -> list[bytes]:
        """Convert text to speech with Bulbul; returns decoded audio segments.

        The REST endpoint accepts up to 2,500 characters per request and
        returns base64-encoded audio items. Callers chunk longer text and
        assemble the segments.
        """
        if not text.strip():
            raise SarvamError("invalid_text", "The text to speak was empty.")
        payload: dict[str, Any] = {
            "text": text,
            "language_code": language_code,
            "model": model or settings.sarvam_tts_model,
            "output_audio_codec": output_audio_codec,
        }
        chosen_speaker = speaker if speaker is not None else settings.sarvam_tts_speaker
        if chosen_speaker:
            payload["speaker"] = chosen_speaker
        if pace is not None:
            payload["pace"] = pace
        if speech_sample_rate is not None:
            payload["speech_sample_rate"] = speech_sample_rate
        data = await self._request("POST", "/text-to-speech", payload, "text-to-speech")
        audios = data.get("audios")
        if not isinstance(audios, list) or not audios:
            raise SarvamError("provider_error", "Provider text-to-speech response had no audio.")
        segments: list[bytes] = []
        for item in audios:
            if not isinstance(item, str) or not item:
                raise SarvamError(
                    "provider_error", "Provider text-to-speech returned an empty audio item."
                )
            try:
                segments.append(base64.b64decode(item))
            except Exception as exc:  # noqa: BLE001 - malformed provider payload
                raise SarvamError(
                    "provider_error", "Provider text-to-speech returned invalid audio."
                ) from exc
        return segments
