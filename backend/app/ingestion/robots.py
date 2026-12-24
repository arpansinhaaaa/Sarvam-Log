"""robots.txt compliance.

The fetcher consults this before every request to an HTML/documentation source.
robots.txt files are fetched once per run per domain and cached in-process.
Disallowed paths are never fetched.
"""

from __future__ import annotations

import logging
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

from app.ingestion.url_utils import user_agent

logger = logging.getLogger("sarvam_intelligence.robots")

_cache: dict[str, RobotFileParser | None] = {}
_TEXT_LIMIT = 256 * 1024


def robots_url_for(url: str) -> str:
    parsed = urlparse(url)
    return f"{parsed.scheme}://{parsed.netloc}/robots.txt"


async def load_robots(domain: str, text: str | None) -> RobotFileParser | None:
    """Parse a robots.txt body (test-injectable); None when unavailable."""
    parser = RobotFileParser()
    if text is None:
        _cache[domain] = None
        return None
    parser.parse(text[:_TEXT_LIMIT].splitlines())
    _cache[domain] = parser
    return parser


async def can_fetch(url: str, fetch_text=None) -> bool:
    """True when robots.txt permits fetching `url` for our user agent.

    `fetch_text`: async callable (robots_url) -> str | None, injectable for tests.

    Conservative union semantics: a path disallowed for EITHER our specific
    user agent OR the wildcard `*` group is never fetched. (RFC 9309 group
    matching alone would consider only the most specific group, which is less
    conservative than the site's intent.)
    """
    domain = urlparse(url).netloc.lower()
    parser = _cache.get(domain, False)
    if parser is False or parser is None:
        if fetch_text is None:
            _cache[domain] = None
            return True  # No policy loaded (offline/disabled) -> fetch permitted.
        text = await fetch_text(robots_url_for(url))
        parser = await load_robots(domain, text)
    if parser is None:
        return True
    return parser.can_fetch(user_agent(), url) and parser.can_fetch("*", url)


def clear_cache() -> None:
    _cache.clear()
