"""Health check: lightweight DB connectivity + ingestion freshness."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models import IngestionJob
from app.db.session import get_db
from app.schemas.common import HealthResponse

router = APIRouter()


@router.get("/health", response_model=HealthResponse)
async def health(db: AsyncSession = Depends(get_db)) -> HealthResponse:
    database = "up"
    last_sync: datetime | None = None
    job_counts: dict[str, int] = {}
    try:
        # One grouped query covers connectivity, job counts and the latest
        # completed sync (previously three round trips per health check).
        rows = await db.execute(
            select(
                IngestionJob.status,
                func.count(),
                func.max(IngestionJob.completed_at),
            ).group_by(IngestionJob.status)
        )
        for status, count, max_completed in rows.all():
            job_counts[status] = count
            if status == "completed" and max_completed is not None:
                last_sync = max_completed
        if last_sync and last_sync.tzinfo is None:
            last_sync = last_sync.replace(tzinfo=timezone.utc)
    except Exception:  # noqa: BLE001 - health must never raise
        database = "down"

    return HealthResponse(
        status="ok" if database == "up" else "degraded",
        environment=settings.environment,
        database=database,
        last_successful_sync_at=last_sync,
        ingestion_job_counts=job_counts,
    )
