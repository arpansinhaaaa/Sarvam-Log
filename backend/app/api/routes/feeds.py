"""RSS 2.0 feeds for What's New and the Change Tracker (pull-only, no email)."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import format_datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import browse
from app.db.repositories.browse import UPDATE_FILTERS
from app.db.session import get_db

router = APIRouter()


def _rfc822(value: datetime | None) -> str:
    if value is None:
        return format_datetime(datetime.now(timezone.utc))
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return format_datetime(value.astimezone(timezone.utc))


def _iso(value: datetime | None) -> str:
    if value is None:
        return ""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _build_rss(
    *,
    title: str,
    link: str,
    description: str,
    items: list[dict],
    last_build: datetime | None,
) -> str:
    rss = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(rss, "channel")
    ET.SubElement(channel, "title").text = title
    ET.SubElement(channel, "link").text = link
    ET.SubElement(channel, "description").text = description
    ET.SubElement(channel, "language").text = "en"
    ET.SubElement(channel, "lastBuildDate").text = _rfc822(last_build)
    for item in items:
        node = ET.SubElement(channel, "item")
        ET.SubElement(node, "title").text = item["title"]
        ET.SubElement(node, "link").text = item["link"]
        guid = ET.SubElement(node, "guid", {"isPermaLink": "false"})
        guid.text = item["guid"]
        ET.SubElement(node, "pubDate").text = _rfc822(item["pub_date"])
        ET.SubElement(node, "category").text = item["category"]
        ET.SubElement(node, "description").text = item["description"]
    return ET.tostring(rss, encoding="utf-8", xml_declaration=True).decode("utf-8")


async def _updates_xml(db: AsyncSession, category: str, limit: int) -> str:
    page = await browse.list_updates(db, 1, limit, category)
    items = []
    for item in page.items:
        lines = [item.summary or ""]
        lines.append(f"Source: {item.source_title}")
        lines.append(f"Detected: {_iso(item.detected_at)}")
        if item.publication_date:
            lines.append(f"Published: {_iso(item.publication_date)}")
        items.append(
            {
                "title": item.title,
                "link": item.url,
                "guid": item.id,
                "pub_date": item.publication_date or item.detected_at,
                "category": item.category,
                "description": "\n".join(line for line in lines if line),
            }
        )
    last_build = max(
        (item["pub_date"] for item in items if item["pub_date"]),
        default=None,
    )
    return _build_rss(
        title="Sarvam Log — What's New",
        link=f"{settings.site_url}/updates",
        description=(
            "Newly indexed and recently changed Sarvam AI documentation, model docs, "
            "API reference, changelog and releases, detected by the Sarvam Log crawler."
        ),
        items=items,
        last_build=last_build,
    )


async def _changes_xml(db: AsyncSession, category: str, source: str | None, limit: int) -> str:
    page = await browse.list_changes(db, 1, limit, category, None, source)
    items = []
    for item in page.items:
        lines = [item.change_summary or ""]
        if item.source_title:
            lines.append(f"Source: {item.source_title}")
        lines.append(f"Detected: {_iso(item.detected_at)}")
        lines.append(f"Lines: {item.added_count} added / {item.removed_count} removed")
        items.append(
            {
                "title": item.document_title,
                "link": item.url,
                "guid": item.id,
                "pub_date": item.detected_at,
                "category": item.category,
                "description": "\n".join(line for line in lines if line),
            }
        )
    last_build = max((item["pub_date"] for item in items if item["pub_date"]), default=None)
    return _build_rss(
        title="Sarvam Log — Changes",
        link=f"{settings.site_url}/changes",
        description=(
            "Detected changes between stored versions of Sarvam AI documentation, "
            "API reference, model docs, changelog and pricing pages."
        ),
        items=items,
        last_build=last_build,
    )


@router.get("/rss.xml", response_model=None)
async def rss_updates(
    category: str = Query(default="all", max_length=32),
    limit: int = Query(default=50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Response:
    if category not in UPDATE_FILTERS:
        raise HTTPException(status_code=422, detail=f"Unknown category filter: {category}")
    xml = await cached(
        f"rss:updates:{category}:{limit}",
        settings.browse_cache_ttl_seconds,
        lambda: _updates_xml(db, category, limit),
    )
    return Response(content=xml, media_type="application/rss+xml; charset=utf-8")


@router.get("/rss/changes.xml", response_model=None)
async def rss_changes(
    category: str = Query(default="all", max_length=32),
    source: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Response:
    if category not in UPDATE_FILTERS:
        raise HTTPException(status_code=422, detail=f"Unknown category filter: {category}")
    xml = await cached(
        f"rss:changes:{category}:{source or ''}:{limit}",
        settings.browse_cache_ttl_seconds,
        lambda: _changes_xml(db, category, source, limit),
    )
    return Response(content=xml, media_type="application/rss+xml; charset=utf-8")
