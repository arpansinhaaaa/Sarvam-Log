"""POST /api/chat — the multilingual RAG endpoint (public, rate-limited)."""

from __future__ import annotations

import asyncio
import logging
import time

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import error_response
from app.core.rate_limit import RateLimitExceeded, check_rate_limit, client_ip
from app.db.session import get_db
from app.schemas.chat import ChatRequest, ChatResponse
from app.services.chat_service import ChatService
from app.services.language import normalise_language
from app.services.sarvam_client import SarvamAuthError, SarvamError

logger = logging.getLogger("sarvam_intelligence.chat_route")

router = APIRouter()


@router.post("/chat", response_model=None)
async def chat(request: Request, payload: ChatRequest, db: AsyncSession = Depends(get_db)):
    try:
        await check_rate_limit("chat", client_ip(request), settings.chat_rate_limit_per_minute)
    except RateLimitExceeded as exc:
        response = error_response("rate_limited", "Too many requests; please retry shortly.", 429)
        response.headers["Retry-After"] = str(exc.retry_after_seconds)
        return response

    payload.response_language = normalise_language(payload.response_language)
    started = time.monotonic()
    service = ChatService(db)
    try:
        async with asyncio.timeout(settings.chat_timeout_seconds):
            result: ChatResponse = await service.answer(payload)
    except TimeoutError:
        logger.warning("Chat timed out after %.0fs", settings.chat_timeout_seconds)
        await db.rollback()
        return error_response("provider_timeout", "The request timed out. Please try again.", 504)
    except SarvamError as exc:
        logger.warning("Chat failed: %s: %s", exc.code, exc.message)
        status_code = 503 if exc.code == "provider_not_configured" else 502
        return error_response(exc.code, exc.message, status_code)
    except Exception:
        logger.exception("Unexpected chat failure")
        await db.rollback()
        return error_response("internal_error", "The request could not be completed.", 500)

    await db.commit()
    elapsed_ms = int((time.monotonic() - started) * 1000)
    logger.info(
        "Chat answered: lang=%s evidence=%s citations=%s %sms",
        result.response_language,
        result.retrieval_metadata.evidence_count,
        len(result.citations),
        elapsed_ms,
    )
    return result
