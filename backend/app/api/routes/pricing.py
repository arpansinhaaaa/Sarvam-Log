"""Pricing and rate-limit dashboard extracted from indexed documents."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import insights as insights_repo
from app.db.session import get_db
from app.schemas.insights import PricingPage

router = APIRouter()

_PRICING_KINDS = {"all", "price", "rate_limit", "limit"}


@router.get("/pricing", response_model=PricingPage)
async def pricing(
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    q: str | None = Query(default=None, max_length=200),
    kind: str = Query(default="all", max_length=16),
    db: AsyncSession = Depends(get_db),
) -> PricingPage:
    if kind not in _PRICING_KINDS:
        raise HTTPException(status_code=422, detail=f"Unknown pricing kind: {kind}")
    return await cached(
        f"pricing:v2:{page}:{per_page}:{q or ''}:{kind}",
        settings.browse_cache_ttl_seconds,
        lambda: insights_repo.list_pricing(db, page, per_page, q, kind),
    )
