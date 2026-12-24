"""Source discovery.

Least-expensive-first discovery per Architecture §7.2:
1. Sitemaps (www.sarvam.ai sitemap-index.xml -> sitemap-0.xml; docs.sarvam.ai sitemap.xml).
2. Documentation machine index (docs.sarvam.ai llms.txt) for API/model pages.
3. GitHub REST API for public repositories and releases.

All discovered URLs are normalised, deduplicated, allowlist- and robots-checked
before any fetch.
"""

from __future__ import annotations

import logging
import re
import xml.etree.ElementTree as ET

from app.ingestion import robots
from app.ingestion.fetcher import Fetcher, FetchResult
from app.ingestion.registry import DOCS_DOMAIN, category_for
from app.ingestion.url_utils import normalise_url, validate_public_url

logger = logging.getLogger("sarvam_intelligence.discovery")

_XML_NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
_LLMS_URL_RE = re.compile(r"\((https://docs\.sarvam\.ai/[^)]+\.md)\)")


async def discover_from_sitemap(fetcher: Fetcher, sitemap_url: str) -> list[str]:
    """Fetch a sitemap (or sitemap index) and return validated page URLs."""
    result: FetchResult = await fetcher.fetch_text(sitemap_url, check_robots=True)
    if not result.ok:
        logger.warning("Sitemap fetch failed (%s): %s", result.status, sitemap_url)
        return []
    urls: list[str] = []
    try:
        root = ET.fromstring(result.content)
    except ET.ParseError:
        logger.warning("Sitemap XML parse failed: %s", sitemap_url)
        return []
    for sitemap in root.findall("sm:sitemap", _XML_NS):
        child_url = (sitemap.findtext("sm:loc", namespaces=_XML_NS) or "").strip()
        if child_url:
            urls.extend(await discover_from_sitemap(fetcher, child_url))
    for url_elem in root.findall("sm:url", _XML_NS):
        loc = (url_elem.findtext("sm:loc", namespaces=_XML_NS) or "").strip()
        if not loc or loc.lower().endswith(".xml"):
            # Never ingest sitemap files themselves as content pages.
            continue
        try:
            urls.append(validate_public_url(normalise_url(loc)))
        except Exception:  # noqa: BLE001 - skip stray non-approved sitemap entries
            continue
    return urls


async def discover_from_llms_txt(fetcher: Fetcher, llms_url: str) -> list[str]:
    """Extract Markdown documentation URLs advertised in the docs machine index."""
    result = await fetcher.fetch_text(llms_url, check_robots=True)
    if not result.ok:
        return []
    urls: list[str] = []
    for match in _LLMS_URL_RE.finditer(result.content):
        html_url = match.group(1)[: -len(".md")] if match.group(1).endswith(".md") else match.group(1)
        try:
            urls.append(validate_public_url(normalise_url(html_url)))
        except Exception:  # noqa: BLE001
            continue
    return urls


async def discover_all(fetcher: Fetcher, github_pages: list[dict] | None = None) -> dict[str, str]:
    """Run every discovery strategy; returns {canonical_url: category}.

    Sitemap-discovered blog and site pages, llms.txt-discovered documentation
    pages, and GitHub-derived pages (repos/releases/READMEs from github_pages)
    are merged and deduplicated. Documents are capped per run by the caller.
    """
    discovered: dict[str, str] = {}

    # 1. Website sitemap (includes every published blog post under /blogs/).
    sitemap_urls = await discover_from_sitemap(fetcher, "https://www.sarvam.ai/sitemap-index.xml")
    for url in sitemap_urls:
        # robots-allow only; fetching happens later, but skip clearly disallowed paths now.
        if await robots.can_fetch(url):
            discovered[url] = category_for(url)

    # 2. Documentation sitemap.
    docs_urls = await discover_from_sitemap(fetcher, "https://docs.sarvam.ai/sitemap.xml")
    for url in docs_urls:
        if DOCS_DOMAIN in url and await robots.can_fetch(url):
            discovered[url] = category_for(url)

    # 3. Docs machine index (catches pages the sitemap misses, e.g. .md forms).
    llms_urls = await discover_from_llms_txt(fetcher, "https://docs.sarvam.ai/llms.txt")
    for url in llms_urls:
        if url not in discovered:
            discovered[url] = category_for(url)

    # 4. GitHub-derived pages (repos + releases), if provided by the GitHub client.
    for page in github_pages or []:
        url = page.get("url")
        if url and url not in discovered:
            discovered[url] = page.get("category", "github")

    return discovered
