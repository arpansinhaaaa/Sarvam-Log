"""Public index statistics for the case study metrics."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import insights as insights_repo
from app.db.session import get_db
from app.schemas.insights import StatsOut

router = APIRouter()


@router.get("/stats", response_model=StatsOut)
async def stats(db: AsyncSession = Depends(get_db)) -> StatsOut:
    return await cached(
        "stats:v2:all",
        settings.browse_cache_ttl_seconds,
        lambda: insights_repo.get_stats(db),
    )
