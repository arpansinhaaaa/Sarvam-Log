"""Rate limiting for public endpoints.

Default: a token bucket per (route-group, client IP) in process memory,
suitable for a single backend process. For multi-worker deployments set
REDIS_URL to share a fixed 60-second window across workers. If Redis is
unavailable, the limiter falls back to the in-process bucket rather than
failing requests.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import defaultdict, deque

from app.core.config import settings

logger = logging.getLogger("sarvam_intelligence.rate_limit")

_buckets: dict[str, deque[float]] = defaultdict(deque)
_lock = asyncio.Lock()
_redis_client = None


class RateLimitExceeded(Exception):
    def __init__(self, retry_after_seconds: int) -> None:
        self.retry_after_seconds = retry_after_seconds
        super().__init__("Rate limit exceeded")


def _get_redis_client():
    global _redis_client
    if _redis_client is None:
        import redis.asyncio as redis  # lazy import: optional dependency

        _redis_client = redis.from_url(
            settings.redis_url,
            socket_timeout=1.0,
            socket_connect_timeout=1.0,
        )
    return _redis_client


async def _check_redis(group: str, client_ip: str, limit_per_minute: int) -> None:
    """Fixed 60-second window shared across workers. Raises RateLimitExceeded."""
    client = _get_redis_client()
    key = f"ratelimit:{group}:{client_ip}"
    count = await client.incr(key)
    if count == 1:
        await client.expire(key, 60)
    if count > limit_per_minute:
        ttl = await client.ttl(key)
        raise RateLimitExceeded(max(1, int(ttl) if ttl and ttl > 0 else 60))


async def check_rate_limit(group: str, client_ip: str, limit_per_minute: int) -> None:
    """Raise RateLimitExceeded when the client exceeded `limit_per_minute` in the last 60s."""
    if limit_per_minute <= 0:
        return
    if settings.redis_url:
        try:
            await _check_redis(group, client_ip, limit_per_minute)
            return
        except RateLimitExceeded:
            raise
        except Exception as exc:  # noqa: BLE001 - fall back to the in-process limiter
            logger.warning(
                "Redis rate limiter unavailable (%s); using in-process limiter",
                type(exc).__name__,
            )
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
    global _redis_client
    _buckets.clear()
    _redis_client = None
