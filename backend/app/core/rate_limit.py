"""In-process rate limiting for public endpoints.

A token bucket per (route-group, client IP). Suitable for a single backend
process; production deployments running multiple workers should front this with
a shared limiter (documented in docs/DEPLOYMENT.md).
"""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque

_buckets: dict[str, deque[float]] = defaultdict(deque)
_lock = asyncio.Lock()


class RateLimitExceeded(Exception):
    def __init__(self, retry_after_seconds: int) -> None:
        self.retry_after_seconds = retry_after_seconds
        super().__init__("Rate limit exceeded")


async def check_rate_limit(group: str, client_ip: str, limit_per_minute: int) -> None:
    """Raise RateLimitExceeded when the client exceeded `limit_per_minute` in the last 60s."""
    if limit_per_minute <= 0:
        return
    now = time.monotonic()
    key = f"{group}:{client_ip}"
    async with _lock:
        bucket = _buckets[key]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= limit_per_minute:
            retry_after = max(1, int(60 - (now - bucket[0])) + 1)
            raise RateLimitExceeded(retry_after)
        bucket.append(now)


def client_ip(request) -> str:  # pragma: no cover - trivial
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def clear_rate_limits() -> None:
    """Test helper."""
    _buckets.clear()
