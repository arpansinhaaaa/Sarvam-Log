"""Unit tests for the pure insight extractors and scoring helpers."""

from __future__ import annotations

from datetime import date, datetime, timezone

from app.services.insights import (
    _clean_markdown,
    build_follow_up_questions,
    canonical_pricing_item,
    canonical_product,
    capability_tags_for,
    clean_card_text,
    clean_deprecated_item,
    code_fingerprint,
    compute_confidence,
    documented_model_ids,
    extract_deprecations,
    extract_error_code_snippets,
    extract_examples,
    extract_pricing_entries,
    has_pricing_value,
    normalise_code,
    normalise_model_id,
    title_case_heading,
)
from app.db.repositories.insights import parse_week


def test_extract_deprecations_finds_item_date_replacement_and_code():
    content = (
        "# Changelog\n\n"
        "## Deprecation\n\n"
        "The `GET /v1/old` endpoint is deprecated and will be shut down on 2026-06-30. "
        "Use `GET /v2/new` instead.\n\n"
        "```python\nclient.get('/v2/new')\n```\n"
    )
    guides = extract_deprecations(
        content,
        title="Changelog",
        url="https://docs.sarvam.ai/changelog/2026/12/21",
        category="changelog",
    )
    assert len(guides) == 1
    guide = guides[0]
    assert guide.deprecated_item == "GET /v1/old"
    assert guide.kind == "api"
    assert guide.shutdown_date == date(2026, 6, 30)
    assert guide.replacement == "GET /v2/new"
    assert guide.code_changes == [("python", "client.get('/v2/new')")]


def test_extract_deprecations_ignores_normal_content():
    content = "# Overview\n\nThis page explains how to use the API.\n"
    assert (
        extract_deprecations(
            content,
            title="Overview",
            url="https://docs.sarvam.ai/api/overview",
            category="documentation",
        )
        == []
    )


def test_extract_deprecations_model_slug_and_month_date():
    content = (
        "# Sarvam-105B\n\n"
        "## Sunset\n\n"
        "This model is deprecated and will be retired on 31 December 2026. "
        "Migrate to sarvam-105b-v2.\n"
    )
    guides = extract_deprecations(
        content,
        title="Sarvam-105B",
        url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        category="model_doc",
    )
    assert len(guides) == 1
    assert guides[0].deprecated_item == "sarvam-105b"
    assert guides[0].kind == "model"
    assert guides[0].shutdown_date == date(2026, 12, 31)
    assert guides[0].replacement == "sarvam-105b-v2"


def test_extract_deprecations_ignores_deprecated_parameters():
    content = (
        "# Sarvam-105B\n\n"
        "## Parameters\n\n"
        "The `temperature` parameter is deprecated and will be removed in a future release.\n"
    )
    assert (
        extract_deprecations(
            content,
            title="Sarvam-105B",
            url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
            category="model_doc",
        )
        == []
    )


def test_extract_deprecations_ignores_code_comments():
    content = (
        "# Sarvam-105B\n\n"
        "```python\n# deprecated parameter\nprint('hi')\n```\n"
    )
    assert (
        extract_deprecations(
            content,
            title="Sarvam-105B",
            url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
            category="model_doc",
        )
        == []
    )


def test_extract_pricing_entries_cleans_markdown_and_splits_cells():
    content = (
        "# Pricing\n\n"
        "| Model | Price |\n"
        "|---|---|\n"
        "| **Sarvam-105B** | [Rs 10](https://example.com) per `1M` tokens |\n"
    )
    entries = extract_pricing_entries(content)
    price = next(entry for entry in entries if entry.kind == "price")
    assert price.cells == ["Sarvam-105B", "Rs 10 per 1M tokens"]
    assert price.value_text == "Sarvam-105B · Rs 10 per 1M tokens"
    assert "|" not in price.value_text
    assert "**" not in price.value_text
    assert "`" not in price.value_text


def test_extract_pricing_entries_handles_tables_and_rate_limits():
    content = (
        "# Pricing\n\n"
        "| Model | Price |\n"
        "|---|---|\n"
        "| Sarvam-105B | Rs 10 per 1M tokens |\n\n"
        "## Limits\n\n"
        "Rate limit: 100 requests per minute per key.\n"
    )
    entries = extract_pricing_entries(content)
    kinds = {entry.kind for entry in entries}
    assert "price" in kinds
    assert "rate_limit" in kinds
    price = next(entry for entry in entries if entry.kind == "price")
    assert "Sarvam-105B" in price.value_text
    assert "Rs 10 per 1M tokens" in price.value_text
    rate = next(entry for entry in entries if entry.kind == "rate_limit")
    assert "100 requests per minute" in rate.value_text


def test_extract_error_code_snippets_matches_whole_code_only():
    content = (
        "# Errors\n\n"
        "A missing key returns 401 Unauthorized.\n"
        "Too many calls return 429 Too Many Requests.\n"
        "The number 1401 is not an error code.\n"
    )
    snippets = extract_error_code_snippets(content, 401)
    assert any("401 Unauthorized" in snippet for snippet in snippets)
    assert all("1401" not in snippet for snippet in snippets)
    assert extract_error_code_snippets(content, 429)


def test_extract_examples_normalises_languages_and_keeps_heading():
    content = (
        "# API\n\n"
        "## Chat\n\n"
        "```python\nprint('hi')\n```\n\n"
        "```js\nconsole.log('hi')\n```\n\n"
        "```json\n{\"a\": 1}\n```\n"
    )
    examples = extract_examples(content)
    assert [example.language for example in examples] == ["python", "javascript"]
    assert examples[0].heading == "Chat"


def test_compute_confidence_levels():
    none = compute_confidence(
        sufficient=False,
        evidence_count=0,
        vector_top_score=0.9,
        keyword_hit_count=5,
        provider_used=False,
    )
    assert none.level == "none"
    assert none.score == 0.0

    high = compute_confidence(
        sufficient=True,
        evidence_count=5,
        vector_top_score=0.8,
        keyword_hit_count=5,
        provider_used=True,
    )
    assert high.level == "high"

    medium = compute_confidence(
        sufficient=True,
        evidence_count=2,
        vector_top_score=0.6,
        keyword_hit_count=2,
        provider_used=True,
    )
    assert medium.level == "medium"

    low = compute_confidence(
        sufficient=True,
        evidence_count=1,
        vector_top_score=0.1,
        keyword_hit_count=0,
        provider_used=True,
    )
    assert low.level == "low"


def test_compute_confidence_drops_when_evidence_is_not_official():
    official = compute_confidence(
        sufficient=True,
        evidence_count=2,
        vector_top_score=0.9,
        keyword_hit_count=5,
        provider_used=True,
        official_evidence_count=2,
    )
    assert official.level == "high"
    assert "not official" not in official.reason

    mixed = compute_confidence(
        sufficient=True,
        evidence_count=2,
        vector_top_score=0.9,
        keyword_hit_count=5,
        provider_used=True,
        official_evidence_count=0,
    )
    assert mixed.level != "high"
    assert mixed.score < official.score
    assert "2 of 2 cited source(s) are not official." in mixed.reason


def test_build_follow_up_questions_uses_cited_headings_and_grounded_entities():
    questions = build_follow_up_questions(
        "What is Sarvam-105B?",
        citations=[
            {
                "heading": "Context window",
                "source_title": "Sarvam-105B",
                "snippet": "Sarvam-105B has a 128K context window.",
            }
        ],
        entity_terms=["sarvam-105b"],
    )
    assert len(questions) == 3
    assert len(set(questions)) == 3
    assert all(question != "What is Sarvam-105B?" for question in questions)
    assert "What does the documentation say about Context window?" in questions
    assert "How do I use sarvam-105b in Python?" in questions
    assert "What are the limits for sarvam-105b?" in questions


def test_build_follow_up_questions_ignores_entities_not_in_cited_evidence():
    questions = build_follow_up_questions(
        "What is Sarvam-999B?",
        citations=[
            {
                "heading": "Overview",
                "source_title": "Sarvam-105B",
                "snippet": "Sarvam-105B has a 128K context window.",
            }
        ],
        entity_terms=["Sarvam-999B"],
    )
    assert questions == []


def test_build_follow_up_questions_is_empty_without_citations():
    questions = build_follow_up_questions(
        "What is Sarvam-999B?",
        citations=[],
        entity_terms=["Sarvam-999B"],
    )
    assert questions == []


def test_build_follow_up_questions_skips_generic_and_asked_headings():
    questions = build_follow_up_questions(
        "What does the documentation say about Context window?",
        citations=[
            {"heading": "Context window"},
            {"heading": "Overview"},
            {"heading": "Introduction"},
        ],
        entity_terms=[],
    )
    assert questions == []


def test_clean_markdown_strips_blockquotes_escapes_and_pipes():
    assert (
        _clean_markdown("> Deprecated Model: `sarvam-m` | old")
        == "Deprecated Model: sarvam-m · old"
    )
    assert _clean_markdown("\\editor_flow\\ pricing") == "editor_flow pricing"
    assert _clean_markdown("# - item") == "item"
    assert "##" not in clean_card_text("## Pricing")
    assert "|" not in clean_card_text("| Model | Price |")
    assert clean_deprecated_item("Sarvam-M (deprecated) | old") == "Sarvam-M · old"


def test_error_snippets_skip_headings_and_clean_table_rows():
    content = (
        "### Unauthorized (401)\n\n"
        "### Unauthorized (401)\n\n"
        "| 401 | Unauthorized | Missing key |\n\n"
        "A missing key returns 401 Unauthorized.\n"
    )
    snippets = extract_error_code_snippets(content, 401)
    assert snippets
    assert all(not snippet.startswith("#") for snippet in snippets)
    assert all("|" not in snippet for snippet in snippets)
    assert len(snippets) == len(set(snippets))
    assert any("401 · Unauthorized · Missing key" in snippet for snippet in snippets)


def test_pricing_rejects_generic_headings_and_non_price_rows():
    content = (
        "# Pricing\n\n"
        "## Pricing\n\n"
        "| Boards API overview | 1 |\n"
        "| Related | See pricing page |\n"
        "| Sarvam-105B | Rs 10 per 1M tokens |\n\n"
        "Input Rs 10 per 1000 tokens.\n\n"
        "This EULA governs use of the licence agreement and limitation of liability.\n"
    )
    entries = extract_pricing_entries(content, title="Pricing")
    labels = [entry.label for entry in entries]
    assert "Pricing" not in labels
    assert "Boards API overview" not in labels
    assert "Related" not in labels
    assert any("Sarvam-105B" in label for label in labels)
    assert all("##" not in entry.label and "##" not in entry.value_text for entry in entries)
    assert all("|" not in entry.value_text for entry in entries)
    assert all("EULA" not in entry.value_text for entry in entries)


def test_deprecation_replacement_bulbul_v1_to_bulbul_v2():
    content = (
        "# Bulbul v1\n\n"
        "## Deprecation\n\n"
        "Bulbul v1 is deprecated and will be shut down on 2026-06-30. "
        "Migrate to bulbul:v2.\n"
    )
    guides = extract_deprecations(
        content,
        title="Bulbul v1",
        url="https://docs.sarvam.ai/models/bulbul-v1",
        category="model_doc",
    )
    assert len(guides) == 1
    assert guides[0].replacement == "bulbul:v2"


def test_deprecation_replacement_saarika_is_not_using():
    content = (
        "# Saarika\n\n"
        "## Deprecation\n\n"
        "Saarika is deprecated. Migrate to using saarika:v2.\n"
    )
    guides = extract_deprecations(
        content,
        title="Saarika",
        url="https://docs.sarvam.ai/models/saarika",
        category="model_doc",
    )
    assert len(guides) == 1
    assert guides[0].replacement == "saarika:v2"
    assert guides[0].replacement != "using"

    low_confidence = extract_deprecations(
        "# Saarika\n\n## Deprecation\n\nSaarika is deprecated. "
        "Use the new endpoint instead.\n",
        title="Saarika",
        url="https://docs.sarvam.ai/models/saarika",
        category="model_doc",
    )
    assert low_confidence
    assert low_confidence[0].replacement is None


def test_deprecation_sarvam_105b_body_is_not_about_sarvam_m():
    content = (
        "# Sarvam-105B\n\n"
        "## Deprecations\n\n"
        "Sarvam-M is deprecated and will be shut down on 2026-06-30. "
        "Migrate to Sarvam-105B.\n"
    )
    guides = extract_deprecations(
        content,
        title="Sarvam-105B",
        url="https://docs.sarvam.ai/models/sarvam-105b",
        category="model_doc",
    )
    assert guides == []


def test_examples_normalise_whitespace_and_comments_for_dedupe():
    assert normalise_code("print('hi')\n\n\n") == "print('hi')"
    assert normalise_code("  print('hi')\n") == "print('hi')"
    assert code_fingerprint("# comment\nprint('hi')\n") == code_fingerprint("print('hi')\n")


def test_extract_pricing_skips_related_overview_and_legal_rows():
    content = (
        "# Pricing\n\n"
        "| Related | See pricing page |\n"
        "| Boards API overview | 1 |\n"
        "| Sarvam-105B | Rs 10 per 1M tokens |\n"
        "This EULA governs use of the licence agreement and limitation of liability.\n"
    )
    entries = extract_pricing_entries(content)
    labels = [entry.label for entry in entries]
    assert "Related" not in labels
    assert "Boards API overview" not in labels
    assert any("Sarvam-105B" in label for label in labels)
    assert all("EULA" not in entry.value_text for entry in entries)


def test_extract_deprecations_finds_replacement_later_in_section():
    content = (
        "# Model\n\n"
        "## Deprecation\n\n"
        "Sarvam-M is deprecated and will be shut down on 2026-06-30.\n\n"
        "Existing integrations should migrate to Sarvam-105B for chat workloads.\n"
    )
    guides = extract_deprecations(
        content,
        title="Sarvam-M",
        url="https://docs.sarvam.ai/models/sarvam-m",
        category="model_doc",
    )
    assert guides
    assert guides[0].replacement is not None
    assert "Sarvam-105B" in guides[0].replacement


def test_parse_week_handles_current_valid_and_invalid():
    label, start, end = parse_week("2026-W52")
    assert label == "2026-W52"
    assert start == datetime(2026, 12, 21, tzinfo=timezone.utc)
    assert end == datetime(2026, 12, 28, tzinfo=timezone.utc)

    # Year rollover: 2027-W01 starts on 4 January 2027.
    label, start, _end = parse_week("2027-W01")
    assert label == "2027-W01"
    assert start == datetime(2027, 1, 4, tzinfo=timezone.utc)

    for bad in ("2026-52", "2026-W99", "nope"):
        try:
            parse_week(bad)
        except ValueError:
            continue
        raise AssertionError(f"expected ValueError for {bad}")


def test_pricing_excludes_architecture_header_curl_and_third_party_rows():
    content = (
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
    )
    entries = extract_pricing_entries(content, title="Pricing")
    labels = {entry.label for entry in entries}
    assert "Architecture" not in labels
    assert "Overview" not in labels
    assert "Example" not in labels
    assert "GPT-4o" not in labels
    assert all("curl" not in entry.value_text.lower() for entry in entries)
    assert entries
    assert all(has_pricing_value(entry.value_text) for entry in entries)
    assert any(entry.kind == "rate_limit" for entry in entries)
    input_limits = [entry for entry in entries if entry.item == "Input limits"]
    assert len(input_limits) == 2
    assert canonical_pricing_item("Max input length") == "Input limits"
    assert title_case_heading("sarvam-105b") == "Sarvam-105B"
    assert title_case_heading("Rate Limits") == "Rate Limits"
    assert title_case_heading("Sarvam API Pricing") == "Sarvam API Pricing"


def test_pricing_rejects_error_codes_setup_steps_and_bare_prose():
    content = (
        "# Chat Completions\n\n"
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
        "curl https://api.sarvam.ai/v2/chat/completions\n\n"
        "## Pricing\n\n"
        "Input: Rs 10 per 1M tokens.\n"
        "Output: Rs 20 per 1M tokens.\n\n"
        "## Rate limits\n\n"
        "Rate limit: 100 requests per minute per key.\n"
        "Max 5 concurrent requests.\n"
    )
    entries = extract_pricing_entries(content, title="Chat Completions API")
    assert {entry.kind for entry in entries} == {"price", "rate_limit"}
    values = " ".join(entry.value_text for entry in entries)
    for rejected in (
        "401",
        "429",
        "Step 1",
        "pip install",
        "11 languages",
        "5 MB",
        "per request",
        "credits",
        "Free tier",
    ):
        assert rejected not in values, rejected
    assert {entry.model for entry in entries} == {"Chat Completions API"}


def test_input_limits_are_a_separate_kind_and_group():
    content = (
        "# Sarvam-105B\n\n"
        "| Model | Item | Value |\n"
        "|---|---|---|\n"
        "| Sarvam-105B | Input | Rs 10 per 1M tokens |\n"
        "| Sarvam-105B | Input limits | 4096 tokens |\n"
        "| Sarvam-105B | Max input length | 8192 tokens |\n"
    )
    entries = extract_pricing_entries(content, title="Sarvam-105B")
    assert {entry.kind for entry in entries} == {"price", "limit"}
    limits = [entry for entry in entries if entry.kind == "limit"]
    assert len(limits) == 2
    assert all(entry.model == "Sarvam-105B" for entry in limits)
    assert all(entry.item == "Input limits" for entry in limits)


def test_pricing_group_uses_model_or_specific_heading_not_generic_section():
    content = (
        "# Sarvam-105B\n\n"
        "## Pricing\n\n"
        "Input: Rs 10 per 1M tokens.\n\n"
        "## Rate limits\n\n"
        "Rate limit: 100 requests per minute.\n"
    )
    entries = extract_pricing_entries(content, title="Sarvam-105B")
    assert {entry.model for entry in entries} == {"Sarvam-105B"}
    assert {entry.kind for entry in entries} == {"price", "rate_limit"}


def test_free_table_row_and_free_prose_are_not_numeric_prices():
    content = (
        "# Pricing\n\n"
        "| Model | Price |\n"
        "|---|---|\n"
        "| Sarvam-105B | Free |\n\n"
        "Free tier available for everyone.\n"
    )
    assert extract_pricing_entries(content, title="Sarvam API Pricing") == []


def test_replacement_parser_explicit_patterns_and_catalogue_validation():
    def replacement(sentence: str, model_ids: set[str] | None = None) -> str | None:
        content = (
            "# Sarvam-M\n\n## Deprecation\n\n"
            f"Sarvam-M is deprecated. {sentence}\n"
        )
        guides = extract_deprecations(
            content,
            title="Sarvam-M",
            url="https://docs.sarvam.ai/models/sarvam-m",
            category="model_doc",
            model_ids=model_ids,
        )
        assert guides
        return guides[0].replacement

    assert replacement("Migrate to sarvam-105b.", {"sarvam-105b"}) == "sarvam-105b"
    assert replacement("Use sarvam-105b for new integrations.", {"sarvam-105b"}) == "sarvam-105b"
    assert replacement("Replaced by sarvam-105b.", {"sarvam-105b"}) == "sarvam-105b"
    # Low confidence or unknown catalogue model -> null, never a random word.
    assert replacement("Use the new endpoint instead.") is None
    assert replacement("Recommended approach is sarvam-105b.") is None
    assert replacement("Migrate to sarvam-999b.", {"sarvam-105b"}) is None
    assert normalise_model_id("bulbul:v2") == normalise_model_id("bulbul-v2")


def test_deprecation_fixtures_sarvam_m_model_ids_bulbul_saarika():
    sarvam_m = extract_deprecations(
        "# Sarvam-M\n\n## Deprecation\n\n"
        "Sarvam-M is deprecated on 2026-01-15 and will be shut down on 2026-06-30. "
        "Migrate to Sarvam-105B.\n",
        title="Sarvam-M",
        url="https://docs.sarvam.ai/models/sarvam-m",
        category="model_doc",
        model_ids={"sarvam-105b"},
    )
    assert len(sarvam_m) == 1
    assert sarvam_m[0].deprecated_item == "sarvam-m"
    assert sarvam_m[0].deprecated_date == date(2026, 1, 15)
    assert sarvam_m[0].shutdown_date == date(2026, 6, 30)
    assert sarvam_m[0].replacement == "Sarvam-105B"

    model_ids = extract_deprecations(
        "# Model IDs\n\n## Deprecation\n\n"
        "saaras:v2 is deprecated on 2026-02-01 and will be shut down on 2026-08-01. "
        "Migrate to saaras:v4.\n",
        title="Model IDs",
        url="https://docs.sarvam.ai/models/model-ids",
        category="documentation",
        model_ids={"saaras-v4"},
    )
    assert len(model_ids) == 1
    assert model_ids[0].deprecated_item == "saaras:v2"
    assert model_ids[0].kind == "model"
    assert model_ids[0].replacement == "saaras:v4"

    bulbul = extract_deprecations(
        "# Bulbul v2\n\n## Deprecation\n\n"
        "Bulbul v2 is deprecated and will be shut down on 2026-09-30. "
        "Migrate to bulbul:v3.\n",
        title="Bulbul v2",
        url="https://docs.sarvam.ai/models/bulbul-v2",
        category="model_doc",
        model_ids={"bulbul-v3"},
    )
    assert bulbul[0].replacement == "bulbul:v3"

    saarika = extract_deprecations(
        "# Saarika\n\n## Deprecation\n\n"
        "Saarika is deprecated and will be shut down on 2026-10-31. "
        "Migrate to saaras:v4.\n",
        title="Saarika",
        url="https://docs.sarvam.ai/models/saarika",
        category="model_doc",
        model_ids={"saaras-v4"},
    )
    assert saarika[0].replacement == "saaras:v4"


def test_examples_detect_model_and_canonical_product():
    content = (
        "## Chat\n\n```python\n"
        "client = SarvamAI(api_subscription_key=\"KEY\")\n"
        "response = client.chat.completions(model=\"sarvam-105b\", messages=[])\n"
        "```\n"
    )
    examples = extract_examples(content)
    assert examples[0].model == "sarvam-105b"
    assert canonical_product(
        "https://docs.sarvam.ai/api/api-guides-tutorials/migration/guide",
        "Migration guide",
        "",
    ) == "Other APIs"
    assert canonical_product(
        "https://docs.sarvam.ai/api/token-factory/models/bulbul-v2",
        "Bulbul v2",
        "Text-to-speech model.",
    ) == "Text to Speech"
    assert canonical_product(
        "https://docs.sarvam.ai/api/api-guides-tutorials/chat/example",
        "Chat guide",
        "",
    ) == "Chat"


def test_capability_tags_for_catalogue():
    assert capability_tags_for(["text"], "sarvam-105b", "Sarvam-105B") == ["chat"]
    assert capability_tags_for(["text", "vision"], "sarvam-vision", "Sarvam Vision") == [
        "chat",
        "vision",
    ]
    assert capability_tags_for(["tts"], "bulbul-v2", "Bulbul v2") == ["tts"]
    assert capability_tags_for(["asr"], "saaras-v2", "Saaras v2") == ["stt"]
    assert capability_tags_for(["translation"], "sarvam-translate", "Sarvam Translate") == [
        "translate"
    ]
    assert capability_tags_for(["embeddings"], "embeddinggemma-2", "EmbeddingGemma") == [
        "embeddings"
    ]
    # A chat model that mentions translation in prose stays a chat model.
    assert capability_tags_for(["text", "translation"], "sarvam-105b", "Sarvam-105B") == [
        "chat"
    ]


def test_documented_model_ids_reads_the_model_id_row():
    bulbul = (
        "# Bulbul\n\n## At a glance\n\n"
        "| Model ID | `bulbul:v4-flash` (latest), `bulbul:v3` (API default) |\n"
        "| --- | --- |\n"
        "| What it does | Converts text into speech |\n"
    )
    assert documented_model_ids("bulbul", "Bulbul", bulbul) == ["bulbul:v4-flash", "bulbul:v3"]

    glm = "# GLM-5.3 Flash\n\n| Model ID | `glm5.3-flash` |\n| --- | --- |\n"
    assert documented_model_ids("glm-5-3-flash", "GLM-5.3 Flash", glm) == ["glm5.3-flash"]

    sarvam_105b = (
        "# Sarvam-105B\n\n| Model ID | `sarvam-105b`, `sarvam-105b-conversations` |\n| --- | --- |\n"
    )
    assert documented_model_ids("sarvam-105b", "Sarvam-105B", sarvam_105b) == [
        "sarvam-105b",
        "sarvam-105b-conversations",
    ]


def test_documented_model_ids_falls_back_to_code_examples_then_model_id():
    translate = "# Sarvam Translate\n\n```python\nmodel='sarvam-translate:v1'\n```\n"
    assert documented_model_ids("sarvam-translate", "Sarvam Translate", translate) == [
        "sarvam-translate:v1"
    ]

    mayura = "# Mayura\n\nUse mayura:v1 for translation.\n"
    assert documented_model_ids("mayura", "Mayura", mayura) == ["mayura:v1"]

    # No documented API id on the page: keep the catalogue id.
    assert documented_model_ids("sarvam-vision", "Sarvam Vision", "# Sarvam Vision\n\nVision model.") == [
        "sarvam-vision"
    ]


def test_documented_model_ids_ignores_other_model_families():
    content = (
        "# Sarvam-105B\n\n| Model ID | `sarvam-105b` |\n| --- | --- |\n\n"
        "Migrate from `bulbul:v2` and `glm5.3-flash` when ready.\n"
    )
    assert documented_model_ids("sarvam-105b", "Sarvam-105B", content) == ["sarvam-105b"]
