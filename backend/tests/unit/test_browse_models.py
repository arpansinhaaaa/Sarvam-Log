"""Unit tests: model metadata derived from indexed documentation."""

from __future__ import annotations

from app.db.repositories.browse import (
    _context_window,
    _documented_languages,
    _modalities,
    _product_for_url,
)


def test_documented_languages_reads_the_language_section():
    content = (
        "# Bulbul\n\n## Languages\n\n"
        "| hi-IN | en-IN | bn-IN | gu-IN | kn-IN | mr-IN | pa-IN | ta-IN | te-IN | ml-IN | od-IN |\n"
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
        "\n## Voice controls\n\nPace and pitch.\n"
    )
    languages = _documented_languages(content)
    assert "hi-IN" in languages
    assert "od-IN" in languages
    assert len(languages) == 11


def test_documented_languages_returns_empty_when_not_documented():
    assert _documented_languages("# Sarvam-105B\n\nA chat model.") == []


def test_modalities_are_derived_from_content():
    assert _modalities("bulbul", "Bulbul", "Bulbul is a text-to-speech model.") == ["tts"]
    assert _modalities("saaras", "Saaras", "Speech-to-text model for Indian languages.") == ["asr"]
    assert _modalities("sarvam-translate", "Sarvam Translate", "High-quality translation.") == [
        "translation"
    ]
    assert _modalities("sarvam-vision", "Sarvam Vision", "Vision language model.") == [
        "text",
        "vision",
    ]
    assert _modalities("embeddinggemma-2", "EmbeddingGemma", "Embedding model.") == ["embeddings"]
    assert _modalities("sarvam-105b", "Sarvam-105B", "A chat model with reasoning.") == ["text"]


def test_context_window_extracts_token_counts():
    assert _context_window("A 262,144-token context window.") == 262144
    assert _context_window("Supports 1,048,576 tokens.") == 1048576
    assert _context_window("128K context window.") == 128000
    assert _context_window("No context documented.") is None


def test_context_window_ignores_pricing_lines():
    content = (
        "# Sarvam-105B\n\n"
        "Flagship model with a 128K context window.\n\n"
        "## Pricing\n\n"
        "Input Rs 10 per 1M tokens.\n"
    )
    assert _context_window(content) == 128000
    assert _context_window("Input Rs 10 per 1M tokens.") is None
    assert _context_window("Context window of 1M tokens.") == 1_000_000


def test_product_for_url_uses_the_path_segment():
    assert _product_for_url("https://docs.sarvam.ai/api-reference/chat/completions") == "chat"
    assert (
        _product_for_url("https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul")
        == "models"
    )
    assert _product_for_url("https://docs.sarvam.ai/api/token-factory/models/sarvam-105b") == "models"
    assert _product_for_url("https://docs.sarvam.ai/api-reference/authentication") == "authentication"
