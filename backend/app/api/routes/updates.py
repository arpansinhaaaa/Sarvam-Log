"""What's New routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import browse
from app.db.repositories.browse import UPDATE_FILTERS
from app.db.session import get_db
from app.schemas.browse import UpdateOut, UpdatePage

router = APIRouter()


@router.get("/updates", response_model=UpdatePage)
async def updates(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    category: str = Query(default="all", max_length=32),
    q: str | None = Query(default=None, max_length=200),
    db: AsyncSession = Depends(get_db),
) -> UpdatePage:
    if category not in UPDATE_FILTERS:
        raise HTTPException(status_code=422, detail=f"Unknown category filter: {category}")
    return await cached(
        f"updates:{page}:{per_page}:{category}:{q or ''}",
        settings.browse_cache_ttl_seconds,
        lambda: browse.list_updates(db, page, per_page, category, q),
    )


@router.get("/updates/{update_id}", response_model=UpdateOut)
async def update_detail(update_id: str, db: AsyncSession = Depends(get_db)) -> UpdateOut:
    item = await browse.get_update(db, update_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Update not found")
    return item
