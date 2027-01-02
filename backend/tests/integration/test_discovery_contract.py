"""Contract tests for the discovery surfaces: pricing, deprecations, examples,
model catalogue capability tags, error-code source filtering and Compare status.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.db.models import Document, DocumentVersion, Source
from app.db.session import get_session_factory
from app.main import create_app
from app.services.insights import has_pricing_value, normalise_model_id, title_case_heading

PRICE_OR_LIMIT_RE = re.compile(
    r"(₹\s*\d|\$\s*\d|€\s*\d|\bRs\.?\s*\d|\bINR\s*\d|\bUSD\s*\d|"
    r"\b\d+(?:\.\d+)?\s*(?:₹|Rs\.?|INR|USD|\$|€)|\b\d+(?:\.\d+)?\s*credits?\b|"
    r"\b\d+(?:\.\d+)?\s*(?:per\s+1[KkMm]\b|per\s+1,?000\b|per\s+token\b|per\s+character\b)|"
    r"\b\d[\d,]*\s*(?:requests?|calls?)\s*(?:per|/)\s*(?:second|minute|hour|day)\b|"
    r"\b\d[\d,]*\s*(?:rpm|rps|qps)\b|\b\d[\d,]*\s*concurrent\b|"
    r"\bconcurren\w*\s*(?:requests?|calls?)?\s*[:=]?\s*\d|"
    r"\b\d[\d,]*\s*(?:tokens?|characters?|chars?|kb|mb|pages?|languages?)\b)",
    re.IGNORECASE,
)


@pytest.fixture
def app(db_engine):
    get_session_factory()
    return create_app()


@pytest.fixture
def client(app, db_engine, db_session):
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c


@pytest.fixture
async def sources(db_session):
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
    blog_source = Source(
        url="https://www.sarvam.ai/blog",
        domain="www.sarvam.ai",
        title="Sarvam Blog",
        category="blog",
        source_type="website",
        reliability="official",
    )
    db_session.add_all([docs_source, pricing_source, blog_source])
    await db_session.flush()
    return {"docs": docs_source, "pricing": pricing_source, "blog": blog_source}


async def _add_doc(
    db_session,
    source,
    *,
    url: str,
    title: str,
    category: str,
    content: str,
    published: datetime | None = None,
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
        publication_date=published,
        last_changed_at=published or datetime(2026, 12, 24, 9, tzinfo=timezone.utc),
        indexed_at=published or datetime(2026, 12, 24, 9, tzinfo=timezone.utc),
    )
    db_session.add(version)
    await db_session.flush()
    doc.current_version_id = version.id
    return doc, version


async def test_pricing_contract_groups_filters_dedupes_and_stats_total(
    client, db_session, sources
):
    await _add_doc(
        db_session,
        sources["pricing"],
        url="https://www.sarvam.ai/api-pricing",
        title="Sarvam API Pricing",
        category="pricing",
        content=(
            "# Pricing\n\n"
            "| Model | Price |\n"
            "|---|---|\n"
            "| Architecture | 3-tier per token |\n"
            "| Overview | See pricing page |\n"
            "| Example | curl https://api.sarvam.ai |\n"
            "| GPT-4o | See provider pricing |\n"
            "| Sarvam-105B | Input | Rs 10 per 1M tokens |\n"
            "| Sarvam-105B | Output | Rs 20 per 1M tokens |\n"
            "| Sarvam-105B | Input limits | 4096 tokens |\n"
            "| Sarvam-105B | Max input length | 8192 tokens |\n\n"
            "```bash\ncurl https://api.sarvam.ai/v2/chat/completions\n```\n\n"
            "Rate limit: 100 requests per minute per key.\n"
        ),
    )
    # A docs page with real prices plus error, setup and prose lines that must
    # never become pricing cards.
    await _add_doc(
        db_session,
        sources["docs"],
        url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        title="Sarvam-105B",
        category="model_doc",
        content=(
            "# Sarvam-105B\n\n"
            "Sarvam-105B · Input · Rs 10 per 1M tokens.\n\n"
            "## Overview\n\n"
            "Supports 11 languages and files up to 5 MB.\n"
            "Billed per request with credits.\n"
            "Free tier available.\n\n"
            "## Errors\n\n"
            "A missing key returns 401 Unauthorized.\n"
            "Too many calls return 429 Too Many Requests.\n\n"
            "## Setup\n\n"
            "Step 1: pip install sarvamai\n"
            "Send 2 requests to the endpoint.\n"
            "curl https://api.sarvam.ai/v2/chat/completions\n"
        ),
    )
    await db_session.commit()

    body = client.get("/api/pricing", params={"per_page": 100}).json()
    items = body["items"]
    assert items
    labels = {item["label"] for item in items}
    values = " ".join(item["value_text"] for item in items)
    assert "Architecture" not in labels
    assert "Overview" not in labels
    assert "Example" not in labels
    assert "GPT-4o" not in labels
    assert "curl" not in values.lower()
    # Error codes, setup steps, language/MB prose and bare per-request prose are
    # not pricing rows.
    for rejected in ("401", "429", "Step 1", "pip install", "11 languages", "5 MB"):
        assert rejected not in values, rejected
    assert "per request" not in values.lower()
    assert "credits" not in values.lower()
    assert "free tier" not in values.lower()

    # Every returned row carries an actual price, rate or limit value.
    for item in items:
        assert has_pricing_value(item["value_text"]), item
        assert PRICE_OR_LIMIT_RE.search(item["value_text"]), item

    # Group headings are Title Case, non-empty and never generic.
    for item in items:
        assert item["group"], item
        assert item["group"] == title_case_heading(item["group"]), item
        assert item["group"].lower() not in {"pricing", "overview", "setup", "errors"}

    # No duplicate normalised model + item + value rows remain.
    keys = [
        (
            normalise_model_id(item["model"]),
            normalise_model_id(item["item"]),
            re.sub(r"[^a-z0-9]+", " ", item["value_text"].lower()).strip(),
        )
        for item in items
    ]
    assert len(keys) == len(set(keys))

    # Input limits are their own kind, merged into one row, and not pricing.
    input_limit_rows = [item for item in items if item["item"] == "Input limits"]
    assert len(input_limit_rows) == 1
    assert input_limit_rows[0]["kind"] == "limit"
    assert "4096 tokens" in input_limit_rows[0]["value_text"]
    assert "8192 tokens" in input_limit_rows[0]["value_text"]
    assert all(item["kind"] != "limit" for item in items if item["kind"] == "price")

    # Kind filters return only that kind and agree with the summary counts.
    price_body = client.get("/api/pricing", params={"per_page": 100, "kind": "price"}).json()
    rate_body = client.get(
        "/api/pricing", params={"per_page": 100, "kind": "rate_limit"}
    ).json()
    limit_body = client.get("/api/pricing", params={"per_page": 100, "kind": "limit"}).json()
    assert price_body["items"] and all(i["kind"] == "price" for i in price_body["items"])
    assert rate_body["items"] and all(i["kind"] == "rate_limit" for i in rate_body["items"])
    assert limit_body["items"] and all(i["kind"] == "limit" for i in limit_body["items"])
    summary = body["summary"]
    assert summary["price_total"] == price_body["meta"]["total"]
    assert summary["rate_limit_total"] == rate_body["meta"]["total"]
    assert summary["limit_total"] == limit_body["meta"]["total"]
    assert summary["total_entries"] == body["meta"]["total"]
    assert summary["total_entries"] == (
        summary["price_total"] + summary["rate_limit_total"] + summary["limit_total"]
    )

    # Grouped response: groups are unique and flatten to the page items.
    groups = body["groups"]
    assert [group["group"] for group in groups] == sorted(
        (group["group"] for group in groups), key=str.lower
    )
    assert len({group["group"] for group in groups}) == len(groups)
    assert [item["id"] for group in groups for item in group["items"]] == [
        item["id"] for item in items
    ]
    assert body["meta"]["total_groups"] == len(groups)

    # Stable sort: repeated calls return the same order.
    again = client.get("/api/pricing", params={"per_page": 100}).json()
    assert [item["id"] for item in again["items"]] == [item["id"] for item in items]

    # Stats pricing_total is price-only and agrees with the Pricing tab count.
    stats = client.get("/api/stats").json()
    assert stats["pricing_total"] == summary["price_total"]
    assert stats["rate_limit_total"] == summary["rate_limit_total"]
    assert stats["limit_total"] == summary["limit_total"]


async def test_pricing_pagination_keeps_model_groups_whole(client, db_session, sources):
    rows = "\n".join(
        f"| Model-{index} | Input | Rs {index + 1} per 1M tokens |\n"
        f"| Model-{index} | Output | Rs {index + 11} per 1M tokens |"
        for index in range(1, 6)
    )
    await _add_doc(
        db_session,
        sources["pricing"],
        url="https://www.sarvam.ai/api-pricing",
        title="Sarvam API Pricing",
        category="pricing",
        content=f"# Pricing\n\n| Model | Item | Price |\n|---|---|---|\n{rows}\n",
    )
    await db_session.commit()

    pages = [
        client.get("/api/pricing", params={"per_page": 2, "page": page}).json()
        for page in (1, 2, 3)
    ]
    assert pages[0]["meta"]["total_groups"] == 5
    assert pages[0]["meta"]["total"] == 10
    assert [len(page["groups"]) for page in pages] == [2, 2, 1]
    seen_groups: set[str] = set()
    for page in pages:
        for group in page["groups"]:
            assert group["group"] not in seen_groups
            seen_groups.add(group["group"])
            # Both rows of a model stay on the same page.
            assert len(group["items"]) == 2
            assert {item["model"] for item in group["items"]} == {group["group"]}
    assert len(seen_groups) == 5
    # Repeated calls return the same order.
    again = client.get("/api/pricing", params={"per_page": 2, "page": 1}).json()
    assert [group["group"] for group in again["groups"]] == [
        group["group"] for group in pages[0]["groups"]
    ]


async def test_deprecations_contract_fixtures_merged_sources_and_catalogue_validation(
    client, db_session, sources
):
    docs = sources["docs"]
    # Catalogue models used to validate replacements.
    for model_id, title, content in (
        ("sarvam-105b", "Sarvam-105B", "# Sarvam-105B\n\nFlagship chat model.\n"),
        ("bulbul-v3", "Bulbul v3", "# Bulbul v3\n\nText-to-speech model.\n"),
        ("saaras-v4", "Saaras v4", "# Saaras v4\n\nSpeech-to-text model.\n"),
    ):
        await _add_doc(
            db_session,
            docs,
            url=f"https://docs.sarvam.ai/api/token-factory/models/{model_id}",
            title=title,
            category="model_doc",
            content=content,
        )
    # Sarvam-M deprecated in two sources: one card, two source links.
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/api/token-factory/models/sarvam-m",
        title="Sarvam-M",
        category="model_doc",
        content=(
            "# Sarvam-M\n\n## Deprecation\n\n"
            "Sarvam-M is deprecated on 2026-01-15 and will be shut down on 2026-06-30. "
            "Migrate to Sarvam-105B.\n"
        ),
    )
    await _add_doc(
        db_session,
        sources["blog"],
        url="https://www.sarvam.ai/blog/sarvam-m-sunset",
        title="Sarvam-M sunset",
        category="blog",
        content=(
            "# Changelog\n\n## Deprecation\n\n"
            "Sarvam-M is deprecated on 2026-01-15 and will be shut down on 2026-06-30. "
            "Migrate to Sarvam-105B.\n"
        ),
    )
    # Model IDs page: saaras:v2 -> saaras:v4.
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/models/model-ids",
        title="Model IDs",
        category="documentation",
        content=(
            "# Model IDs\n\n## Deprecation\n\n"
            "saaras:v2 is deprecated on 2026-02-01 and will be shut down on 2026-08-01. "
            "Migrate to saaras:v4.\n"
        ),
    )
    # bulbul:v2 -> bulbul:v3.
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/models/bulbul-v2",
        title="Bulbul v2",
        category="model_doc",
        content=(
            "# Bulbul v2\n\n## Deprecation\n\n"
            "Bulbul v2 is deprecated and will be shut down on 2026-09-30. "
            "Migrate to bulbul:v3.\n"
        ),
    )
    # saarika -> saaras:v4.
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/models/saarika",
        title="Saarika",
        category="model_doc",
        content=(
            "# Saarika\n\n## Deprecation\n\n"
            "Saarika is deprecated and will be shut down on 2026-10-31. "
            "Migrate to saaras:v4.\n"
        ),
    )
    # Low confidence: no explicit replacement pattern -> null, never a random word.
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/models/sarvam-low",
        title="Sarvam-Low",
        category="model_doc",
        content=(
            "# Sarvam-Low\n\n## Deprecation\n\n"
            "Sarvam-Low is deprecated. Use the new endpoint instead.\n"
        ),
    )
    # Unknown replacement model is not in the catalogue -> null.
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/models/sarvam-unknown",
        title="Sarvam-Unknown",
        category="model_doc",
        content=(
            "# Sarvam-Unknown\n\n## Deprecation\n\n"
            "Sarvam-Unknown is deprecated. Migrate to sarvam-999b.\n"
        ),
    )
    await db_session.commit()

    items = client.get("/api/deprecations", params={"per_page": 100}).json()["items"]
    by_item = {normalise_model_id(item["deprecated_item"]): item for item in items}
    # One card per normalised deprecated item.
    keys = [normalise_model_id(item["deprecated_item"]) for item in items]
    assert len(keys) == len(set(keys))

    sarvam_m = by_item["sarvam-m"]
    assert sarvam_m["deprecated_date"] == "2026-01-15"
    assert sarvam_m["shutdown_date"] == "2026-06-30"
    assert sarvam_m["replacement"] == "Sarvam-105B"
    assert len(sarvam_m["sources"]) >= 2
    assert len({source["url"] for source in sarvam_m["sources"]}) >= 2
    assert sarvam_m["url"] in {source["url"] for source in sarvam_m["sources"]}

    saaras_v2 = by_item["saaras-v2"]
    assert saaras_v2["replacement"] == "saaras:v4"
    assert saaras_v2["deprecated_date"] == "2026-02-01"

    bulbul_v2 = by_item["bulbul-v2"]
    assert bulbul_v2["replacement"] == "bulbul:v3"

    saarika = by_item["saarika"]
    assert saarika["replacement"] == "saaras:v4"

    low = by_item["sarvam-low"]
    assert low["replacement"] is None
    unknown = by_item["sarvam-unknown"]
    assert unknown["replacement"] is None

    catalogue = {"sarvam-105b", "bulbul-v3", "saaras-v4"}
    for item in items:
        replacement = item["replacement"]
        if replacement and not replacement.startswith(("GET ", "POST ", "PUT ", "PATCH ", "DELETE ")):
            assert normalise_model_id(replacement) in catalogue, item


async def test_examples_contract_dedupe_sources_model_variants_and_products(
    client, db_session, sources
):
    docs = sources["docs"]
    snippet = (
        "from sarvamai import SarvamAI\n"
        "client = SarvamAI(api_subscription_key=\"KEY\")\n"
        "response = client.chat.completions(model=\"sarvam-105b\", messages=[])\n"
    )
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/api/api-guides-tutorials/chat/example-a",
        title="Chat guide A",
        category="documentation",
        content=f"# Chat\n\n```python\n{snippet}```\n",
    )
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/api/api-guides-tutorials/chat/example-b",
        title="Chat guide B",
        category="documentation",
        content=f"# Chat\n\n```python\n# same snippet\n{snippet}```\n",
    )
    # Same snippet but a different model name stays distinct and is labelled.
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/api/api-guides-tutorials/chat/example-c",
        title="Chat guide C",
        category="documentation",
        content=(
            "# Chat\n\n```python\n"
            "from sarvamai import SarvamAI\n"
            "client = SarvamAI(api_subscription_key=\"KEY\")\n"
            "response = client.chat.completions(model=\"sarvam-m\", messages=[])\n"
            "```\n"
        ),
    )
    # Internal/migration bucket maps to a canonical product.
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/api/api-guides-tutorials/migration/tts-guide",
        title="Migration guide",
        category="documentation",
        content=(
            "# Text to Speech\n\n```python\n"
            "from sarvamai import SarvamAI\n"
            "client = SarvamAI(api_subscription_key=\"KEY\")\n"
            "audio = client.text_to_speech.convert(model=\"bulbul:v2\", text=\"hi\")\n"
            "```\n"
        ),
    )
    await db_session.commit()

    body = client.get("/api/examples", params={"per_page": 100}).json()
    items = body["items"]
    assert body["meta"]["total"] == len(items)

    chat_snippet = [
        item
        for item in items
        if item["language"] == "python" and "client = SarvamAI" in item["code"]
    ]
    # Two identical snippets collapse to one card with two source pages.
    sarvam_105b = [item for item in chat_snippet if item["model"] == "sarvam-105b"]
    assert len(sarvam_105b) == 1
    assert len(sarvam_105b[0]["sources"]) == 2
    assert len({source["url"] for source in sarvam_105b[0]["sources"]}) == 2

    # Model-name variant stays distinct and labels the model in the title.
    sarvam_m = [item for item in chat_snippet if item["model"] == "sarvam-m"]
    assert len(sarvam_m) == 1
    assert sarvam_m[0]["id"] != sarvam_105b[0]["id"]
    assert "sarvam-m" in (sarvam_m[0]["heading"] or "").lower()

    # Canonical product facets: no internal/migration buckets.
    products = set(body["facets"]["products"])
    assert "Text to Speech" in products
    assert "Chat" in products
    for hidden in ("migration", "api-guides-tutorials", "token-factory", "models", "internal"):
        assert hidden not in products
    tts = [item for item in items if "bulbul:v2" in item["code"]]
    assert tts and tts[0]["product"] == "Text to Speech"

    # Search returns no identical cards.
    search = client.get(
        "/api/examples", params={"q": "client = SarvamAI", "per_page": 100}
    ).json()
    fingerprints = [
        re.sub(r"\s+", " ", item["code"]).strip() for item in search["items"]
    ]
    assert len(fingerprints) == len(set(fingerprints))


async def test_models_catalogue_capability_tags_and_shared_deprecation_flag(
    client, db_session, sources
):
    docs = sources["docs"]
    models = [
        ("sarvam-105b", "Sarvam-105B", "# Sarvam-105B\n\nFlagship chat model with a 128K context window.\n"),
        ("sarvam-vision", "Sarvam Vision", "# Sarvam Vision\n\nVision language model for images.\n"),
        ("bulbul-v2", "Bulbul v2", "# Bulbul v2\n\nText-to-speech model.\n"),
        ("bulbul-v3", "Bulbul v3", "# Bulbul v3\n\nText-to-speech model.\n"),
        ("sarvam-translate", "Sarvam Translate", "# Sarvam Translate\n\nHigh-quality translation.\n"),
        ("saaras-v2", "Saaras v2", "# Saaras v2\n\nSpeech-to-text model.\n"),
        ("saarika", "Saarika", "# Saarika\n\nSpeech-to-text model.\n"),
        ("embeddinggemma-2", "EmbeddingGemma", "# EmbeddingGemma\n\nEmbedding model.\n"),
        (
            "sarvam-old",
            "Sarvam-Old",
            "# Sarvam-Old\n\n## Sunset\n\n"
            "This model is deprecated and will be shut down on 2026-12-31. "
            "Migrate to sarvam-105b.\n",
        ),
    ]
    for model_id, title, content in models:
        await _add_doc(
            db_session,
            docs,
            url=f"https://docs.sarvam.ai/api/token-factory/models/{model_id}",
            title=title,
            category="model_doc",
            content=content,
        )
    await db_session.commit()

    body = client.get("/api/models", params={"per_page": 100}).json()
    by_id = {item["model_id"]: item for item in body["items"]}
    assert by_id["sarvam-105b"]["capability_tags"] == ["chat"]
    assert by_id["sarvam-vision"]["capability_tags"] == ["chat", "vision"]
    assert by_id["bulbul-v2"]["capability_tags"] == ["tts"]
    assert by_id["bulbul-v3"]["capability_tags"] == ["tts"]
    assert by_id["sarvam-translate"]["capability_tags"] == ["translate"]
    assert by_id["saaras-v2"]["capability_tags"] == ["stt"]
    assert by_id["saarika"]["capability_tags"] == ["stt"]
    assert by_id["embeddinggemma-2"]["capability_tags"] == ["embeddings"]
    assert by_id["sarvam-old"]["is_deprecated"] is True
    assert by_id["sarvam-105b"]["is_deprecated"] is False

    # Chat includes text and vision chat models; translate excludes speech/vision.
    chat_ids = {mid for mid, item in by_id.items() if "chat" in item["capability_tags"]}
    assert {"sarvam-105b", "sarvam-vision"} <= chat_ids
    translate_ids = {
        mid for mid, item in by_id.items() if "translate" in item["capability_tags"]
    }
    assert translate_ids == {"sarvam-translate"}
    assert not (translate_ids & {"saaras-v2", "saarika", "sarvam-vision"})
    tts_ids = {mid for mid, item in by_id.items() if "tts" in item["capability_tags"]}
    assert {"bulbul-v2", "bulbul-v3"} <= tts_ids

    # Deprecations endpoint has the same card.
    deprecations = client.get("/api/deprecations").json()["items"]
    deprecated_ids = {normalise_model_id(item["deprecated_item"]) for item in deprecations}
    assert "sarvam-old" in deprecated_ids

    # Compare status uses the same deprecation flag as Models/Deprecations.
    compare = client.get(
        "/api/models/compare", params={"ids": "sarvam-old,sarvam-105b"}
    ).json()
    compare_by_id = {item["model_id"]: item for item in compare["items"]}
    assert compare_by_id["sarvam-old"]["status"] == "deprecated"
    assert compare_by_id["sarvam-old"]["is_deprecated"] is True
    assert compare_by_id["sarvam-105b"]["status"] == "active"
    assert compare_by_id["sarvam-105b"]["is_deprecated"] is False


async def test_models_catalogue_exposes_documented_api_model_ids(
    client, db_session, sources
):
    docs = sources["docs"]
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul",
        title="Bulbul",
        category="model_doc",
        content=(
            "# Bulbul\n\n## At a glance\n\n"
            "| Model ID | `bulbul:v4-flash` (latest), `bulbul:v3` (API default) |\n"
            "| --- | --- |\n"
            "| What it does | Text-to-speech model. |\n"
        ),
    )
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/api/token-factory/models/glm-5-3-flash",
        title="GLM-5.3 Flash",
        category="model_doc",
        content=(
            "# GLM-5.3 Flash\n\n| Model ID | `glm5.3-flash` |\n| --- | --- |\n"
            "| Input -> output | Text + image -> text |\n"
        ),
    )
    await _add_doc(
        db_session,
        docs,
        url="https://docs.sarvam.ai/api/token-factory/models/sarvam-vision",
        title="Sarvam Vision",
        category="model_doc",
        content="# Sarvam Vision\n\nVision language model for images.\n",
    )
    await db_session.commit()

    body = client.get("/api/models", params={"per_page": 100}).json()
    by_id = {item["model_id"]: item for item in body["items"]}
    assert by_id["bulbul"]["api_model_ids"] == ["bulbul:v4-flash", "bulbul:v3"]
    assert by_id["glm-5-3-flash"]["api_model_ids"] == ["glm5.3-flash"]
    # Pages without a documented API id keep the catalogue id.
    assert by_id["sarvam-vision"]["api_model_ids"] == ["sarvam-vision"]


async def test_error_codes_exclude_npm_registry_and_generic_pages(
    client, db_session, sources
):
    npm_source = Source(
        url="https://registry.npmjs.org/sarvamai",
        domain="registry.npmjs.org",
        title="sarvamai - npm",
        category="documentation",
        source_type="website",
        reliability="third_party",
    )
    db_session.add(npm_source)
    await db_session.flush()
    await _add_doc(
        db_session,
        npm_source,
        url="https://registry.npmjs.org/sarvamai",
        title="sarvamai - npm",
        category="documentation",
        content="# npm\n\nA missing key returns 401 Unauthorized.\n",
    )
    await _add_doc(
        db_session,
        sources["docs"],
        url="https://docs.sarvam.ai/about",
        title="About",
        category="documentation",
        content="# About\n\nA missing key returns 401 Unauthorized.\n",
    )
    await _add_doc(
        db_session,
        sources["pricing"],
        url="https://www.sarvam.ai/pricing",
        title="Pricing",
        category="pricing",
        content="# Pricing\n\nA missing key returns 401 Unauthorized.\n",
    )
    await _add_doc(
        db_session,
        sources["docs"],
        url="https://docs.sarvam.ai/api-reference/errors",
        title="Error codes",
        category="api_reference",
        content="# Error codes\n\nA missing key returns 401 Unauthorized.\n",
    )
    await db_session.commit()

    body = client.get("/api/error-codes/401").json()
    urls = [source["url"] for source in body["sources"]]
    assert "https://docs.sarvam.ai/api-reference/errors" in urls
    assert not any("npmjs" in url for url in urls)
    assert "https://docs.sarvam.ai/about" not in urls
    assert "https://www.sarvam.ai/pricing" not in urls
