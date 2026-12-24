"""Health check: lightweight DB connectivity + ingestion freshness."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.schemas.common import HealthResponse
from app.core.config import settings
from datetime import datetime, timezone

router = APIRouter()


@router.get("/health", response_model=HealthResponse)
async def health(db: AsyncSession = Depends(get_db)) -> HealthResponse:
    database = "up"
    last_sync: datetime | None = None
    job_counts: dict[str, int] = {}
    try:
        await db.execute(text("SELECT 1"))
        from sqlalchemy import func, select

        from app.db.models import IngestionJob

        rows = await db.execute(
            select(IngestionJob.status, func.count()).group_by(IngestionJob.status)
        )
        job_counts = {status: count for status, count in rows.all()}
        last = await db.execute(
            select(IngestionJob.completed_at)
            .where(IngestionJob.status == "completed")
            .order_by(IngestionJob.completed_at.desc())
            .limit(1)
        )
        last_sync = last.scalar_one_or_none()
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
