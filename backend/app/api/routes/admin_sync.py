"""Admin sync routes (token-protected; never publicly accessible)."""

from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, Depends
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import require_admin
from app.db.session import get_db
from app.ingestion.pipeline import ingestion_summary

logger = logging.getLogger("sarvam_intelligence.admin")

router = APIRouter()

# Single-flight guard: the handler and the background task run on the same
# event loop, so a plain flag is race-free between awaits.
_running = False


def _clear_running() -> None:
    global _running
    _running = False


@router.post("/sync")
async def trigger_sync(
    _admin: None = Depends(require_admin),
) -> JSONResponse:
    """Trigger one ingestion run in the background. One run at a time."""
    global _running
    if _running:
        return JSONResponse(
            status_code=202,
            content={"status": "already_running", "message": "An ingestion run is already in progress."},
        )
    _running = True
    task = asyncio.create_task(_run_ingestion_task())
    task.add_done_callback(lambda _t: _clear_running())
    return JSONResponse(status_code=202, content={"status": "started", "message": "Ingestion run started."})


async def _run_ingestion_task() -> None:
    from app.ingestion.pipeline import run_once

    try:
        result = await run_once(trigger="manual")
        logger.info(
            "Admin-triggered ingestion finished: %s (%s processed, %s changed)",
            result["status"], result["pages_processed"], result["pages_changed"],
        )
    except Exception as exc:  # noqa: BLE001 - job failure must be logged, not crash the loop
        logger.error("Admin-triggered ingestion failed: %s", exc)


@router.get("/sync/status")
async def sync_status(
    _admin: None = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> JSONResponse:
    """Operational status: recent jobs, per-source sync timestamps, document count."""
    summary = await ingestion_summary(db)
    summary["running"] = _running
    # ingestion_summary returns native datetimes; JSONResponse uses plain
    # json.dumps, which cannot encode them. jsonable_encoder converts them to
    # ISO strings (the same shape Pydantic response models produce).
    return JSONResponse(content=jsonable_encoder(summary))
