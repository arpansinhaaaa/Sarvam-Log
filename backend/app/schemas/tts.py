"""Schemas for answer text-to-speech."""

from __future__ import annotations

from pydantic import BaseModel, Field


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20_000)
    language_code: str = Field(default="en-IN", max_length=16)


class TtsResponse(BaseModel):
    audio_base64: str
    mime_type: str = "audio/wav"
    language_code: str
