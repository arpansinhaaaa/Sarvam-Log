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


def source_health(source: Source, now: datetime | None = None) -> tuple[bool, bool]:
    """Return (stale, failed) for one source using the shared definition.

    Each enabled source is in exactly one state: failed (its last failure is
    newer than its last successful sync), stale (no successful sync within
    twice its check interval), or healthy (neither). Failed takes precedence
    over stale so the counts never overlap. Inactive sources are neither.
    """
    if not source.is_active:
        return False, False
    now = now or datetime.now(timezone.utc)
    last_success = _aware(source.last_successful_sync_at)
    last_failure = _aware(source.last_failure_at)
    failed = last_failure is not None and (last_success is None or last_failure > last_success)
    if failed:
        return False, True
    stale = last_success is None or (now - last_success) > timedelta(
        hours=max(1, source.check_interval_hours) * 2
    )
    return stale, False


async def index_health(db: AsyncSession) -> dict:
    """Source staleness/failure counts and the latest ingestion job.

    Each enabled source is counted in exactly one bucket: failed (last failure
    newer than last success), stale (no successful sync within twice its check
    interval), or healthy (neither). Healthy + stale + failed equals the number
    of enabled sources.
    """
    now = datetime.now(timezone.utc)
    sources = (await db.execute(select(Source))).scalars().all()
    stale = 0
    failed = 0
    healthy = 0
    for source in sources:
        if not source.is_active:
            continue
        is_stale, is_failed = source_health(source, now)
        if is_failed:
            failed += 1
        elif is_stale:
            stale += 1
        else:
            healthy += 1
    last_job = (
        await db.execute(
            select(IngestionJob).order_by(IngestionJob.started_at.desc()).limit(1)
        )
    ).scalar_one_or_none()
    documents_total = (
        await db.execute(select(func.count()).select_from(Document))
    ).scalar() or 0
    doc_counts = dict(
        (
            await db.execute(
                select(Document.source_id, func.count()).group_by(Document.source_id)
            )
        ).all()
    )
    zero_documents = sum(1 for source in sources if doc_counts.get(source.id, 0) == 0)
    return {
        "documents_total": documents_total,
        "sources_total": len(sources),
        "sources_active": sum(1 for source in sources if source.is_active),
        "sources_healthy": healthy,
        "sources_stale": stale,
        "sources_failed": failed,
        "sources_zero_documents": zero_documents,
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
