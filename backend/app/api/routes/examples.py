"""Cookbook and code example search extracted from indexed documents."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import insights as insights_repo
from app.db.session import get_db
from app.schemas.insights import ExamplePage

router = APIRouter()


@router.get("/examples", response_model=ExamplePage)
async def examples(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    q: str | None = Query(default=None, max_length=200),
    language: str | None = Query(default=None, max_length=32),
    product: str | None = Query(default=None, max_length=64),
    db: AsyncSession = Depends(get_db),
) -> ExamplePage:
    return await cached(
        f"examples:{page}:{per_page}:{q or ''}:{language or ''}:{product or ''}",
        settings.browse_cache_ttl_seconds,
        lambda: insights_repo.list_examples(db, page, per_page, q, language, product),
    )
