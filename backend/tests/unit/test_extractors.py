"""Unit tests: changelog titles and Markdown extraction."""

from __future__ import annotations

from app.ingestion.extractors.content import changelog_title, extract_markdown


def test_changelog_title_uses_date_and_first_h2():
    body = "## Manage workspace secrets with the REST API\n\nVoice Agents\n\nYou can now manage secrets."
    assert (
        changelog_title("https://docs.sarvam.ai/changelog/2026/12/21", body)
        == "Sarvam Changelog — 21 Dec 2026: Manage workspace secrets with the REST API"
    )


def test_changelog_title_without_h2_uses_date_only():
    assert (
        changelog_title("https://docs.sarvam.ai/changelog/2025/1/1", "Plain body.")
        == "Sarvam Changelog — 1 Jan 2025"
    )


def test_changelog_title_ignores_non_changelog_urls():
    assert changelog_title("https://docs.sarvam.ai/api/overview", "## Heading") is None


def test_extract_markdown_uses_changelog_title_when_no_h1():
    body = "## 39 new Bulbul v4 Flash voices\n\nModel APIs\n\n`bulbul:v4-flash` has new voices."
    extracted = extract_markdown("https://docs.sarvam.ai/changelog/2026/12/23", body)
    assert extracted.title == "Sarvam Changelog — 23 Dec 2026: 39 new Bulbul v4 Flash voices"


def test_extract_markdown_keeps_h1_title():
    extracted = extract_markdown("https://docs.sarvam.ai/api/overview", "# Overview\n\nBody.")
    assert extracted.title == "Overview"


def test_extract_markdown_ignores_future_publication_dates():
    future = extract_markdown(
        "https://docs.sarvam.ai/api/overview",
        "# Overview\n\nPublished 2099-01-01. Body.",
    )
    assert future.publication_date is None
    past = extract_markdown(
        "https://docs.sarvam.ai/api/overview",
        "# Overview\n\nPublished 2026-12-01. Body.",
    )
    assert past.publication_date is not None
    assert past.publication_date.year == 2026
