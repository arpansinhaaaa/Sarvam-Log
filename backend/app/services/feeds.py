"""Shared feed generation for What's New: RSS 2.0, Atom 1.0 and JSON Feed 1.1.

All three formats are rendered from the same ``browse.list_updates`` query and
the same item projection, so titles, links, dates, summaries and stable ids
agree across formats. ``/api/rss.xml`` uses the same helpers.
"""

from __future__ import annotations

import hashlib
import json
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import format_datetime

from fastapi import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.repositories import browse

FEED_CACHE_CONTROL = "public, max-age=300"
ATOM_NS = "http://www.w3.org/2005/Atom"
JSON_FEED_VERSION = "https://jsonfeed.org/version/1.1"
UPDATES_FEED_TITLE = "Sarvam Log — What's New"
UPDATES_FEED_DESCRIPTION = (
    "Newly indexed and recently changed Sarvam AI documentation, model docs, "
    "API reference, changelog and releases, detected by the Sarvam Log crawler."
)


def _utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def rfc822(value: datetime | None) -> str:
    """RFC 822 / RFC 2822 date used by RSS 2.0."""
    moment = _utc(value) or datetime.now(timezone.utc)
    return format_datetime(moment)


def rfc3339(value: datetime | None) -> str:
    """RFC 3339 UTC timestamp used by Atom 1.0 and JSON Feed 1.1."""
    moment = _utc(value)
    if moment is None:
        return ""
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def _display_utc(value: datetime | None) -> str:
    moment = _utc(value)
    if moment is None:
        return ""
    return moment.strftime("%Y-%m-%d %H:%M UTC")


async def collect_update_items(
    db: AsyncSession,
    category: str = "all",
    limit: int = 50,
) -> list[dict]:
    """Shared What's New feed projection used by RSS, Atom and JSON Feed."""
    page = await browse.list_updates(db, 1, limit, category)
    items: list[dict] = []
    for item in page.items:
        lines = [item.summary or ""]
        lines.append(f"Source: {item.source_title}")
        lines.append(f"Detected: {_display_utc(item.detected_at)}")
        if item.publication_date:
            lines.append(f"Published: {_display_utc(item.publication_date)}")
        summary = "\n".join(line for line in lines if line)
        items.append(
            {
                "id": item.id,
                "title": item.title,
                "link": item.url,
                "pub_date": item.publication_date or item.detected_at,
                "detected_at": item.detected_at,
                "category": item.category,
                "summary": summary,
                "source_title": item.source_title,
            }
        )
    return items


def feed_last_build(items: list[dict]) -> datetime | None:
    dates = [item["pub_date"] for item in items if item.get("pub_date")]
    return max(dates) if dates else None


def updates_feed_metadata() -> dict[str, str]:
    site = settings.site_url.rstrip("/")
    return {
        "title": UPDATES_FEED_TITLE,
        "link": f"{site}/updates",
        "description": UPDATES_FEED_DESCRIPTION,
        "rss_url": f"{site}/feed.xml",
        "atom_url": f"{site}/atom.xml",
        "json_url": f"{site}/feed.json",
    }


def render_rss(
    items: list[dict],
    *,
    title: str,
    link: str,
    description: str,
    last_build: datetime | None = None,
) -> str:
    """Render an RSS 2.0 document. ElementTree escapes XML text and attributes."""
    rss = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(rss, "channel")
    ET.SubElement(channel, "title").text = title
    ET.SubElement(channel, "link").text = link
    ET.SubElement(channel, "description").text = description
    ET.SubElement(channel, "language").text = "en"
    ET.SubElement(channel, "lastBuildDate").text = rfc822(last_build)
    for item in items:
        node = ET.SubElement(channel, "item")
        ET.SubElement(node, "title").text = item["title"]
        ET.SubElement(node, "link").text = item["link"]
        guid = ET.SubElement(node, "guid", {"isPermaLink": "false"})
        guid.text = item["id"]
        ET.SubElement(node, "pubDate").text = rfc822(item["pub_date"])
        ET.SubElement(node, "category").text = item["category"]
        ET.SubElement(node, "description").text = item["summary"]
    return ET.tostring(rss, encoding="utf-8", xml_declaration=True).decode("utf-8")


def render_atom(
    items: list[dict],
    *,
    title: str,
    link: str,
    description: str,
    feed_url: str,
    feed_id: str,
    last_build: datetime | None = None,
) -> str:
    """Render an Atom 1.0 document with RFC 3339 dates and stable entry ids."""
    ET.register_namespace("", ATOM_NS)
    feed = ET.Element(f"{{{ATOM_NS}}}feed")
    ET.SubElement(feed, f"{{{ATOM_NS}}}title").text = title
    ET.SubElement(feed, f"{{{ATOM_NS}}}subtitle").text = description
    ET.SubElement(feed, f"{{{ATOM_NS}}}id").text = feed_id
    ET.SubElement(feed, f"{{{ATOM_NS}}}updated").text = rfc3339(
        last_build or datetime.now(timezone.utc)
    )
    ET.SubElement(
        feed,
        f"{{{ATOM_NS}}}link",
        {"href": feed_url, "rel": "self", "type": "application/atom+xml"},
    )
    ET.SubElement(
        feed,
        f"{{{ATOM_NS}}}link",
        {"href": link, "rel": "alternate", "type": "text/html"},
    )
    for item in items:
        entry = ET.SubElement(feed, f"{{{ATOM_NS}}}entry")
        ET.SubElement(entry, f"{{{ATOM_NS}}}title").text = item["title"]
        ET.SubElement(
            entry,
            f"{{{ATOM_NS}}}link",
            {"href": item["link"], "rel": "alternate", "type": "text/html"},
        )
        ET.SubElement(entry, f"{{{ATOM_NS}}}id").text = item["id"]
        published = rfc3339(item["pub_date"])
        if published:
            ET.SubElement(entry, f"{{{ATOM_NS}}}published").text = published
        updated = rfc3339(item.get("detected_at") or item["pub_date"])
        if updated:
            ET.SubElement(entry, f"{{{ATOM_NS}}}updated").text = updated
        ET.SubElement(entry, f"{{{ATOM_NS}}}summary").text = item["summary"]
        if item.get("category"):
            ET.SubElement(entry, f"{{{ATOM_NS}}}category", {"term": item["category"]})
    return ET.tostring(feed, encoding="utf-8", xml_declaration=True).decode("utf-8")


def render_json_feed(
    items: list[dict],
    *,
    title: str,
    link: str,
    description: str,
    feed_url: str,
    last_build: datetime | None = None,
) -> str:
    """Render a JSON Feed 1.1 document with RFC 3339 dates and stable ids."""
    payload = {
        "version": JSON_FEED_VERSION,
        "title": title,
        "home_page_url": link,
        "feed_url": feed_url,
        "description": description,
        "language": "en",
        "items": [
            {
                "id": item["id"],
                "url": item["link"],
                "title": item["title"],
                "summary": item["summary"],
                "content_text": item["summary"],
                "date_published": rfc3339(item["pub_date"]),
                "date_modified": rfc3339(item.get("detected_at") or item["pub_date"]),
                "tags": [item["category"]] if item.get("category") else [],
            }
            for item in items
        ],
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def compute_etag(content: str) -> str:
    digest = hashlib.sha256(content.encode("utf-8")).hexdigest()[:32]
    return f'"{digest}"'


def etag_matches(if_none_match: str | None, etag: str) -> bool:
    if not if_none_match:
        return False
    for candidate in if_none_match.split(","):
        value = candidate.strip()
        if value == "*" or value.removeprefix("W/") == etag:
            return True
    return False


def feed_response(
    content: str,
    media_type: str,
    if_none_match: str | None = None,
) -> Response:
    """Return a feed response with public caching, ETag and 304 support."""
    etag = compute_etag(content)
    headers = {"Cache-Control": FEED_CACHE_CONTROL, "ETag": etag}
    if etag_matches(if_none_match, etag):
        return Response(status_code=304, headers=headers)
    return Response(content=content, media_type=media_type, headers=headers)
