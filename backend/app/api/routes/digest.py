"""Weekly digest route: top changes for one ISO week (shareable link)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import insights as insights_repo
from app.db.session import get_db
from app.schemas.insights import DigestOut

router = APIRouter()


@router.get("/digest", response_model=DigestOut)
async def digest(
    week: str | None = Query(default=None, max_length=16),
    db: AsyncSession = Depends(get_db),
) -> DigestOut:
    try:
        return await cached(
            f"digest:{week or 'current'}",
            settings.browse_cache_ttl_seconds,
            lambda: insights_repo.get_digest(db, week),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
