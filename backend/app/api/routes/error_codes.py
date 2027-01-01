"""Error code lookup: 401, 403 and 429 with source snippets from indexed docs."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import insights as insights_repo
from app.db.session import get_db
from app.schemas.insights import ErrorCodeOut, ErrorCodePage

router = APIRouter()


@router.get("/error-codes", response_model=ErrorCodePage)
async def error_codes(db: AsyncSession = Depends(get_db)) -> ErrorCodePage:
    return await cached(
        "error-codes:all",
        settings.browse_cache_ttl_seconds,
        lambda: insights_repo.list_error_codes(db),
    )


@router.get("/error-codes/{code}", response_model=ErrorCodeOut)
async def error_code(code: int, db: AsyncSession = Depends(get_db)) -> ErrorCodeOut:
    item = await cached(
        f"error-codes:{code}",
        settings.browse_cache_ttl_seconds,
        lambda: insights_repo.get_error_code(db, code),
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Error code not found")
    return item
