"""Unit tests: robots.txt compliance."""

from __future__ import annotations

from app.ingestion import robots

ROBOTS = """User-agent: *
Allow: /
Disallow: /private/
Disallow: /api/fern-docs/

User-agent: SarvamLogBot
Disallow: /test-
"""


async def test_disallowed_path_is_rejected():
    await robots.load_robots("docs.sarvam.ai", ROBOTS)
    assert not await robots.can_fetch("https://docs.sarvam.ai/api/fern-docs/x")
    assert not await robots.can_fetch("https://docs.sarvam.ai/private/page")


async def test_allowed_path_is_permitted():
    await robots.load_robots("docs.sarvam.ai", ROBOTS)
    assert await robots.can_fetch("https://docs.sarvam.ai/api/token-factory/models/sarvam-105b")


async def test_missing_robots_permits_fetch():
    robots.clear_cache()
    fetched = []

    async def fetch_text(url):
        fetched.append(url)
        return None

    assert await robots.can_fetch("https://docs.sarvam.ai/api", fetch_text=fetch_text)
    assert fetched == ["https://docs.sarvam.ai/robots.txt"]


async def test_domain_cache_isolation():
    await robots.load_robots("docs.sarvam.ai", ROBOTS)
    robots._cache.pop("www.sarvam.ai", None)
    assert await robots.can_fetch("https://www.sarvam.ai/anything")  # no policy for that domain
    assert not await robots.can_fetch("https://docs.sarvam.ai/api/fern-docs/anything")
