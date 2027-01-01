"""Shareable stored Ask answers (anonymous random ids, no accounts)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import error_response
from app.core.rate_limit import RateLimitExceeded, check_rate_limit, client_ip
from app.db.models import SharedAnswer
from app.db.repositories import insights as insights_repo
from app.db.session import get_db
from app.schemas.insights import SharedAnswerCreate, SharedAnswerOut

router = APIRouter()


def _to_out(row: SharedAnswer) -> SharedAnswerOut:
    return SharedAnswerOut(
        id=row.id,
        question=row.question,
        answer=row.answer,
        response_language=row.response_language,
        detected_language=row.detected_language,
        citations=row.citations or [],
        related_documents=row.related_documents or [],
        retrieval_metadata=row.retrieval_metadata or {},
        provider_used=row.provider_used,
        created_at=row.created_at,
        share_path=f"/?a={row.id}",
    )


@router.post("/answers", response_model=SharedAnswerOut)
async def create_answer(
    request: Request,
    payload: SharedAnswerCreate,
    db: AsyncSession = Depends(get_db),
) -> SharedAnswerOut | JSONResponse:
    try:
        await check_rate_limit(
            "answers", client_ip(request), settings.answers_rate_limit_per_minute
        )
    except RateLimitExceeded as exc:
        response = error_response("rate_limited", "Too many submissions; please retry shortly.", 429)
        response.headers["Retry-After"] = str(exc.retry_after_seconds)
        return response
    row = await insights_repo.create_shared_answer(db, payload)
    await db.commit()
    return _to_out(row)


@router.get("/answers/{answer_id}", response_model=SharedAnswerOut)
async def get_answer(answer_id: str, db: AsyncSession = Depends(get_db)) -> SharedAnswerOut:
    row = await insights_repo.get_shared_answer(db, answer_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Shared answer not found")
    return _to_out(row)
