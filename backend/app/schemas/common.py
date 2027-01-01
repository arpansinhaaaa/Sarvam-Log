"""Shared schema helpers and supported languages."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict

# The six MVP languages fixed by PRD §6. Script names are used by the frontend selector.
SUPPORTED_LANGUAGES: dict[str, str] = {
    "en-IN": "English",
    "hi-IN": "हिन्दी (Hindi)",
    "bn-IN": "বাংলা (Bengali)",
    "ta-IN": "தமிழ் (Tamil)",
    "pa-IN": "ਪੰਜਾਬੀ (Punjabi)",
    "mr-IN": "मराठी (Marathi)",
}

DEFAULT_LANGUAGE = "en-IN"


class OrmModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PageMeta(BaseModel):
    page: int
    per_page: int
    total: int


class HealthResponse(BaseModel):
    status: str
    environment: str
    database: str
    last_successful_sync_at: datetime | None = None
    ingestion_job_counts: dict[str, int] | None = None
    documents_total: int = 0
    sources_total: int = 0
    sources_active: int = 0
    sources_healthy: int = 0
    sources_stale: int = 0
    sources_failed: int = 0
    sources_zero_documents: int = 0
    last_job: dict | None = None
