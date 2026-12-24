"""Unit tests: safe fetcher behaviour (robots, redirects, retries, size caps)."""

from __future__ import annotations

import httpx
import pytest

from app.ingestion import robots
from app.ingestion.fetcher import Fetcher

ROBOTS = "User-agent: *\nAllow: /\nDisallow: /api/fern-docs/\n"


@pytest.fixture(autouse=True)
async def _robots():
    robots.clear_cache()
    await robots.load_robots("docs.sarvam.ai", ROBOTS)
    yield
    robots.clear_cache()


def make_client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), follow_redirects=False)


async def test_fetch_ok_uses_md_path():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "docs.sarvam.ai"
        return httpx.Response(200, text="# Title\n\nContent")

    fetcher = Fetcher(client=make_client(handler), delay=0, max_retries=1)
    result = await fetcher.fetch_text("https://docs.sarvam.ai/api/pricing")
    assert result.ok and result.status == 200
    assert result.content.startswith("# Title")


async def test_robots_disallow_is_respected():
    def handler(request: httpx.Request) -> httpx.Response:  # pragma: no cover - must not be called
        raise AssertionError("Disallowed path was fetched")

    await robots.load_robots("docs.sarvam.ai", ROBOTS)
    fetcher = Fetcher(client=make_client(handler), delay=0)
    result = await fetcher.fetch_text("https://docs.sarvam.ai/api/fern-docs/secret")
    assert not result.ok and result.status == 403


async def test_redirect_to_unapproved_domain_is_blocked():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"Location": "https://evil.example.com/steal"})

    fetcher = Fetcher(client=make_client(handler), delay=0)
    result = await fetcher.fetch_text("https://www.sarvam.ai/blogs")
    assert not result.ok and result.status == 403


async def test_redirect_within_allowlist_is_followed():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/blogs":
            return httpx.Response(301, headers={"Location": "https://www.sarvam.ai/blogs/all"})
        return httpx.Response(200, text="all blogs")

    fetcher = Fetcher(client=make_client(handler), delay=0)
    result = await fetcher.fetch_text("https://www.sarvam.ai/blogs")
    assert result.ok
    assert result.final_url == "https://www.sarvam.ai/blogs/all"
    assert result.content == "all blogs"


async def test_unapproved_domain_rejected_before_any_request():
    def handler(request: httpx.Request) -> httpx.Response:  # pragma: no cover
        raise AssertionError("Request escaped the allowlist")

    fetcher = Fetcher(client=make_client(handler), delay=0)
    result = await fetcher.fetch_text("https://internal.company.local/x")
    assert not result.ok


async def test_http_scheme_rejected():
    fetcher = Fetcher(delay=0)
    result = await fetcher.fetch_text("http://www.sarvam.ai/")
    assert not result.ok


async def test_transient_error_retried_then_succeeds():
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(503, text="overloaded")
        return httpx.Response(200, text="# ok")

    fetcher = Fetcher(client=make_client(handler), delay=0, max_retries=2)
    result = await fetcher.fetch_text("https://docs.sarvam.ai/api")
    assert result.ok
    assert calls["n"] == 2


async def test_permanent_failure_not_retried_forever():
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(404, text="missing")

    fetcher = Fetcher(client=make_client(handler), delay=0, max_retries=3)
    result = await fetcher.fetch_text("https://docs.sarvam.ai/api")
    assert not result.ok and result.status == 404
    assert calls["n"] == 1


async def test_413_from_origin_is_retried():
    """Edge/WAF layers can return 413 transiently for large public pages;
    the fetcher must retry like other transient status codes."""
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(413, text="payload too large")
        return httpx.Response(200, text="# ok")

    fetcher = Fetcher(client=make_client(handler), delay=0, max_retries=2)
    result = await fetcher.fetch_text("https://www.sarvam.ai/blogs/extract-api")
    assert result.ok
    assert calls["n"] == 2


async def test_oversized_body_is_rejected():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="x" * 2048)

    fetcher = Fetcher(client=make_client(handler), delay=0, max_bytes=1024)
    result = await fetcher.fetch_text("https://docs.sarvam.ai/api")
    assert not result.ok and result.status == 413
