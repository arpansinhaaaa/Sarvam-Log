"""Integration tests for the new insight features: RSS, stats, digest,
deprecations, pricing, error codes, examples, model comparison, shared answers,
admin feedback analytics and the extended health payload.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import settings
from app.db.models import ChangeEvent, Document, DocumentVersion, Feedback, Source
from app.db.session import get_session_factory
from app.main import create_app


@pytest.fixture
def app(db_engine):
    get_session_factory()
    return create_app()


@pytest.fixture
async def seeded(db_session):
    docs_source = Source(
        url="https://docs.sarvam.ai/",
        domain="docs.sarvam.ai",
        title="Sarvam Docs",
        category="documentation",
        source_type="index",
        reliability="official",
    )
    pricing_source = Source(
        url="https://www.sarvam.ai/api-pricing",
        domain="www.sarvam.ai",
        title="Sarvam API Pricing",
        category="pricing",
        source_type="website",
        reliability="official",
    )
    db_session.add_all([docs_source, pricing_source])
    await db_session.flush()

    model_doc = Document(
        source_id=docs_source.id,
        canonical_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        original_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        title="Sarvam-105B",
        category="model_doc",
        language="en-IN",
    )
    api_doc = Document(
        source_id=docs_source.id,
        canonical_url="https://docs.sarvam.ai/api-reference/authentication",
        original_url="https://docs.sarvam.ai/api-reference/authentication",
        title="Authentication",
        category="api_reference",
        language="en-IN",
    )
    changelog_doc = Document(
        source_id=docs_source.id,
        canonical_url="https://docs.sarvam.ai/changelog/2026/12/21",
        original_url="https://docs.sarvam.ai/changelog/2026/12/21",
        title="Sarvam Changelog — 21 Dec 2026: Deprecate old endpoint",
        category="changelog",
        language="en-IN",
    )
    pricing_doc = Document(
        source_id=pricing_source.id,
        canonical_url="https://www.sarvam.ai/api-pricing",
        original_url="https://www.sarvam.ai/api-pricing",
        title="Sarvam API Pricing",
        category="pricing",
        language="en-IN",
    )
    db_session.add_all([model_doc, api_doc, changelog_doc, pricing_doc])
    await db_session.flush()

    model_v1 = DocumentVersion(
        document_id=model_doc.id,
        version_number=1,
        content="# Sarvam-105B\n\nOld content.",
        content_hash="m1",
        publication_date=datetime(2026, 12, 1, tzinfo=timezone.utc),
        last_changed_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 1, tzinfo=timezone.utc),
    )
    model_v2 = DocumentVersion(
        document_id=model_doc.id,
        version_number=2,
        content=(
            "# Sarvam-105B\n\n"
            "Flagship 105B-parameter chat model with a 128K context window.\n\n"
            "## Pricing\n\n"
            "Input Rs 10 per 1000 tokens.\n\n"
            "## Rate limits\n\n"
            "Sarvam-105B rate limit: 100 requests per minute per key.\n\n"
            "```python\nprint(\"hello\")\n```\n"
        ),
        content_hash="m2",
        previous_version_id=model_v1.id,
        publication_date=datetime(2026, 12, 21, 10, tzinfo=timezone.utc),
        last_changed_at=datetime(2026, 12, 23, 12, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 23, 12, tzinfo=timezone.utc),
        summary="Flagship 105B-parameter chat model.",
        summary_kind="excerpt",
    )
    api_v1 = DocumentVersion(
        document_id=api_doc.id,
        version_number=1,
        content=(
            "# Authentication\n\n"
            "Use the api-subscription-key header. A missing key returns 401 Unauthorized.\n"
            "Too many calls return 429 Too Many Requests.\n\n"
            "```bash\ncurl https://api.sarvam.ai/v2/chat/completions\n```\n"
        ),
        content_hash="a1",
        publication_date=datetime(2026, 12, 22, 10, tzinfo=timezone.utc),
        last_changed_at=datetime(2026, 12, 22, 10, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 22, 10, tzinfo=timezone.utc),
        summary="Use the api-subscription-key header.",
        summary_kind="excerpt",
    )
    changelog_v1 = DocumentVersion(
        document_id=changelog_doc.id,
        version_number=1,
        content=(
            "# Changelog\n\n"
            "## Deprecation\n\n"
            "The `GET /v1/old` endpoint is deprecated and will be shut down on 2026-06-30. "
            "Use `GET /v2/new` instead.\n\n"
            "```python\nclient.get(\"/v2/new\")\n```\n"
        ),
        content_hash="c1",
        publication_date=datetime(2026, 12, 21, 9, tzinfo=timezone.utc),
        last_changed_at=datetime(2026, 12, 21, 9, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 21, 9, tzinfo=timezone.utc),
        summary="Deprecate old endpoint.",
        summary_kind="excerpt",
    )
    pricing_v1 = DocumentVersion(
        document_id=pricing_doc.id,
        version_number=1,
        content=(
            "# Pricing\n\n"
            "| Model | Price |\n"
            "|---|---|\n"
            "| Sarvam-105B | Rs 10 per 1M tokens |\n\n"
            "Rate limit: 100 requests per minute.\n"
        ),
        content_hash="p1",
        publication_date=datetime(2026, 12, 24, 9, tzinfo=timezone.utc),
        last_changed_at=datetime(2026, 12, 24, 9, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 24, 9, tzinfo=timezone.utc),
        summary="Pricing and rate limits.",
        summary_kind="excerpt",
    )
    db_session.add_all([model_v1, model_v2, api_v1, changelog_v1, pricing_v1])
    await db_session.flush()
    model_doc.current_version_id = model_v2.id
    api_doc.current_version_id = api_v1.id
    changelog_doc.current_version_id = changelog_v1.id
    pricing_doc.current_version_id = pricing_v1.id
    db_session.add(
        ChangeEvent(
            document_id=model_doc.id,
            old_version_id=model_v1.id,
            new_version_id=model_v2.id,
            change_summary="2 line(s) changed: 1 added, 1 removed.",
            summary_kind="diff",
            detected_at=datetime(2026, 12, 23, 12, tzinfo=timezone.utc),
        )
    )
    await db_session.commit()
    return {
        "docs_source": docs_source,
        "pricing_source": pricing_source,
        "model_doc": model_doc,
        "api_doc": api_doc,
        "changelog_doc": changelog_doc,
        "pricing_doc": pricing_doc,
    }


@pytest.fixture
def client(app, db_engine, db_session):
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c


def test_rss_updates_feed_and_category_filter(client, seeded):
    response = client.get("/api/rss.xml")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/rss+xml")
    root = ET.fromstring(response.text)
    channel = root.find("channel")
    assert channel is not None
    assert channel.findtext("title") == "Sarvam Log — What's New"
    items = channel.findall("item")
    assert len(items) >= 3
    titles = [item.findtext("title") for item in items]
    assert "Sarvam-105B" in titles

    filtered = client.get("/api/rss.xml", params={"category": "model_doc"})
    assert filtered.status_code == 200
    filtered_root = ET.fromstring(filtered.text)
    categories = {item.findtext("category") for item in filtered_root.findall("channel/item")}
    assert categories == {"model_doc"}

    assert client.get("/api/rss.xml", params={"category": "bogus"}).status_code == 422


def test_rss_changes_feed(client, seeded):
    response = client.get("/api/rss/changes.xml")
    assert response.status_code == 200
    root = ET.fromstring(response.text)
    items = root.findall("channel/item")
    assert len(items) == 1
    assert items[0].findtext("title") == "Sarvam-105B"
    assert "1 added" in items[0].findtext("description")


def test_stats_endpoint(client, seeded):
    response = client.get("/api/stats")
    assert response.status_code == 200
    body = response.json()
    assert body["documents_total"] == 4
    assert body["sources_total"] == 2
    assert body["models_total"] == 1
    assert body["apis_total"] == 1
    assert body["updates_total"] == 4
    assert body["changes_total"] == 1
    assert body["generated_at"]


def test_digest_week_and_validation(client, seeded):
    response = client.get("/api/digest", params={"week": "2026-W52"})
    assert response.status_code == 200
    body = response.json()
    assert body["week"] == "2026-W52"
    assert body["share_path"] == "/digest?week=2026-W52"
    assert body["top_changes"]
    titles = [item["title"] for item in body["top_changes"]]
    assert "Sarvam-105B" in titles
    assert body["changed_count"] >= 1
    assert body["new_count"] >= 1
    assert body["by_category"]["model_doc"] >= 1
    assert body["top_sources"]

    quiet = client.get("/api/digest", params={"week": "2026-W01"})
    assert quiet.status_code == 200
    assert quiet.json()["top_changes"] == []

    assert client.get("/api/digest", params={"week": "nope"}).status_code == 422


def test_deprecations_endpoint(client, seeded):
    response = client.get("/api/deprecations")
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 1
    guide = items[0]
    assert guide["deprecated_item"] == "GET /v1/old"
    assert guide["kind"] == "api"
    assert guide["shutdown_date"] == "2026-06-30"
    assert guide["replacement"] == "GET /v2/new"
    assert guide["code_changes"][0]["language"] == "python"
    assert guide["url"] == "https://docs.sarvam.ai/changelog/2026/12/21"
    assert guide["last_verified_at"]


def test_pricing_endpoint_and_kind_filter(client, seeded):
    response = client.get("/api/pricing")
    assert response.status_code == 200
    body = response.json()
    kinds = {item["kind"] for item in body["items"]}
    assert "price" in kinds
    assert "rate_limit" in kinds
    assert body["summary"]["total_entries"] == len(body["items"])
    assert body["summary"]["sources_count"] >= 1
    assert body["summary"]["last_verified_at"]

    rate_only = client.get("/api/pricing", params={"kind": "rate_limit"})
    assert rate_only.status_code == 200
    assert all(item["kind"] == "rate_limit" for item in rate_only.json()["items"])
    assert client.get("/api/pricing", params={"kind": "bogus"}).status_code == 422


def test_error_codes_endpoint(client, seeded):
    response = client.get("/api/error-codes")
    assert response.status_code == 200
    body = response.json()
    assert body["codes"] == [401, 403, 429]
    by_code = {item["code"]: item for item in body["items"]}
    assert by_code[429]["retryable"] is True
    assert "Retry-After" in by_code[429]["python_code"]
    assert "fetch" in by_code[429]["javascript_code"]
    assert by_code[401]["retryable"] is False
    assert any("401 Unauthorized" in source["snippet"] for source in by_code[401]["sources"])
    assert by_code[401]["last_verified_at"]

    single = client.get("/api/error-codes/429")
    assert single.status_code == 200
    assert single.json()["code"] == 429
    assert client.get("/api/error-codes/999").status_code == 404


def test_examples_endpoint_and_filters(client, seeded):
    response = client.get("/api/examples")
    assert response.status_code == 200
    body = response.json()
    assert body["meta"]["total"] >= 2
    languages = {item["language"] for item in body["items"]}
    assert "python" in languages
    assert "bash" in languages
    assert "python" in body["facets"]["languages"]

    python_only = client.get("/api/examples", params={"language": "python"})
    assert python_only.status_code == 200
    assert all(item["language"] == "python" for item in python_only.json()["items"])


def test_compare_models_endpoint(client, seeded):
    response = client.get("/api/models/compare", params={"ids": "sarvam-105b,unknown-model"})
    assert response.status_code == 200
    body = response.json()
    assert body["missing_ids"] == ["unknown-model"]
    found = body["items"][0]
    assert found["found"] is True
    assert found["model_id"] == "sarvam-105b"
    assert found["context_window"] == 128000
    assert found["modalities"]
    assert found["pricing"]
    assert found["rate_limits"]
    assert found["status"] == "active"
    missing = body["items"][1]
    assert missing["found"] is False
    assert missing["status"] == "unknown"

    assert client.get("/api/models/compare", params={"ids": "only-one"}).status_code == 422
    assert (
        client.get("/api/models/compare", params={"ids": "a,b,c,d"}).status_code == 422
    )


def test_shared_answers_roundtrip(client, seeded):
    payload = {
        "question": "What is the Sarvam 105B context window?",
        "answer": "Sarvam 105B has a 128K context window [E1].",
        "response_language": "en-IN",
        "detected_language": "en-IN",
        "citations": [
            {
                "evidence_id": "E1",
                "source_title": "Sarvam Docs",
                "url": "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
                "heading": "Sarvam-105B",
                "document_id": "doc-1",
                "version_id": "ver-1",
                "version_number": 2,
                "publication_date": None,
                "indexed_at": "2026-12-23T12:00:00Z",
                "snippet": "128K context window",
            }
        ],
        "related_documents": [],
        "retrieval_metadata": {"evidence_count": 1, "sufficient_evidence": True},
        "provider_used": True,
    }
    created = client.post("/api/answers", json=payload)
    assert created.status_code == 200
    body = created.json()
    assert body["id"]
    assert body["share_path"] == f"/?a={body['id']}"
    assert body["question"] == payload["question"]

    fetched = client.get(f"/api/answers/{body['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["answer"] == payload["answer"]
    assert fetched.json()["citations"][0]["evidence_id"] == "E1"

    assert client.get("/api/answers/does-not-exist").status_code == 404


async def test_admin_feedback_analytics_requires_token(client, db_session, seeded):
    db_session.add_all(
        [
            Feedback(question="Q1", feedback_type="helpful"),
            Feedback(question="Q2", feedback_type="not_helpful"),
            Feedback(question="Q3", feedback_type="issue", message="Wrong citation"),
        ]
    )
    await db_session.commit()

    settings.admin_api_token = ""
    assert client.get("/api/admin/feedback/analytics").status_code == 503

    settings.admin_api_token = "secret-token"
    assert client.get("/api/admin/feedback/analytics").status_code == 401

    response = client.get(
        "/api/admin/feedback/analytics", headers={"X-Admin-Token": "secret-token"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3
    assert body["by_type"] == {"helpful": 1, "not_helpful": 1, "issue": 1}
    assert body["helpful_rate"] == 0.5
    assert body["recent_issues"][0]["message"] == "Wrong citation"
    assert body["daily"]


def test_health_includes_index_health_fields(client, seeded):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["documents_total"] == 4
    assert body["sources_total"] == 2
    assert body["sources_active"] == 2
    assert "sources_stale" in body
    assert "sources_failed" in body
    assert "sources_healthy" in body
    assert "sources_zero_documents" in body
    assert "last_job" in body


async def _add_doc(
    db_session,
    source,
    *,
    url: str,
    title: str,
    category: str,
    content: str,
    publication_date: datetime | None = None,
):
    doc = Document(
        source_id=source.id,
        canonical_url=url,
        original_url=url,
        title=title,
        category=category,
        language="en-IN",
    )
    db_session.add(doc)
    await db_session.flush()
    version = DocumentVersion(
        document_id=doc.id,
        version_number=1,
        content=content,
        content_hash=f"h-{doc.id}",
        publication_date=publication_date,
        last_changed_at=publication_date or datetime(2026, 12, 24, 9, tzinfo=timezone.utc),
        indexed_at=publication_date or datetime(2026, 12, 24, 9, tzinfo=timezone.utc),
    )
    db_session.add(version)
    await db_session.flush()
    doc.current_version_id = version.id
    return doc, version


def test_stats_examples_total_matches_examples_endpoint(client, seeded):
    stats = client.get("/api/stats").json()
    examples = client.get("/api/examples").json()
    assert stats["examples_total"] == examples["meta"]["total"]
    assert examples["pages_count"] >= 1


async def test_compare_ignores_parameter_deprecation_and_reports_model_deprecation(
    client, db_session, seeded
):
    docs_source = seeded["docs_source"]
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/api/token-factory/models/sarvam-33b",
        title="Sarvam-33B",
        category="model_doc",
        content="# Sarvam-33B\n\nThe `temperature` parameter is deprecated.\n",
    )
    await _add_doc(
        db_session,
        seeded["pricing_source"],
        url="https://www.sarvam.ai/api-pricing-33b",
        title="Sarvam API Pricing",
        category="pricing",
        content="# Pricing\n\n| Model | Price |\n|---|---|\n| Sarvam-33B | **Rs 5** per 1M tokens |\n",
    )
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/api/token-factory/models/sarvam-old",
        title="Sarvam-Old",
        category="model_doc",
        content=(
            "# Sarvam-Old\n\n## Sunset\n\n"
            "This model is deprecated and will be shut down on 2026-12-31. "
            "Migrate to sarvam-105b.\n"
        ),
    )
    await db_session.commit()

    response = client.get("/api/models/compare", params={"ids": "sarvam-33b,sarvam-old"})
    assert response.status_code == 200
    by_id = {item["model_id"]: item for item in response.json()["items"]}
    assert by_id["sarvam-33b"]["status"] == "active"
    assert by_id["sarvam-old"]["status"] == "deprecated"
    assert (
        by_id["sarvam-old"]["status_url"]
        == "https://docs.sarvam.ai/api/token-factory/models/sarvam-old"
    )
    assert by_id["sarvam-old"]["status_source_title"] == "Sarvam Docs"
    assert by_id["sarvam-33b"]["pricing"] == ["Sarvam-33B · Rs 5 per 1M tokens"]


async def test_pricing_excludes_non_pricing_categories_and_dedupes(client, db_session, seeded):
    docs_source = seeded["docs_source"]
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b-copy",
        title="Sarvam-105B copy",
        category="model_doc",
        content=(
            "# Sarvam-105B\n\n"
            "| Model | Price |\n"
            "|---|---|\n"
            "| Sarvam-105B | Rs 10 per 1M tokens |\n"
        ),
    )
    await _add_doc(
        db_session,
        docs_source,
        url="https://www.sarvam.ai/terms",
        title="Terms",
        category="legal",
        content="# Terms\n\nRate limit: 999 requests per minute.\n",
    )
    # A legal page miscategorised as documentation is still not pricing.
    await _add_doc(
        db_session,
        docs_source,
        url="https://www.sarvam.ai/terms-of-service",
        title="Terms of Service",
        category="documentation",
        content="# Terms of Service\n\nRate limit: 888 requests per minute.\n",
    )
    # Same price line with different punctuation is a duplicate.
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b-copy-2",
        title="Sarvam-105B copy 2",
        category="model_doc",
        content="# Sarvam-105B\n\nSarvam-105B · Rs 10 per 1M tokens.\n",
    )
    await _add_doc(
        db_session,
        docs_source,
        url="https://www.sarvam.ai/blog/pricing-post",
        title="Blog pricing",
        category="blog",
        content="# Blog\n\nPricing: Rs 99 per 1M tokens.\n",
    )
    await db_session.commit()

    body = client.get("/api/pricing").json()
    values = [item["value_text"] for item in body["items"]]
    assert not any("999 requests" in value for value in values)
    assert not any("888 requests" in value for value in values)
    assert not any("Rs 99" in value for value in values)
    matching = [item for item in body["items"] if "Rs 10 per 1M tokens" in item["value_text"]]
    assert len(matching) == 1
    assert matching[0]["source_title"] == "Sarvam API Pricing"
    assert matching[0]["cells"] == ["Sarvam-105B", "Rs 10 per 1M tokens"]
    assert all("|" not in value and "*" not in value for value in values)


async def test_deprecations_dedupe_across_docs_prefers_authoritative(client, db_session, seeded):
    blog_source = Source(
        url="https://www.sarvam.ai/blog",
        domain="www.sarvam.ai",
        title="Sarvam Blog",
        category="blog",
        source_type="website",
        reliability="official",
    )
    db_session.add(blog_source)
    await db_session.flush()
    await _add_doc(
        db_session,
        blog_source,
        url="https://www.sarvam.ai/blog/deprecation",
        title="Deprecation blog",
        category="blog",
        content=(
            "# Changelog\n\n## Deprecation\n\n"
            "The `GET /v1/old` endpoint is deprecated and will be shut down on 2026-06-30. "
            "Use `GET /v2/new` instead.\n"
        ),
    )
    # GitHub pages are not a deprecation source; a duplicate with backticks is
    # the same notice.
    await _add_doc(
        db_session,
        blog_source,
        url="https://github.com/sarvamai/sarvam-examples/blob/main/README.md",
        title="Examples README",
        category="github",
        content=(
            "# Examples\n\n## Deprecation\n\n"
            "The `GET /v1/old` endpoint is deprecated and will be shut down on 2026-06-30. "
            "Use `GET /v2/new` instead.\n"
        ),
    )
    await _add_doc(
        db_session,
        seeded["docs_source"],
        url="https://docs.sarvam.ai/changelog/2026/12/22",
        title="Sarvam Changelog — 22 Dec 2026: Old endpoint",
        category="changelog",
        content=(
            "# Changelog\n\n## Deprecation\n\n"
            "The `GET /v1/old` endpoint is deprecated and will be shut down on 2026-06-30. "
            "Use `GET /v2/new` instead.\n"
        ),
    )
    await db_session.commit()

    items = client.get("/api/deprecations").json()["items"]
    assert len(items) == 1
    assert items[0]["source_title"] == "Sarvam Docs"
    assert items[0]["category"] != "github"


async def test_examples_dedupe_across_docs_and_counts(client, db_session, seeded):
    docs_source = seeded["docs_source"]
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/api/api-guides-tutorials/chat/example",
        title="Chat guide",
        category="documentation",
        content="# Chat\n\n```python\nprint(\"hello\")\n```\n",
    )
    await db_session.commit()

    body = client.get("/api/examples").json()
    assert body["meta"]["total"] == 3
    # Four distinct source pages feed the three deduped snippets.
    assert body["pages_count"] == 4
    assert body["facets"]["language_counts"]["python"] == 2
    assert body["facets"]["language_counts"]["bash"] == 1
    merged = [
        item
        for item in body["items"]
        if item["language"] == "python" and 'print("hello")' in item["code"]
    ]
    assert len(merged) == 1
    assert len(merged[0]["sources"]) == 2


async def test_error_snippets_clean_markdown_and_dedupe_across_docs(
    client, db_session, seeded
):
    docs_source = seeded["docs_source"]
    for index in (1, 2):
        await _add_doc(
            db_session,
            docs_source,
            url=f"https://docs.sarvam.ai/api/errors-{index}",
            title=f"Errors {index}",
            category="documentation",
            content=(
                "# Errors\n\n"
                "### Unauthorized (401)\n\n"
                "| 401 | Unauthorized | Missing key |\n"
            ),
        )
    await db_session.commit()

    body = client.get("/api/error-codes/401").json()
    snippets = [source["snippet"] for source in body["sources"]]
    assert snippets
    assert all(not snippet.startswith("#") for snippet in snippets)
    assert all("|" not in snippet for snippet in snippets)
    assert len(snippets) == len(set(snippets))
    assert any("401 · Unauthorized · Missing key" in snippet for snippet in snippets)


async def test_pricing_rejects_heading_labels_and_eula_rows(client, db_session, seeded):
    docs_source = seeded["docs_source"]
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/pricing-raw",
        title="Pricing raw",
        category="documentation",
        content=(
            "# Pricing\n\n"
            "## Pricing\n\n"
            "| Boards API overview | 1 |\n"
            "| Related | See pricing page |\n"
            "| Sarvam-105B | Rs 10 per 1M tokens |\n\n"
            "This EULA governs use of the licence agreement and limitation of liability.\n"
        ),
    )
    await db_session.commit()

    body = client.get("/api/pricing").json()
    labels = [item["label"] for item in body["items"]]
    values = [item["value_text"] for item in body["items"]]
    assert "Pricing" not in labels
    assert "Boards API overview" not in labels
    assert "Related" not in labels
    assert all("##" not in label for label in labels)
    assert all("|" not in value for value in values)
    assert all("EULA" not in value for value in values)


async def test_deprecations_parse_model_replacements_and_ignore_other_models(
    client, db_session, seeded
):
    docs_source = seeded["docs_source"]
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/models/bulbul-v1",
        title="Bulbul v1",
        category="model_doc",
        content=(
            "# Bulbul v1\n\n"
            "## Deprecation\n\n"
            "Bulbul v1 is deprecated and will be shut down on 2026-06-30. "
            "Migrate to bulbul:v2.\n"
        ),
    )
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/models/saarika",
        title="Saarika",
        category="model_doc",
        content=(
            "# Saarika\n\n"
            "## Deprecation\n\n"
            "Saarika is deprecated. Migrate to using saarika:v2.\n"
        ),
    )
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/models/bulbul-v2",
        title="Bulbul v2",
        category="model_doc",
        content="# Bulbul v2\n\nText-to-speech model.\n",
    )
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/models/saarika-v2",
        title="Saarika v2",
        category="model_doc",
        content="# Saarika v2\n\nSpeech-to-text model.\n",
    )
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/models/sarvam-105b",
        title="Sarvam-105B",
        category="model_doc",
        content=(
            "# Sarvam-105B\n\n"
            "## Deprecations\n\n"
            "Sarvam-M is deprecated and will be shut down on 2026-06-30. "
            "Migrate to Sarvam-105B.\n"
        ),
    )
    await db_session.commit()

    items = client.get("/api/deprecations").json()["items"]
    by_item = {item["deprecated_item"]: item for item in items}
    assert by_item["bulbul-v1"]["replacement"] == "bulbul:v2"
    assert by_item["saarika"]["replacement"] == "saarika:v2"
    assert "sarvam-105b" not in by_item
    assert all("|" not in item["summary"] for item in items)


async def test_examples_dedupe_whitespace_and_comment_variants(client, db_session, seeded):
    docs_source = seeded["docs_source"]
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/api/api-guides-tutorials/chat/example-2",
        title="Chat guide 2",
        category="documentation",
        content="# Chat\n\n```python\nprint(\"hello\")   \n\n```\n",
    )
    await _add_doc(
        db_session,
        docs_source,
        url="https://docs.sarvam.ai/api/api-guides-tutorials/chat/example-3",
        title="Chat guide 3",
        category="documentation",
        content=(
            "# Chat\n\n"
            "```python\n"
            "# same example with a comment\n"
            "print(\"hello\")\n"
            "```\n"
        ),
    )
    await db_session.commit()

    body = client.get("/api/examples").json()
    python_examples = [item for item in body["items"] if item["language"] == "python"]
    assert len(python_examples) == 2
    assert sum(1 for item in python_examples if 'print("hello")' in item["code"]) == 1


async def test_sources_summary_health_and_zero_doc(client, db_session, seeded):
    now = datetime.now(timezone.utc)
    docs_source = seeded["docs_source"]
    pricing_source = seeded["pricing_source"]
    docs_source.last_successful_sync_at = now
    docs_source.last_failure_at = None
    pricing_source.last_successful_sync_at = now - timedelta(hours=1)
    pricing_source.last_failure_at = now
    zero_source = Source(
        url="https://docs.sarvam.ai/llms.txt",
        domain="docs.sarvam.ai",
        title="Docs index",
        category="documentation",
        source_type="index",
        reliability="official",
        is_active=True,
        check_interval_hours=6,
    )
    # Failed and long overdue: counts as failed only, never both stale and failed.
    old_failed_source = Source(
        url="https://www.sarvam.ai/blog",
        domain="www.sarvam.ai",
        title="Sarvam Blog",
        category="blog",
        source_type="website",
        reliability="official",
        is_active=True,
        check_interval_hours=6,
        last_successful_sync_at=now - timedelta(days=3),
        last_failure_at=now,
    )
    db_session.add_all([zero_source, old_failed_source])
    await db_session.commit()

    body = client.get("/api/sources").json()
    summary = body["summary"]
    assert summary["total_sources"] == 4
    assert summary["active_sources"] == 4
    assert summary["healthy_sources"] == 1
    assert summary["stale_sources"] == 1
    assert summary["failed_sources"] == 2
    assert (
        summary["healthy_sources"] + summary["stale_sources"] + summary["failed_sources"]
        == summary["active_sources"]
    )
    assert summary["zero_document_sources"] == 2
    by_title = {item["title"]: item for item in body["items"]}
    assert by_title["Sarvam Docs"]["is_stale"] is False
    assert by_title["Sarvam Docs"]["is_failed"] is False
    assert by_title["Sarvam API Pricing"]["is_failed"] is True
    assert by_title["Sarvam API Pricing"]["is_stale"] is False
    assert by_title["Docs index"]["is_stale"] is True
    assert by_title["Docs index"]["is_failed"] is False
    assert by_title["Sarvam Blog"]["is_failed"] is True
    assert by_title["Sarvam Blog"]["is_stale"] is False

    health = client.get("/api/health").json()
    assert health["sources_healthy"] == 1
    assert health["sources_zero_documents"] == 2


async def test_changes_total_matches_changes_endpoint(client, db_session, seeded):
    docs_source = seeded["docs_source"]
    website_doc = Document(
        source_id=docs_source.id,
        canonical_url="https://www.sarvam.ai/",
        original_url="https://www.sarvam.ai/",
        title="Home",
        category="website",
        language="en-IN",
    )
    db_session.add(website_doc)
    await db_session.flush()
    old_version = DocumentVersion(
        document_id=website_doc.id,
        version_number=1,
        content="# Home\n\nOld.",
        content_hash="w-old",
        last_changed_at=datetime(2026, 12, 20, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 20, tzinfo=timezone.utc),
    )
    new_version = DocumentVersion(
        document_id=website_doc.id,
        version_number=2,
        content="# Home\n\nNew.",
        content_hash="w-new",
        previous_version_id=old_version.id,
        last_changed_at=datetime(2026, 12, 23, 12, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 23, 12, tzinfo=timezone.utc),
    )
    db_session.add_all([old_version, new_version])
    await db_session.flush()
    website_doc.current_version_id = new_version.id
    db_session.add(
        ChangeEvent(
            document_id=website_doc.id,
            old_version_id=old_version.id,
            new_version_id=new_version.id,
            change_summary="1 line(s) changed.",
            summary_kind="diff",
            detected_at=datetime(2026, 12, 23, 12, tzinfo=timezone.utc),
        )
    )
    await db_session.commit()

    stats = client.get("/api/stats").json()
    changes = client.get("/api/changes").json()
    assert stats["changes_total"] == changes["meta"]["total"] == 1
