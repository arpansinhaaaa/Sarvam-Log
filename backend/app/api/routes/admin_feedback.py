"""Admin feedback analytics (token-protected; never publicly accessible)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import require_admin
from app.db.repositories import insights as insights_repo
from app.db.session import get_db
from app.schemas.insights import FeedbackAnalytics

router = APIRouter()


@router.get("/feedback/analytics", response_model=FeedbackAnalytics)
async def feedback_analytics(
    _admin: None = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> FeedbackAnalytics:
    return await insights_repo.feedback_analytics(db)
