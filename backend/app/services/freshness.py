"""Shared freshness definition for health, sources and ingestion summaries.

A run that finished with some page-level errors still advanced the index, so
both `completed` and `completed_with_errors` count as a successful sync. The
health endpoint, the Sources index-health summary and the admin ingestion
summary all read the same value so the site never shows conflicting dates.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Document, IngestionJob, Source

SUCCESSFUL_JOB_STATUSES = ("completed", "completed_with_errors")


def _aware(value: datetime | None) -> datetime | None:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


async def last_successful_sync_at(db: AsyncSession) -> datetime | None:
    result = await db.execute(
        select(func.max(IngestionJob.completed_at)).where(
            IngestionJob.status.in_(SUCCESSFUL_JOB_STATUSES)
        )
    )
    return _aware(result.scalar())


async def index_health(db: AsyncSession) -> dict:
    """Source staleness/failure counts and the latest ingestion job.

    A source is stale when its last successful sync is older than twice its
    check interval (or it has never synced); failed when its last failure is
    newer than its last successful sync.
    """
    now = datetime.now(timezone.utc)
    sources = (await db.execute(select(Source))).scalars().all()
    stale = 0
    failed = 0
    for source in sources:
        if not source.is_active:
            continue
        last_success = _aware(source.last_successful_sync_at)
        last_failure = _aware(source.last_failure_at)
        if last_success is None or (now - last_success) > timedelta(
            hours=max(1, source.check_interval_hours) * 2
        ):
            stale += 1
        if last_failure is not None and (last_success is None or last_failure > last_success):
            failed += 1
    last_job = (
        await db.execute(
            select(IngestionJob).order_by(IngestionJob.started_at.desc()).limit(1)
        )
    ).scalar_one_or_none()
    documents_total = (
        await db.execute(select(func.count()).select_from(Document))
    ).scalar() or 0
    return {
        "documents_total": documents_total,
        "sources_total": len(sources),
        "sources_active": sum(1 for source in sources if source.is_active),
        "sources_stale": stale,
        "sources_failed": failed,
        "last_job_status": last_job.status if last_job else None,
        "last_job_completed_at": _aware(last_job.completed_at) if last_job else None,
        "last_job": (
            {
                "status": last_job.status,
                "trigger": last_job.trigger,
                "started_at": _aware(last_job.started_at),
                "completed_at": _aware(last_job.completed_at),
                "pages_processed": last_job.pages_processed,
                "pages_changed": last_job.pages_changed,
            }
            if last_job
            else None
        ),
    }
