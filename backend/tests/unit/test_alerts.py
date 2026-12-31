"""Unit tests: optional alert webhook delivery."""

from __future__ import annotations

import httpx

from app.core.alerts import send_alert
from app.core.config import settings


async def test_send_alert_posts_payload_when_configured():
    settings.alert_webhook_url = "https://alerts.example.test/hook"
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["body"] = request.content
        return httpx.Response(200)

    ok = await send_alert(
        {"event": "ingestion_run", "status": "completed_with_errors"},
        transport=httpx.MockTransport(handler),
    )
    assert ok is True
    assert captured["url"] == "https://alerts.example.test/hook"
    assert b"completed_with_errors" in captured["body"]


async def test_send_alert_is_noop_when_unconfigured():
    settings.alert_webhook_url = ""
    assert await send_alert({"event": "ingestion_run"}) is False


async def test_send_alert_never_raises_on_webhook_failure():
    settings.alert_webhook_url = "https://alerts.example.test/hook"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500)

    assert await send_alert({"event": "ingestion_run"}, transport=httpx.MockTransport(handler)) is False
