"""FastAPI application factory.

Wires: routers, CORS (frontend origins only), structured error handling, request
IDs, optional in-process scheduler. The frontend never talks to Sarvam APIs; this
service is the trusted boundary.
"""

from __future__ import annotations

import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import (
    admin_feedback,
    admin_sync,
    answers,
    changes,
    chat,
    deprecations,
    digest,
    error_codes,
    examples,
    feedback,
    feeds,
    health,
    models,
    pricing,
    sources,
    stats,
    transcribe,
    tts,
    updates,
)
from app.core.config import settings
from app.core.errors import install_error_handlers
from app.core.logging import configure_logging

logger = logging.getLogger("sarvam_intelligence.app")

DESCRIPTION = (
    "Sarvam Log — a developer intelligence and discovery platform for Sarvam AI. "
    "An independent, community-built project for publicly available Sarvam AI "
    "information. Not an official Sarvam AI product."
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging()
    logger.info("Sarvam Log backend starting (env=%s)", settings.environment)
    if settings.scheduler_enabled:
        from app.ingestion import scheduler

        scheduler.start()
    yield
    if settings.scheduler_enabled:
        from app.ingestion import scheduler

        await scheduler.stop()
    from app.db.session import dispose_engine

    await dispose_engine()
    logger.info("Sarvam Log backend stopped")


def create_app() -> FastAPI:
    app = FastAPI(
        title="Sarvam Log API",
        description=DESCRIPTION,
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url=None,
    )

    # CORS restricted to configured frontend origins.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.frontend_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )

    @app.middleware("http")
    async def request_id_middleware(request: Request, call_next):
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response

    install_error_handlers(app)

    public_modules = (
        health,
        chat,
        transcribe,
        tts,
        models,
        updates,
        sources,
        changes,
        feedback,
        feeds,
        digest,
        deprecations,
        pricing,
        error_codes,
        examples,
        answers,
        stats,
    )
    for module in public_modules:
        app.include_router(module.router, prefix="/api")

    # Root-level feed discovery endpoints (/feed.xml, /atom.xml, /feed.json).
    # Registered before any catch-all so feed readers never receive SPA HTML.
    app.include_router(feeds.root_router)

    # Admin routes carry their own token protection; explicitly namespaced.
    app.include_router(admin_sync.router, prefix="/api/admin")
    app.include_router(admin_feedback.router, prefix="/api/admin")

    return app


app = create_app()
