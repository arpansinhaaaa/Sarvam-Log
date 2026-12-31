"""Optional webhook alerting for failed ingestion runs.

When ALERT_WEBHOOK_URL is configured, a compact JSON payload is POSTed after a
run that finished with errors or failed. Delivery is best-effort: a webhook
failure is logged and never fails the ingestion run.
"""

from __future__ import annotations

import logging
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger("sarvam_intelligence.alerts")


async def send_alert(
    payload: dict[str, Any],
    transport: httpx.AsyncBaseTransport | None = None,
) -> bool:
    """POST `payload` to the configured alert webhook. Returns True on success."""
    url = settings.alert_webhook_url.strip()
    if not url:
        return False
    try:
        async with httpx.AsyncClient(timeout=10.0, transport=transport) as client:
            response = await client.post(url, json=payload)
        if response.status_code >= 400:
            logger.warning("Alert webhook returned HTTP %s", response.status_code)
            return False
        return True
    except Exception as exc:  # noqa: BLE001 - alerting must never fail the run
        logger.warning("Alert webhook delivery failed: %s", type(exc).__name__)
        return False
