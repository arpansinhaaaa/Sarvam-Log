"""Integration tests for the root discovery feeds: /feed.xml, /atom.xml, /feed.json.

All three formats must be served by the backend (never the SPA shell), share
the same latest updates from one query, use the right date format, and carry
public cache headers with a stable ETag.
"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.models import Document, DocumentVersion, Source
from app.db.session import get_session_factory
from app.main import create_app

ATOM_NS = {"a": "http://www.w3.org/2005/Atom"}
RFC3339_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
EXPECTED_LATEST = datetime(2026, 12, 21, 10, 0, tzinfo=timezone.utc)


@pytest.fixture
def app(db_engine):
    get_session_factory()
    return create_app()


@pytest.fixture
async def seeded(db_session):
    source = Source(
        url="https://docs.sarvam.ai/",
        domain="docs.sarvam.ai",
        title="Sarvam Docs",
        category="documentation",
        source_type="index",
        reliability="official",
    )
    db_session.add(source)
    await db_session.flush()

    latest_doc = Document(
        source_id=source.id,
        canonical_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        original_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        title="Sarvam-105B & Friends <beta>",
        category="model_doc",
        language="en-IN",
    )
    older_doc = Document(
        source_id=source.id,
        canonical_url="https://docs.sarvam.ai/api-reference/authentication",
        original_url="https://docs.sarvam.ai/api-reference/authentication",
        title="Authentication",
        category="api_reference",
        language="en-IN",
    )
    db_session.add_all([latest_doc, older_doc])
    await db_session.flush()

    latest_version = DocumentVersion(
        document_id=latest_doc.id,
        version_number=1,
        content="# Sarvam-105B\n\nFlagship model.",
        content_hash="feed-h1",
        publication_date=EXPECTED_LATEST,
        last_changed_at=datetime(2026, 12, 21, 10, 5, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 21, 10, 5, tzinfo=timezone.utc),
        summary="Summary with <tags> & ampersands",
        summary_kind="excerpt",
    )
    older_version = DocumentVersion(
        document_id=older_doc.id,
        version_number=1,
        content="# Authentication\n\nUse the api-subscription-key header.",
        content_hash="feed-h2",
        publication_date=datetime(2026, 12, 20, 9, 0, tzinfo=timezone.utc),
        last_changed_at=datetime(2026, 12, 20, 9, 5, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 20, 9, 5, tzinfo=timezone.utc),
        summary="Use the api-subscription-key header.",
        summary_kind="excerpt",
    )
    db_session.add_all([latest_version, older_version])
    await db_session.flush()
    latest_doc.current_version_id = latest_version.id
    older_doc.current_version_id = older_version.id
    await db_session.commit()
    return {
        "source": source,
        "latest_doc": latest_doc,
        "latest_version": latest_version,
        "older_doc": older_doc,
    }


@pytest.fixture
def client(app, db_engine, db_session):
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c


def _rss_first_item(response) -> dict:
    root = ET.fromstring(response.text)
    item = root.find("channel/item")
    assert item is not None
    return {
        "title": item.findtext("title"),
        "link": item.findtext("link"),
        "guid": item.findtext("guid"),
        "pub_date": item.findtext("pubDate"),
        "description": item.findtext("description"),
    }


def _atom_first_entry(response) -> dict:
    root = ET.fromstring(response.text)
    entry = root.find("a:entry", ATOM_NS)
    assert entry is not None
    link = entry.find("a:link", ATOM_NS)
    return {
        "title": entry.findtext("a:title", namespaces=ATOM_NS),
        "link": link.get("href") if link is not None else None,
        "id": entry.findtext("a:id", namespaces=ATOM_NS),
        "published": entry.findtext("a:published", namespaces=ATOM_NS),
        "summary": entry.findtext("a:summary", namespaces=ATOM_NS),
    }


def _json_first_item(response) -> dict:
    body = response.json()
    assert body["items"]
    return body["items"][0]


@pytest.mark.parametrize(
    ("path", "content_type"),
    [
        ("/feed.xml", "application/rss+xml; charset=utf-8"),
        ("/atom.xml", "application/atom+xml; charset=utf-8"),
        ("/feed.json", "application/feed+json; charset=utf-8"),
    ],
)
def test_root_feeds_return_parseable_documents(client, seeded, path, content_type):
    response = client.get(path)
    assert response.status_code == 200
    assert response.headers["content-type"] == content_type
    assert response.headers["cache-control"] == "public, max-age=300"
    assert response.headers["etag"].startswith('"')
    assert response.headers["etag"].endswith('"')

    # Never the SPA shell.
    assert '<div id="root">' not in response.text
    assert "<!doctype html>" not in response.text.lower()

    if path.endswith(".json"):
        body = response.json()
        assert body["version"] == "https://jsonfeed.org/version/1.1"
        assert len(body["items"]) >= 1
    else:
        root = ET.fromstring(response.text)
        if path == "/feed.xml":
            assert root.tag == "rss"
            assert root.get("version") == "2.0"
            assert len(root.findall("channel/item")) >= 1
        else:
            assert root.tag == f"{{{ATOM_NS['a']}}}feed"
            assert len(root.findall("a:entry", ATOM_NS)) >= 1


def test_all_formats_share_the_same_latest_update(client, seeded):
    rss = _rss_first_item(client.get("/feed.xml"))
    atom = _atom_first_entry(client.get("/atom.xml"))
    json_item = _json_first_item(client.get("/feed.json"))
    legacy = _rss_first_item(client.get("/api/rss.xml"))

    expected_title = "Sarvam-105B & Friends <beta>"
    expected_link = "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b"
    expected_guid = f"v:{seeded['latest_version'].id}"

    assert rss["title"] == expected_title
    assert atom["title"] == expected_title
    assert json_item["title"] == expected_title
    assert legacy["title"] == expected_title

    assert rss["link"] == expected_link
    assert atom["link"] == expected_link
    assert json_item["url"] == expected_link
    assert legacy["link"] == expected_link

    assert rss["guid"] == expected_guid
    assert atom["id"] == expected_guid
    assert json_item["id"] == expected_guid
    assert legacy["guid"] == expected_guid

    # Same summary text across formats (RSS description, Atom summary, JSON content).
    assert rss["description"] == atom["summary"]
    assert rss["description"] == json_item["summary"]
    assert rss["description"] == json_item["content_text"]
    assert "Summary with <tags> & ampersands" in rss["description"]
    assert "Source: Sarvam Docs" in rss["description"]


def test_rss_uses_rfc822_and_atom_json_use_rfc3339(client, seeded):
    rss = _rss_first_item(client.get("/feed.xml"))
    parsed_rss = parsedate_to_datetime(rss["pub_date"])
    assert parsed_rss.tzinfo is not None
    assert parsed_rss.astimezone(timezone.utc) == EXPECTED_LATEST

    atom = _atom_first_entry(client.get("/atom.xml"))
    assert RFC3339_RE.match(atom["published"])
    assert datetime.strptime(atom["published"], "%Y-%m-%dT%H:%M:%SZ").replace(
        tzinfo=timezone.utc
    ) == EXPECTED_LATEST

    json_item = _json_first_item(client.get("/feed.json"))
    assert RFC3339_RE.match(json_item["date_published"])
    assert datetime.strptime(json_item["date_published"], "%Y-%m-%dT%H:%M:%SZ").replace(
        tzinfo=timezone.utc
    ) == EXPECTED_LATEST


def test_feed_guid_is_stable_across_requests(client, seeded):
    first = _rss_first_item(client.get("/feed.xml"))
    second = _rss_first_item(client.get("/feed.xml"))
    assert first["guid"] == second["guid"]
    assert first["guid"].startswith("v:")


def test_feed_etag_supports_if_none_match(client, seeded):
    response = client.get("/feed.xml")
    etag = response.headers["etag"]

    not_modified = client.get("/feed.xml", headers={"If-None-Match": etag})
    assert not_modified.status_code == 304
    assert not_modified.text == ""
    assert not_modified.headers["etag"] == etag
    assert not_modified.headers["cache-control"] == "public, max-age=300"

    stale = client.get("/feed.xml", headers={"If-None-Match": '"stale-etag"'})
    assert stale.status_code == 200
    assert stale.headers["etag"] == etag


def test_feed_category_filter_and_validation(client, seeded):
    filtered = client.get("/feed.xml", params={"category": "model_doc"})
    assert filtered.status_code == 200
    root = ET.fromstring(filtered.text)
    categories = {item.findtext("category") for item in root.findall("channel/item")}
    assert categories == {"model_doc"}

    for path in ("/feed.xml", "/atom.xml", "/feed.json"):
        assert client.get(path, params={"category": "bogus"}).status_code == 422


def test_legacy_rss_routes_still_work(client, seeded):
    updates = client.get("/api/rss.xml")
    assert updates.status_code == 200
    assert updates.headers["content-type"].startswith("application/rss+xml")
    assert ET.fromstring(updates.text).find("channel/item") is not None

    changes = client.get("/api/rss/changes.xml")
    assert changes.status_code == 200
    assert changes.headers["content-type"].startswith("application/rss+xml")
    assert ET.fromstring(changes.text).find("channel") is not None


def test_json_feed_is_valid_json_with_required_fields(client, seeded):
    response = client.get("/feed.json")
    body = json.loads(response.text)
    assert body["title"] == "Sarvam Log — What's New"
    assert body["home_page_url"].endswith("/updates")
    assert body["feed_url"].endswith("/feed.json")
    for item in body["items"]:
        assert item["id"]
        assert item["url"]
        assert item["title"]
        assert item["content_text"]
        assert RFC3339_RE.match(item["date_published"])
