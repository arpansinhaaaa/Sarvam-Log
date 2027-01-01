"""Model Explorer and API Explorer routes (data from indexed documents only)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import browse
from app.db.session import get_db
from app.schemas.browse import ApiPage, ModelPage

router = APIRouter()


@router.get("/models", response_model=ModelPage)
async def models(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    q: str | None = Query(default=None, max_length=200),
    modality: str | None = Query(default=None, max_length=32),
    language: str | None = Query(default=None, max_length=16),
    min_context: int | None = Query(default=None, ge=0),
    sort: str | None = Query(default=None, max_length=32),
    db: AsyncSession = Depends(get_db),
) -> ModelPage:
    return await cached(
        f"models:{page}:{per_page}:{q or ''}:{modality or ''}:{language or ''}:{min_context or ''}:{sort or ''}",
        settings.browse_cache_ttl_seconds,
        lambda: browse.list_models(db, page, per_page, q, modality, language, min_context, sort),
    )


@router.get("/apis", response_model=ApiPage)
async def apis(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    q: str | None = Query(default=None, max_length=200),
    product: str | None = Query(default=None, max_length=64),
    method: str | None = Query(default=None, max_length=16),
    db: AsyncSession = Depends(get_db),
) -> ApiPage:
    return await cached(
        f"apis:{page}:{per_page}:{q or ''}:{product or ''}:{method or ''}",
        settings.browse_cache_ttl_seconds,
        lambda: browse.list_apis(db, page, per_page, q, product, method),
    )
