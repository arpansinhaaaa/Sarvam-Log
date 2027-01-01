"""Change Tracker routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import browse
from app.db.repositories.browse import UPDATE_FILTERS
from app.db.session import get_db
from app.schemas.browse import ChangeDetail, ChangeOut, ChangePage

router = APIRouter()


@router.get("/changes", response_model=ChangePage)
async def changes(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    category: str = Query(default="all", max_length=32),
    q: str | None = Query(default=None, max_length=200),
    source: str | None = Query(default=None, max_length=200),
    db: AsyncSession = Depends(get_db),
) -> ChangePage:
    if category not in UPDATE_FILTERS:
        raise HTTPException(status_code=422, detail=f"Unknown category filter: {category}")
    return await cached(
        f"changes:{page}:{per_page}:{category}:{q or ''}:{source or ''}",
        settings.browse_cache_ttl_seconds,
        lambda: browse.list_changes(db, page, per_page, category, q, source),
    )


@router.get("/changes/{change_id}", response_model=ChangeOut)
async def change_detail(change_id: str, db: AsyncSession = Depends(get_db)) -> ChangeDetail:
    detail = await browse.get_change(db, change_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="Change not found")
    return detail
