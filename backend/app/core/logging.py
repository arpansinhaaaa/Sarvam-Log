"""Structured logging setup.

JSON lines to stdout, UTC timestamps, no secrets in log output.
"""

from __future__ import annotations

import json
import logging
import sys
from datetime import datetime, timezone
from typing import Any

_SENSITIVE_KEYS = {"api-subscription-key", "authorization", "x-admin-token", "api_key", "password"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        request_id = getattr(record, "request_id", None)
        if request_id:
            payload["request_id"] = request_id
        extra = getattr(record, "extra_fields", None)
        if isinstance(extra, dict):
            payload.update({k: v for k, v in extra.items() if k.lower() not in _SENSITIVE_KEYS})
        if record.exc_info and record.exc_info[0]:
            payload["exception"] = self.formatException(record.exc_info)[:2000]
        return json.dumps(payload, default=str)


def configure_logging(level: int = logging.INFO) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level)
    # Quiet noisy libraries without losing real warnings.
    for name in ("httpx", "httpcore", "asyncio", "trafilatura"):
        logging.getLogger(name).setLevel(logging.WARNING)


logger = logging.getLogger("sarvam_intelligence")
