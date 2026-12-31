"""Small in-process TTL cache for browse list endpoints.

The knowledge base changes only on ingestion (every 6 hours), so a short TTL
cache removes repeated database round trips for the list pages. The cache is
cleared at the end of an ingestion run so fresh data is visible immediately.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable
from typing import Any, TypeVar

T = TypeVar("T")

_cache: dict[str, tuple[float, Any]] = {}
_lock = asyncio.Lock()


async def cached(key: str, ttl: float, factory: Callable[[], Awaitable[T]]) -> T:
    """Return the cached value for `key`, or compute and store it for `ttl` seconds."""
    if ttl <= 0:
        return await factory()
    now = time.monotonic()
    entry = _cache.get(key)
    if entry is not None and entry[0] > now:
        return entry[1]
    value = await factory()
    async with _lock:
        _cache[key] = (now + ttl, value)
    return value


def clear_cache() -> None:
    """Drop every cached browse response (called after ingestion and in tests)."""
    _cache.clear()
