"""RSS 2.0, Atom 1.0 and JSON Feed 1.1 feeds for What's New and Changes.

The three What's New formats share one query and item projection in
``app.services.feeds``. Root endpoints (``/feed.xml``, ``/atom.xml``,
``/feed.json``) are registered without the ``/api`` prefix so feed readers can
discover them at the site root; ``/api/rss.xml`` and ``/api/rss/changes.xml``
remain available for existing subscribers.
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.repositories import browse
from app.db.repositories.browse import UPDATE_FILTERS
from app.db.session import get_db
from app.services.feeds import (
    collect_update_items,
    feed_last_build,
    feed_response,
    render_atom,
    render_json_feed,
    render_rss,
    updates_feed_metadata,
)

router = APIRouter()
root_router = APIRouter()

RSS_MEDIA_TYPE = "application/rss+xml; charset=utf-8"
ATOM_MEDIA_TYPE = "application/atom+xml; charset=utf-8"
JSON_FEED_MEDIA_TYPE = "application/feed+json; charset=utf-8"


def _display_utc(value: datetime | None) -> str:
    if value is None:
        return ""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


async def _updates_rss(db: AsyncSession, category: str, limit: int) -> str:
    items = await collect_update_items(db, category, limit)
    meta = updates_feed_metadata()
    return render_rss(
        items,
        title=meta["title"],
        link=meta["link"],
        description=meta["description"],
        last_build=feed_last_build(items),
    )


async def _updates_atom(db: AsyncSession, category: str, limit: int) -> str:
    items = await collect_update_items(db, category, limit)
    meta = updates_feed_metadata()
    return render_atom(
        items,
        title=meta["title"],
        link=meta["link"],
        description=meta["description"],
        feed_url=meta["atom_url"],
        feed_id=meta["atom_url"],
        last_build=feed_last_build(items),
    )


async def _updates_json(db: AsyncSession, category: str, limit: int) -> str:
    items = await collect_update_items(db, category, limit)
    meta = updates_feed_metadata()
    return render_json_feed(
        items,
        title=meta["title"],
        link=meta["link"],
        description=meta["description"],
        feed_url=meta["json_url"],
        last_build=feed_last_build(items),
    )


async def _changes_xml(db: AsyncSession, category: str, source: str | None, limit: int) -> str:
    page = await browse.list_changes(db, 1, limit, category, None, source)
    items = []
    for item in page.items:
        lines = [item.change_summary or ""]
        if item.source_title:
            lines.append(f"Source: {item.source_title}")
        lines.append(f"Detected: {_display_utc(item.detected_at)}")
        lines.append(f"Lines: {item.added_count} added / {item.removed_count} removed")
        items.append(
            {
                "id": item.id,
                "title": item.document_title,
                "link": item.url,
                "pub_date": item.detected_at,
                "category": item.category,
                "summary": "\n".join(line for line in lines if line),
            }
        )
    return render_rss(
        items,
        title="Sarvam Log — Changes",
        link=f"{settings.site_url}/changes",
        description=(
            "Detected changes between stored versions of Sarvam AI documentation, "
            "API reference, model docs, changelog and pricing pages."
        ),
        last_build=feed_last_build(items),
    )


def _validate_category(category: str) -> None:
    if category not in UPDATE_FILTERS:
        raise HTTPException(status_code=422, detail=f"Unknown category filter: {category}")


@router.get("/rss.xml", response_model=None)
async def rss_updates(
    request: Request,
    category: str = Query(default="all", max_length=32),
    limit: int = Query(default=50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Response:
    _validate_category(category)
    xml = await cached(
        f"feed:rss:{category}:{limit}",
        settings.browse_cache_ttl_seconds,
        lambda: _updates_rss(db, category, limit),
    )
    return feed_response(xml, RSS_MEDIA_TYPE, request.headers.get("if-none-match"))


@router.get("/rss/changes.xml", response_model=None)
async def rss_changes(
    request: Request,
    category: str = Query(default="all", max_length=32),
    source: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Response:
    _validate_category(category)
    xml = await cached(
        f"rss:changes:{category}:{source or ''}:{limit}",
        settings.browse_cache_ttl_seconds,
        lambda: _changes_xml(db, category, source, limit),
    )
    return feed_response(xml, RSS_MEDIA_TYPE, request.headers.get("if-none-match"))


@root_router.get("/feed.xml", response_model=None)
async def feed_rss(
    request: Request,
    category: str = Query(default="all", max_length=32),
    limit: int = Query(default=50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Response:
    _validate_category(category)
    xml = await cached(
        f"feed:rss:{category}:{limit}",
        settings.browse_cache_ttl_seconds,
        lambda: _updates_rss(db, category, limit),
    )
    return feed_response(xml, RSS_MEDIA_TYPE, request.headers.get("if-none-match"))


@root_router.get("/atom.xml", response_model=None)
async def feed_atom(
    request: Request,
    category: str = Query(default="all", max_length=32),
    limit: int = Query(default=50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Response:
    _validate_category(category)
    xml = await cached(
        f"feed:atom:{category}:{limit}",
        settings.browse_cache_ttl_seconds,
        lambda: _updates_atom(db, category, limit),
    )
    return feed_response(xml, ATOM_MEDIA_TYPE, request.headers.get("if-none-match"))


@root_router.get("/feed.json", response_model=None)
async def feed_json(
    request: Request,
    category: str = Query(default="all", max_length=32),
    limit: int = Query(default=50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Response:
    _validate_category(category)
    payload = await cached(
        f"feed:json:{category}:{limit}",
        settings.browse_cache_ttl_seconds,
        lambda: _updates_json(db, category, limit),
    )
    return feed_response(payload, JSON_FEED_MEDIA_TYPE, request.headers.get("if-none-match"))
