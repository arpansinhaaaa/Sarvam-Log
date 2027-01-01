"""Integration test: API routes through TestClient against a test database.

Covers: health, sources, updates, changes, models, APIs, feedback validation,
rate limits and admin endpoint protection.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from httpx import MockTransport
from sqlalchemy import select

from app.core.config import settings
from app.db.models import (
    ChangeEvent,
    Document,
    DocumentVersion,
    Feedback,
    IngestionJob,
    Source,
)
from app.db.session import get_session_factory
from app.ingestion.registry import seed_registry
from app.main import create_app
from tests.conftest import make_wav_bytes, transcribe_response, tts_response


@pytest.fixture
def app(db_engine):
    # Point the app's session factory at the test database.
    factory = get_session_factory()
    return create_app()


@pytest.fixture
async def seeded(db_session):
    """A small but representative knowledge base."""
    await seed_registry()
    source = (await db_session.execute(select(Source).limit(1))).scalar_one()
    doc1 = Document(
        source_id=source.id,
        canonical_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        original_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        title="Sarvam-105B",
        category="model_doc",
        language="en-IN",
    )
    doc2 = Document(
        source_id=source.id,
        canonical_url="https://docs.sarvam.ai/api-reference/authentication",
        original_url="https://docs.sarvam.ai/api-reference/authentication",
        title="Authentication",
        category="api_reference",
        language="en-IN",
    )
    db_session.add_all([doc1, doc2])
    await db_session.flush()

    v1 = DocumentVersion(
        document_id=doc1.id, version_number=1, content="# Sarvam-105B\n\nOld content.", content_hash="h1"
    )
    db_session.add(v1)
    await db_session.flush()
    doc1.current_version_id = v1.id

    v2 = DocumentVersion(
        document_id=doc1.id,
        version_number=2,
        content="# Sarvam-105B\n\nNew content with api-subscription-key details.",
        content_hash="h2",
        previous_version_id=v1.id,
        summary="New content excerpt",
        summary_kind="excerpt",
    )
    v3 = DocumentVersion(
        document_id=doc2.id,
        version_number=1,
        content="# Authentication\n\nUse the api-subscription-key header.",
        content_hash="h3",
        summary="Use the api-subscription-key header.",
        summary_kind="excerpt",
    )
    db_session.add_all([v2, v3])
    await db_session.flush()
    doc1.current_version_id = v2.id
    doc2.current_version_id = v3.id

    event = ChangeEvent(
        document_id=doc1.id,
        old_version_id=v1.id,
        new_version_id=v2.id,
        change_summary="2 line(s) changed: 1 added, 1 removed.",
        summary_kind="diff",
        detected_at=datetime(2026, 12, 20, tzinfo=timezone.utc),
    )
    db_session.add(event)
    await db_session.commit()
    return {"source": source, "doc1": doc1, "doc2": doc2, "v1": v1, "v2": v2, "event": event}


@pytest.fixture
def client(app, db_engine, db_session):
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c


def test_health(client, seeded):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database"] == "up"


def test_sources_list_and_detail(client, seeded):
    response = client.get("/api/sources")
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) >= 1
    assert all("last_checked_at" in i for i in items)

    source_id = items[0]["id"]
    detail = client.get(f"/api/sources/{source_id}")
    assert detail.status_code == 200
    assert detail.json()["id"] == source_id

    assert client.get("/api/sources/does-not-exist").status_code == 404


def test_updates_feed_and_filters(client, seeded):
    response = client.get("/api/updates")
    assert response.status_code == 200
    body = response.json()
    assert body["meta"]["total"] >= 2
    ids = [item["id"] for item in body["items"]]
    assert all(i.startswith(("v:", "c:")) for i in ids)

    filtered = client.get("/api/updates", params={"category": "model_doc"})
    assert filtered.status_code == 200
    assert all(item["category"] == "model_doc" for item in filtered.json()["items"])

    bad = client.get("/api/updates", params={"category": "nonsense"})
    assert bad.status_code == 422

    detail = client.get(f"/api/updates/{ids[0]}")
    assert detail.status_code == 200
    assert detail.json()["id"] == ids[0]


def test_updates_search_matches_title_summary_category_and_source(client, seeded):
    by_title = client.get("/api/updates", params={"q": "Sarvam-105B"})
    assert by_title.status_code == 200
    assert [item["title"] for item in by_title.json()["items"]] == ["Sarvam-105B"]

    by_summary = client.get("/api/updates", params={"q": "api-subscription-key"})
    assert by_summary.status_code == 200
    assert [item["title"] for item in by_summary.json()["items"]] == ["Authentication"]

    # Category values are snake_case in the DB ("model_doc"); the plural label
    # "model docs" must still match.
    by_category = client.get("/api/updates", params={"q": "model docs"})
    assert by_category.status_code == 200
    assert [item["title"] for item in by_category.json()["items"]] == ["Sarvam-105B"]

    by_source = client.get("/api/updates", params={"q": seeded["source"].title})
    assert by_source.status_code == 200
    assert by_source.json()["meta"]["total"] >= 2

    combined = client.get(
        "/api/updates", params={"q": "api-subscription-key", "category": "api_reference"}
    )
    assert combined.status_code == 200
    assert [item["title"] for item in combined.json()["items"]] == ["Authentication"]

    none = client.get(
        "/api/updates", params={"q": "api-subscription-key", "category": "model_doc"}
    )
    assert none.status_code == 200
    assert none.json()["items"] == []
    assert none.json()["meta"]["total"] == 0

    # Different q values are cached separately.
    first = client.get("/api/updates", params={"q": "Sarvam-105B"})
    second = client.get("/api/updates", params={"q": "Authentication"})
    assert [item["title"] for item in first.json()["items"]] == ["Sarvam-105B"]
    assert [item["title"] for item in second.json()["items"]] == ["Authentication"]


def test_updates_search_pagination_has_no_duplicates(client, seeded):
    page1 = client.get("/api/updates", params={"q": "Sarvam", "per_page": 1, "page": 1})
    page2 = client.get("/api/updates", params={"q": "Sarvam", "per_page": 1, "page": 2})
    assert page1.status_code == 200
    assert page2.status_code == 200
    assert page1.json()["meta"]["total"] == 2
    assert page2.json()["meta"]["total"] == 2
    ids1 = [item["id"] for item in page1.json()["items"]]
    ids2 = [item["id"] for item in page2.json()["items"]]
    assert len(ids1) == 1
    assert len(ids2) == 1
    assert ids1 != ids2

    # Beyond the last page: the fallback count query still applies the search.
    page3 = client.get("/api/updates", params={"q": "Sarvam", "per_page": 1, "page": 3})
    assert page3.status_code == 200
    assert page3.json()["items"] == []
    assert page3.json()["meta"]["total"] == 2


def test_changes_feed_and_detail(client, seeded):
    response = client.get("/api/changes")
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 1
    change = items[0]
    assert change["old_version_number"] == 1
    assert change["new_version_number"] == 2

    detail = client.get(f"/api/changes/{change['id']}")
    assert detail.status_code == 200
    assert detail.json()["change_summary"].startswith("2 line")


async def test_updates_exclude_website_by_default_and_website_filter(
    client, db_session, seeded
):
    source = seeded["source"]
    doc = Document(
        source_id=source.id,
        canonical_url="https://www.sarvam.ai/apis/translation/telugu-to-hindi",
        original_url="https://www.sarvam.ai/apis/translation/telugu-to-hindi",
        title="Telugu to Hindi Translation",
        category="website",
        language="en-IN",
    )
    legal_doc = Document(
        source_id=source.id,
        canonical_url="https://www.sarvam.ai/terms-of-service",
        original_url="https://www.sarvam.ai/terms-of-service",
        title="Terms of Service",
        category="legal",
        language="en-IN",
    )
    db_session.add_all([doc, legal_doc])
    await db_session.flush()
    version = DocumentVersion(
        document_id=doc.id,
        version_number=1,
        content="Accurate Telugu to Hindi translation.",
        content_hash="h-website",
        summary="Accurate Telugu to Hindi translation.",
        summary_kind="excerpt",
    )
    legal_version = DocumentVersion(
        document_id=legal_doc.id,
        version_number=1,
        content="Terms of Service content.",
        content_hash="h-legal",
        summary="Terms of Service content.",
        summary_kind="excerpt",
    )
    db_session.add_all([version, legal_version])
    await db_session.flush()
    doc.current_version_id = version.id
    legal_doc.current_version_id = legal_version.id
    await db_session.commit()

    default = client.get("/api/updates")
    assert default.status_code == 200
    assert all(item["category"] != "website" for item in default.json()["items"])
    assert any(item["title"] == "Terms of Service" for item in default.json()["items"])

    website = client.get("/api/updates", params={"category": "website"})
    assert website.status_code == 200
    assert [item["title"] for item in website.json()["items"]] == [
        "Telugu to Hindi Translation"
    ]

    legal = client.get("/api/updates", params={"category": "legal"})
    assert legal.status_code == 200
    assert [item["title"] for item in legal.json()["items"]] == ["Terms of Service"]


async def test_changes_counts_match_diff_and_website_excluded(client, db_session, seeded):
    source = seeded["source"]
    doc = Document(
        source_id=source.id,
        canonical_url="https://docs.sarvam.ai/api/overview",
        original_url="https://docs.sarvam.ai/api/overview",
        title="Overview",
        category="documentation",
        language="en-IN",
    )
    website_doc = Document(
        source_id=source.id,
        canonical_url="https://www.sarvam.ai/apis/translation/hindi-to-telugu",
        original_url="https://www.sarvam.ai/apis/translation/hindi-to-telugu",
        title="Hindi to Telugu Translation",
        category="website",
        language="en-IN",
    )
    legal_doc = Document(
        source_id=source.id,
        canonical_url="https://www.sarvam.ai/privacy-policy",
        original_url="https://www.sarvam.ai/privacy-policy",
        title="Privacy Policy",
        category="legal",
        language="en-IN",
    )
    db_session.add_all([doc, website_doc, legal_doc])
    await db_session.flush()

    old = DocumentVersion(
        document_id=doc.id,
        version_number=1,
        content="line1\nline2\nline3\nold",
        content_hash="h-old",
    )
    new = DocumentVersion(
        document_id=doc.id,
        version_number=2,
        content="line1\nline2\nline3\nnew",
        content_hash="h-new",
        previous_version_id=old.id,
    )
    website_old = DocumentVersion(
        document_id=website_doc.id,
        version_number=1,
        content="old website",
        content_hash="h-web-old",
    )
    website_new = DocumentVersion(
        document_id=website_doc.id,
        version_number=2,
        content="new website",
        content_hash="h-web-new",
        previous_version_id=website_old.id,
    )
    legal_old = DocumentVersion(
        document_id=legal_doc.id,
        version_number=1,
        content="old legal",
        content_hash="h-legal-old",
    )
    legal_new = DocumentVersion(
        document_id=legal_doc.id,
        version_number=2,
        content="new legal",
        content_hash="h-legal-new",
        previous_version_id=legal_old.id,
    )
    db_session.add_all([old, new, website_old, website_new, legal_old, legal_new])
    await db_session.flush()
    doc.current_version_id = new.id
    website_doc.current_version_id = website_new.id
    legal_doc.current_version_id = legal_new.id
    db_session.add_all(
        [
            ChangeEvent(
                document_id=doc.id,
                old_version_id=old.id,
                new_version_id=new.id,
                change_summary="2 line(s) changed: 1 added, 1 removed.",
                summary_kind="diff",
                detected_at=datetime(2026, 12, 21, tzinfo=timezone.utc),
            ),
            ChangeEvent(
                document_id=website_doc.id,
                old_version_id=website_old.id,
                new_version_id=website_new.id,
                change_summary="2 line(s) changed: 1 added, 1 removed.",
                summary_kind="diff",
                detected_at=datetime(2026, 12, 22, tzinfo=timezone.utc),
            ),
            ChangeEvent(
                document_id=legal_doc.id,
                old_version_id=legal_old.id,
                new_version_id=legal_new.id,
                change_summary="2 line(s) changed: 1 added, 1 removed.",
                summary_kind="diff",
                detected_at=datetime(2026, 12, 23, tzinfo=timezone.utc),
            ),
        ]
    )
    await db_session.commit()

    response = client.get("/api/changes")
    assert response.status_code == 200
    items = response.json()["items"]
    assert all(item["category"] != "website" for item in items)
    assert any(item["document_title"] == "Privacy Policy" for item in items)
    target = next(item for item in items if item["document_title"] == "Overview")
    assert target["added_count"] == 1
    assert target["removed_count"] == 1
    assert target["added_lines"] == ["new"]
    assert target["removed_lines"] == ["old"]
    assert target["source_title"] is not None

    detail = client.get(f"/api/changes/{target['id']}")
    assert detail.status_code == 200
    assert detail.json()["added_count"] == 1
    assert detail.json()["removed_count"] == 1

    website = client.get("/api/changes", params={"category": "website"})
    assert website.status_code == 200
    assert [item["document_title"] for item in website.json()["items"]] == [
        "Hindi to Telugu Translation"
    ]

    legal = client.get("/api/changes", params={"category": "legal"})
    assert legal.status_code == 200
    assert [item["document_title"] for item in legal.json()["items"]] == ["Privacy Policy"]


def test_sources_summary_and_models_metadata(client, seeded):
    response = client.get("/api/sources")
    assert response.status_code == 200
    summary = response.json()["summary"]
    assert summary is not None
    assert summary["total_documents"] >= 2
    assert summary["total_sources"] >= 12
    assert summary["active_sources"] >= 12

    models = client.get("/api/models")
    assert models.status_code == 200
    body = models.json()
    assert "facets" in body
    assert body["items"][0]["modalities"] == ["text"]


def test_models_endpoint_derives_from_indexed_docs(client, seeded):
    response = client.get("/api/models")
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 1
    model = items[0]
    assert model["model_id"] == "sarvam-105b"
    assert model["url"].startswith("https://docs.sarvam.ai/")
    assert model["document_id"]  # grounded in a persisted document


def test_apis_endpoint_derives_from_indexed_docs(client, seeded):
    response = client.get("/api/apis")
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 1
    api_doc = items[0]
    assert api_doc["title"] == "Authentication"
    assert api_doc["url"].startswith("https://docs.sarvam.ai/")


async def test_feedback_records_and_validates(client, db_session, seeded):
    response = client.post(
        "/api/feedback",
        json={"question": "q", "feedback_type": "helpful", "answer_reference": "ref-1"},
    )
    assert response.status_code == 200
    stored = (await db_session.execute(select(Feedback))).scalars().all()
    assert len(stored) == 1
    assert stored[0].feedback_type == "helpful"

    invalid = client.post("/api/feedback", json={"question": "", "feedback_type": "helpful"})
    assert invalid.status_code == 422
    wrong_type = client.post("/api/feedback", json={"question": "q", "feedback_type": "amazing"})
    assert wrong_type.status_code == 422


def test_chat_rate_limited(client, seeded):
    settings.chat_rate_limit_per_minute = 2
    payload = {"question": "What is Sarvam 105B?", "response_language": "en-IN"}
    first = client.post("/api/chat", json=payload)
    second = client.post("/api/chat", json=payload)
    third = client.post("/api/chat", json=payload)
    assert first.status_code in (200, 422, 502, 503)  # validated, may fail on provider config
    assert third.status_code == 429
    assert third.json()["error"]["code"] == "rate_limited"


def test_chat_times_out_with_504(client, monkeypatch):
    from app.api.routes import chat as chat_route

    class SlowChatService:
        def __init__(self, _db):
            pass

        async def answer(self, _payload):
            import asyncio

            await asyncio.sleep(1)

    settings.chat_timeout_seconds = 0.01
    monkeypatch.setattr(chat_route, "ChatService", SlowChatService)
    response = client.post(
        "/api/chat",
        json={"question": "What is Sarvam 105B?", "response_language": "en-IN"},
    )
    assert response.status_code == 504
    assert response.json()["error"]["code"] == "provider_timeout"


def test_admin_sync_requires_token(client, seeded):
    settings.admin_api_token = "secret-admin-token"

    denied = client.post("/api/admin/sync")
    assert denied.status_code == 401

    wrong = client.post("/api/admin/sync", headers={"X-Admin-Token": "wrong"})
    assert wrong.status_code == 401

    ok = client.post("/api/admin/sync", headers={"X-Admin-Token": "secret-admin-token"})
    assert ok.status_code == 202
    assert ok.json()["status"] == "started"

    status = client.get("/api/admin/sync/status", headers={"X-Admin-Token": "secret-admin-token"})
    assert status.status_code == 200
    body = status.json()
    assert "recent_jobs" in body and "sources" in body

    denied_status = client.get("/api/admin/sync/status")
    assert denied_status.status_code == 401


def test_admin_disabled_when_no_token_configured(client, seeded):
    settings.admin_api_token = ""
    response = client.post("/api/admin/sync")
    assert response.status_code == 503


@pytest.mark.asyncio
async def test_admin_sync_status_serializes_timestamps(client, seeded, db_session):
    """Regression: jobs/sources with real timestamps must serialize as ISO
    strings, not raise TypeError inside JSONResponse (500 internal_error)."""
    settings.admin_api_token = "secret-admin-token"
    started = datetime(2026, 12, 22, 16, 49, 55, tzinfo=timezone.utc)
    source = (await db_session.execute(select(Source).limit(1))).scalar_one()
    source.last_checked_at = started
    source.last_successful_sync_at = started
    db_session.add(
        IngestionJob(
            status="completed",
            trigger="manual",
            started_at=started,
            completed_at=started,
            pages_processed=3,
            pages_changed=1,
        )
    )
    await db_session.commit()

    response = client.get(
        "/api/admin/sync/status", headers={"X-Admin-Token": "secret-admin-token"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["recent_jobs"][0]["started_at"].startswith("2026-12-22T16:49:55")
    returned = next(s for s in body["sources"] if s["id"] == source.id)
    assert returned["last_checked_at"].startswith("2026-12-22T16:49:55")


def _stub_transcribe_client(monkeypatch, handler):
    from app.api.routes import transcribe as transcribe_route
    from app.services.sarvam_client import SarvamClient

    monkeypatch.setattr(
        transcribe_route,
        "SarvamClient",
        lambda: SarvamClient(api_key="test-key", transport=MockTransport(handler)),
    )


def test_transcribe_returns_transcript(client, monkeypatch):
    captured: dict = {}

    def handler(request):
        captured["path"] = request.url.path
        captured["body"] = request.content
        return transcribe_response("What is Sarvam 105B?", "en-IN")

    _stub_transcribe_client(monkeypatch, handler)
    response = client.post(
        "/api/transcribe",
        files={"file": ("question.webm", b"fake-audio", "audio/webm")},
        data={"language_code": "unknown"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["transcript"] == "What is Sarvam 105B?"
    assert body["language_code"] == "en-IN"
    assert captured["path"] == "/speech-to-text"
    assert b"fake-audio" in captured["body"]


def test_transcribe_missing_key_returns_503(client, monkeypatch):
    from app.api.routes import transcribe as transcribe_route
    from app.services.sarvam_client import SarvamClient

    monkeypatch.setattr(transcribe_route, "SarvamClient", lambda: SarvamClient(api_key=""))
    response = client.post(
        "/api/transcribe",
        files={"file": ("question.webm", b"fake-audio", "audio/webm")},
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"


def test_transcribe_rejects_unsupported_audio(client):
    response = client.post(
        "/api/transcribe",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "unsupported_audio"


def test_transcribe_rejects_empty_audio(client):
    response = client.post(
        "/api/transcribe",
        files={"file": ("question.webm", b"", "audio/webm")},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "empty_audio"


def test_transcribe_rejects_oversized_audio(client):
    settings.transcribe_max_bytes = 10
    response = client.post(
        "/api/transcribe",
        files={"file": ("question.webm", b"x" * 11, "audio/webm")},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "audio_too_large"


def test_transcribe_rate_limited(client, monkeypatch):
    settings.transcribe_rate_limit_per_minute = 1
    _stub_transcribe_client(
        monkeypatch, lambda request: transcribe_response("hello", "en-IN")
    )
    first = client.post(
        "/api/transcribe",
        files={"file": ("question.webm", b"fake-audio", "audio/webm")},
    )
    assert first.status_code == 200
    second = client.post(
        "/api/transcribe",
        files={"file": ("question.webm", b"fake-audio", "audio/webm")},
    )
    assert second.status_code == 429
    assert second.json()["error"]["code"] == "rate_limited"


def _stub_tts_client(monkeypatch, handler):
    from app.api.routes import tts as tts_route
    from app.services.sarvam_client import SarvamClient

    monkeypatch.setattr(
        tts_route,
        "SarvamClient",
        lambda: SarvamClient(api_key="test-key", transport=MockTransport(handler)),
    )


def test_tts_returns_wav_audio(client, monkeypatch):
    audio = make_wav_bytes()
    captured: dict = {}

    def handler(request):
        captured["path"] = request.url.path
        captured["body"] = json.loads(request.content)
        return tts_response(audio)

    _stub_tts_client(monkeypatch, handler)
    response = client.post(
        "/api/tts",
        json={"text": "Sarvam 105B is a model [E1].", "language_code": "en-IN"},
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("audio/wav")
    assert response.content == audio
    assert captured["path"] == "/text-to-speech"
    assert "[E1]" not in captured["body"]["text"]


def test_tts_missing_key_returns_503(client, monkeypatch):
    from app.api.routes import tts as tts_route
    from app.services.sarvam_client import SarvamClient

    monkeypatch.setattr(tts_route, "SarvamClient", lambda: SarvamClient(api_key=""))
    response = client.post("/api/tts", json={"text": "Hello", "language_code": "en-IN"})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "provider_not_configured"


def test_tts_rejects_empty_speakable_text(client):
    response = client.post(
        "/api/tts",
        json={"text": "```python\nprint('x')\n```", "language_code": "en-IN"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "empty_text"


def test_tts_rate_limited(client, monkeypatch):
    settings.tts_rate_limit_per_minute = 1
    _stub_tts_client(monkeypatch, lambda request: tts_response())
    first = client.post("/api/tts", json={"text": "Hello", "language_code": "en-IN"})
    assert first.status_code == 200
    second = client.post("/api/tts", json={"text": "Hello", "language_code": "en-IN"})
    assert second.status_code == 429
    assert second.json()["error"]["code"] == "rate_limited"
