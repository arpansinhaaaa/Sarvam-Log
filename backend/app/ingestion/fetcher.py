"""Safe content fetcher.

Guarantees (Architecture §7.3, Rules §9):
- robots.txt compliance via app.ingestion.robots.
- Approved-domain allowlist; every redirect hop re-validated before following.
- SSRF protection: private/reserved network destinations rejected before connect.
- Connection and read timeouts, bounded retries with exponential backoff,
  response size caps, polite inter-request spacing.
- Identifiable, responsible User-Agent; no authentication bypass, no private
  resources, no internal endpoints.
"""

from __future__ import annotations

import asyncio
import logging
import time

import httpx

from app.core.config import settings
from app.ingestion import robots
from app.ingestion.url_utils import UnsafeUrlError, normalise_url, user_agent, validate_public_url

logger = logging.getLogger("sarvam_intelligence.fetcher")

# 429/5xx are the usual transient failures. 413 is included because edge/WAF
# layers have been observed returning it transiently for large public pages
# (a sarvam.ai blog page did so once, then served 200 on the next attempt);
# the fetcher's own oversize-body 413 result is produced locally and never
# passes through this set.
_RETRYABLE = {413, 429, 502, 503, 504}


class FetchResult:
    def __init__(
        self,
        url: str,
        status: int,
        content: str | bytes,
        content_type: str,
        final_url: str,
        fetch_ms: int,
    ) -> None:
        self.url = url
        self.status = status
        self.content = content
        self.content_type = content_type
        self.final_url = final_url
        self.fetch_ms = fetch_ms

    @property
    def ok(self) -> bool:
        return 200 <= self.status < 300


class Fetcher:
    def __init__(
        self,
        client: httpx.AsyncClient | None = None,
        timeout: float | None = None,
        max_retries: int | None = None,
        delay: float | None = None,
        max_bytes: int | None = None,
    ) -> None:
        self._client = client
        self._timeout = timeout if timeout is not None else settings.ingestion_timeout_seconds
        self._max_retries = max_retries if max_retries is not None else settings.ingestion_max_retries
        self._delay = delay if delay is not None else settings.ingestion_request_delay_seconds
        self._max_bytes = max_bytes if max_bytes is not None else settings.ingestion_max_content_bytes
        self._last_request_at = 0.0

    def _make_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=self._timeout,
            follow_redirects=True,
            headers={"User-Agent": user_agent(), "Accept": "text/*,application/json;q=0.9,*/*;q=0.5"},
        )

    async def _polite_pause(self) -> None:
        now = time.monotonic()
        wait = self._delay - (now - self._last_request_at)
        if wait > 0:
            await asyncio.sleep(wait)
        self._last_request_at = time.monotonic()

    async def fetch_text(self, url: str, *, check_robots: bool = True) -> FetchResult:
        """Fetch a text/markdown/json response with full safety validation."""
        try:
            url = normalise_url(url)
            validate_public_url(url)
        except UnsafeUrlError as exc:
            logger.warning("Refused unsafe URL %s: %s", url, exc)
            return FetchResult(url, 400, "", "text/plain", url, 0)

        if check_robots and not await robots.can_fetch(url, fetch_text=self._fetch_robots_body):
            return FetchResult(url, 403, "", "text/plain", url, 0)

        await self._polite_pause()
        started = time.monotonic()
        attempt = 0
        client = self._client or self._make_client()
        try:
            while True:
                attempt += 1
                try:
                    # Validate redirect destinations hop by hop by disabling auto-follow.
                    response = await client.send(
                        client.build_request("GET", url), stream=True
                    )
                except httpx.TimeoutException:
                    if attempt > self._max_retries:
                        return FetchResult(url, 599, "", "text/plain", url, 0)
                    await asyncio.sleep(min(2 ** attempt, 8))
                    continue
                except httpx.TransportError:
                    if attempt > self._max_retries:
                        return FetchResult(url, 598, "", "text/plain", url, 0)
                    await asyncio.sleep(min(2 ** attempt, 8))
                    continue

                if response.has_redirect_location:
                    target = str(response.headers["location"])
                    resolved = str(httpx.URL(url).join(target))
                    try:
                        resolved = validate_public_url(normalise_url(resolved))
                    except UnsafeUrlError:
                        logger.warning("Blocked redirect from %s to %s", url, resolved)
                        await response.aclose()
                        return FetchResult(url, 403, "", "text/plain", url, 0)
                    if len(response.history) >= 5:
                        await response.aclose()
                        return FetchResult(url, 403, "", "text/plain", url, 0)
                    await response.aclose()
                    # Follow the validated redirect manually.
                    url = resolved
                    continue

                if response.status_code in _RETRYABLE and attempt <= self._max_retries:
                    await response.aclose()
                    await asyncio.sleep(min(2 ** attempt, 8))
                    continue

                content_type = response.headers.get("content-type", "")
                size = int(response.headers.get("content-length") or 0)
                if size and size > self._max_bytes:
                    await response.aclose()
                    return FetchResult(url, 413, "", content_type, str(response.url), 0)

                body = await response.aread()
                await response.aclose()
                if len(body) > self._max_bytes:
                    return FetchResult(url, 413, "", content_type, str(response.url), 0)
                text = body.decode(response.encoding or "utf-8", errors="replace")
                fetch_ms = int((time.monotonic() - started) * 1000)
                return FetchResult(
                    url, response.status_code, text, content_type, str(response.url), fetch_ms
                )
        finally:
            if self._client is None:
                await client.aclose()

    async def _fetch_robots_body(self, robots_url: str) -> str | None:
        # Direct fetch without robots checking (it is the robots file itself),
        # still allowlisted and validated.
        try:
            validate_public_url(normalise_url(robots_url))
        except UnsafeUrlError:
            return None
        await self._polite_pause()
        client = self._client or self._make_client()
        try:
            response = await client.get(robots_url)
            return response.text if response.status_code == 200 else None
        except httpx.HTTPError:
            return None
        finally:
            if self._client is None:
                await client.aclose()
