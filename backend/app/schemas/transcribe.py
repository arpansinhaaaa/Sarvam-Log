"""Schema for voice question transcription."""

from __future__ import annotations

from pydantic import BaseModel


class TranscribeResponse(BaseModel):
    transcript: str
    language_code: str | None = None
