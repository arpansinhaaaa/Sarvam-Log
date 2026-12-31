"""Source Explorer routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import browse
from app.db.session import get_db
from app.schemas.browse import SourceDetail, SourcePage

router = APIRouter()


@router.get("/sources", response_model=SourcePage)
async def sources(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    q: str | None = Query(default=None, max_length=200),
    db: AsyncSession = Depends(get_db),
) -> SourcePage:
    return await cached(
        f"sources:{page}:{per_page}:{q or ''}",
        settings.browse_cache_ttl_seconds,
        lambda: browse.list_sources(db, page, per_page, q),
    )


@router.get("/sources/{source_id}", response_model=SourceDetail)
async def source_detail(source_id: str, db: AsyncSession = Depends(get_db)) -> SourceDetail:
    detail = await browse.get_source(db, source_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="Source not found")
    return detail
