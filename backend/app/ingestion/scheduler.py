"""Optional in-process scheduler.

The architecture-approved scheduling strategy is GitHub Actions calling the
protected admin sync endpoint. This scheduler is an optional fallback for hosts
without an external cron: it periodically runs ingestion due per source
cadence. The database remains the only persistent store either way.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone

from app.core.config import settings
from app.db.session import get_session_factory

logger = logging.getLogger("sarvam_intelligence.scheduler")

_task: asyncio.Task | None = None


async def _loop() -> None:
    interval = max(5, settings.scheduler_interval_minutes) * 60
    logger.info("In-process scheduler enabled: checking every %ss", interval)
    while True:
        try:
            await asyncio.sleep(interval)
            await run_due_sync()
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - the loop must survive run failures
            logger.warning("Scheduled ingestion failed: %s", exc)


async def run_due_sync() -> dict | None:
    """Run ingestion when any source's check interval has elapsed."""
    from sqlalchemy import select

    from app.db.models import Source
    from app.ingestion.pipeline import run_ingestion
    from app.ingestion.fetcher import Fetcher
    from app.ingestion.github import GitHubClient

    factory = get_session_factory()
    async with factory() as db:
        result = await db.execute(select(Source).where(Source.is_active.is_(True)))
        sources = list(result.scalars().all())
        now = datetime.now(timezone.utc)
        due = any(
            s.last_checked_at is None
            or (now - s.last_checked_at.replace(tzinfo=timezone.utc)) >= timedelta(hours=s.check_interval_hours)
            for s in sources
        )
    if not due:
        return None

    from app.ingestion.pipeline import run_once

    return await run_once(trigger="scheduled")


def start() -> None:
    global _task
    if not settings.scheduler_enabled:
        return
    if _task is None or _task.done():
        _task = asyncio.get_event_loop().create_task(_loop())


async def stop() -> None:
    global _task
    if _task is not None:
        _task.cancel()
        try:
            await _task
        except asyncio.CancelledError:
            pass
        _task = None
