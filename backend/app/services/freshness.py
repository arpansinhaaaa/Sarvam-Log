"""Shared freshness definition for health, sources and ingestion summaries.

A run that finished with some page-level errors still advanced the index, so
both `completed` and `completed_with_errors` count as a successful sync. The
health endpoint, the Sources index-health summary and the admin ingestion
summary all read the same value so the site never shows conflicting dates.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import IngestionJob

SUCCESSFUL_JOB_STATUSES = ("completed", "completed_with_errors")


async def last_successful_sync_at(db: AsyncSession) -> datetime | None:
    result = await db.execute(
        select(func.max(IngestionJob.completed_at)).where(
            IngestionJob.status.in_(SUCCESSFUL_JOB_STATUSES)
        )
    )
    value = result.scalar()
    if value is not None and value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value
