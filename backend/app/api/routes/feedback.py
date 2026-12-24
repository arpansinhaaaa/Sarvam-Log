"""Feedback submission (public, validated, rate-limited, minimal data)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import error_response
from app.core.rate_limit import RateLimitExceeded, check_rate_limit, client_ip
from app.db.repositories import browse
from app.db.session import get_db
from app.schemas.browse import FeedbackRequest, FeedbackResponse

router = APIRouter()


@router.post("/feedback", response_model=FeedbackResponse)
async def submit_feedback(
    request: Request, payload: FeedbackRequest, db: AsyncSession = Depends(get_db)
) -> FeedbackResponse | JSONResponse:
    try:
        await check_rate_limit("feedback", client_ip(request), settings.feedback_rate_limit_per_minute)
    except RateLimitExceeded as exc:
        response = error_response("rate_limited", "Too many submissions; please retry shortly.", 429)
        response.headers["Retry-After"] = str(exc.retry_after_seconds)
        return response

    await browse.create_feedback(
        db,
        question=payload.question,
        answer_reference=payload.answer_reference,
        feedback_type=payload.feedback_type,
        message=payload.message,
    )
    await db.commit()
    return FeedbackResponse(status="recorded")
