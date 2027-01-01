"""Health check: lightweight DB connectivity + ingestion freshness."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models import IngestionJob
from app.db.session import get_db
from app.schemas.common import HealthResponse
from app.services.freshness import index_health, last_successful_sync_at

router = APIRouter()


@router.get("/health", response_model=HealthResponse)
async def health(db: AsyncSession = Depends(get_db)) -> HealthResponse:
    database = "up"
    last_sync: datetime | None = None
    job_counts: dict[str, int] = {}
    health_info: dict = {}
    try:
        # One grouped query covers connectivity and job counts; the shared
        # freshness helper supplies the latest successful sync timestamp.
        rows = await db.execute(
            select(IngestionJob.status, func.count()).group_by(IngestionJob.status)
        )
        for status, count in rows.all():
            job_counts[status] = count
        last_sync = await last_successful_sync_at(db)
        health_info = await index_health(db)
    except Exception:  # noqa: BLE001 - health must never raise
        database = "down"

    return HealthResponse(
        status="ok" if database == "up" else "degraded",
        environment=settings.environment,
        database=database,
        last_successful_sync_at=last_sync,
        ingestion_job_counts=job_counts,
        documents_total=health_info.get("documents_total", 0),
        sources_total=health_info.get("sources_total", 0),
        sources_active=health_info.get("sources_active", 0),
        sources_healthy=health_info.get("sources_healthy", 0),
        sources_stale=health_info.get("sources_stale", 0),
        sources_failed=health_info.get("sources_failed", 0),
        sources_zero_documents=health_info.get("sources_zero_documents", 0),
        last_job=health_info.get("last_job"),
    )
