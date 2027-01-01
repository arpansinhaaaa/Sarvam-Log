"""Unit tests: source ownership is decided by the longest URL path prefix."""

from __future__ import annotations

from app.db.models import Source
from app.ingestion.source_matching import source_for_url


def _source(url: str, title: str) -> Source:
    domain = url.split("/")[2]
    return Source(url=url, domain=domain, title=title, category="documentation")


SOURCES = [
    _source("https://www.sarvam.ai/", "Home"),
    _source("https://www.sarvam.ai/blogs", "Blog"),
    _source("https://www.sarvam.ai/api-pricing", "Pricing"),
    _source("https://www.sarvam.ai/terms-of-service", "Terms"),
    _source("https://www.sarvam.ai/privacy-policy", "Privacy"),
    _source("https://docs.sarvam.ai/", "Docs root"),
    _source("https://docs.sarvam.ai/api/", "API guides"),
    _source("https://docs.sarvam.ai/api-reference/", "API reference"),
    _source("https://docs.sarvam.ai/llms.txt", "llms.txt"),
    _source("https://docs.sarvam.ai/changelog/", "Changelog"),
    _source("https://github.com/sarvamai", "GitHub org"),
    _source("https://api.github.com/orgs/sarvamai/repos", "GitHub repos"),
]


def owner(url: str) -> str:
    source = source_for_url(SOURCES, url)
    assert source is not None
    return source.title


def test_blog_pages_belong_to_blog_source():
    assert owner("https://www.sarvam.ai/blogs/extract-api") == "Blog"
    assert owner("https://www.sarvam.ai/blogs") == "Blog"


def test_privacy_policy_owns_only_its_page():
    assert owner("https://www.sarvam.ai/privacy-policy") == "Privacy"
    assert owner("https://www.sarvam.ai/apis/translation/telugu-to-hindi") == "Home"


def test_api_reference_and_api_guides_are_distinct():
    assert owner("https://docs.sarvam.ai/api-reference/chat/completions") == "API reference"
    assert owner("https://docs.sarvam.ai/api/token-factory/models/sarvam-105b") == "API guides"
    assert owner("https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul") == "API guides"


def test_changelog_and_llms_txt_own_their_paths():
    assert owner("https://docs.sarvam.ai/changelog/2026/12/21") == "Changelog"
    assert owner("https://docs.sarvam.ai/llms.txt") == "llms.txt"
    assert owner("https://docs.sarvam.ai/voice-agents/overview") == "Docs root"


def test_github_repos_and_org_are_distinct():
    assert owner("https://github.com/sarvamai/sarvam-cookbook") == "GitHub org"
    assert owner("https://api.github.com/orgs/sarvamai/repos") == "GitHub repos"
