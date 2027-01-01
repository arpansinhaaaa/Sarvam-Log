"""Selective query translation for cross-language retrieval.

Most indexed Sarvam documentation is English. A non-English question is translated
to English so keyword retrieval works well and so English-source embeddings match.
The original query embedding is still used in parallel, and translation failures
degrade gracefully: retrieval continues with the original query only.
"""

from __future__ import annotations

import logging

from app.services.language import needs_translation
from app.services.sarvam_client import SarvamClient, SarvamError

logger = logging.getLogger("sarvam_intelligence.translation")


class TranslationResult:
    def __init__(self, translated: str | None, used: bool, error: str | None = None) -> None:
        self.translated = translated
        self.used = used
        self.error = error


class TranslationService:
    def __init__(self, client: SarvamClient | None = None) -> None:
        self._client = client

    @property
    def client(self) -> SarvamClient:
        if self._client is None:
            self._client = SarvamClient()
        return self._client

    async def translate_query_to_english(self, question: str, detected_language: str) -> TranslationResult:
        """Translate the question to English when the detected language needs it.

        Never raises: on provider failure the pipeline proceeds with the original
        question embedding only (the error is recorded in retrieval metadata).
        """
        if not needs_translation(detected_language):
            return TranslationResult(None, used=False)
        if not self.client.configured:
            return TranslationResult(None, used=False, error="provider_not_configured")
        try:
            translated = await self.client.translate(
                question, source_language_code=detected_language, target_language_code="en-IN"
            )
            return TranslationResult(translated, used=True)
        except SarvamError as exc:
            logger.warning("Query translation failed (%s); using original query only", exc.code)
            return TranslationResult(None, used=False, error=exc.code)
