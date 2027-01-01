"""Deprecation migration guides extracted from indexed documents."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import insights as insights_repo
from app.db.session import get_db
from app.schemas.insights import DeprecationPage

router = APIRouter()


@router.get("/deprecations", response_model=DeprecationPage)
async def deprecations(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    q: str | None = Query(default=None, max_length=200),
    db: AsyncSession = Depends(get_db),
) -> DeprecationPage:
    return await cached(
        f"deprecations:{page}:{per_page}:{q or ''}",
        settings.browse_cache_ttl_seconds,
        lambda: insights_repo.list_deprecations(db, page, per_page, q),
    )
