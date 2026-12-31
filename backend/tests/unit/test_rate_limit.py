"""Unit tests: in-process rate limiter and Redis fallback."""

from __future__ import annotations

import pytest

from app.core.config import settings
from app.core.rate_limit import RateLimitExceeded, check_rate_limit, clear_rate_limits


async def test_memory_limiter_enforces_limit():
    clear_rate_limits()
    await check_rate_limit("chat", "1.2.3.4", 2)
    await check_rate_limit("chat", "1.2.3.4", 2)
    with pytest.raises(RateLimitExceeded):
        await check_rate_limit("chat", "1.2.3.4", 2)


async def test_redis_unavailable_falls_back_to_memory():
    # Either the optional redis package is absent or the connection fails;
    # either way the limiter must fall back to the in-process bucket.
    settings.redis_url = "redis://127.0.0.1:1/0"
    clear_rate_limits()
    await check_rate_limit("chat", "5.6.7.8", 1)
    with pytest.raises(RateLimitExceeded):
        await check_rate_limit("chat", "5.6.7.8", 1)
