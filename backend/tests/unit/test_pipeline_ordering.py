"""Unit tests for ingestion re-check ordering."""

from __future__ import annotations

from datetime import datetime, timezone

from app.db.models import Source
from app.ingestion.pipeline import _interleave_known_pages


def _source(source_id: str, url: str, last_success: datetime) -> Source:
    return Source(
        id=source_id,
        url=url,
        domain="docs.sarvam.ai",
        title=source_id,
        category="documentation",
        source_type="index",
        reliability="official",
        is_active=True,
        last_successful_sync_at=last_success,
    )


def test_interleave_known_pages_gives_every_source_a_turn_first():
    base = datetime(2026, 12, 22, 16, 49, 55, tzinfo=timezone.utc)
    docs = _source("docs", "https://docs.sarvam.ai/", base.replace(microsecond=8))
    api_ref = _source("api-ref", "https://docs.sarvam.ai/api-reference/", base.replace(microsecond=33))
    changelog = _source("changelog", "https://docs.sarvam.ai/changelog/", base.replace(microsecond=56))
    sources = [docs, api_ref, changelog]
    known = [
        "https://docs.sarvam.ai/guide-1",
        "https://docs.sarvam.ai/guide-2",
        "https://docs.sarvam.ai/guide-3",
        "https://docs.sarvam.ai/api-reference/endpoint-1",
        "https://docs.sarvam.ai/api-reference/endpoint-2",
        "https://docs.sarvam.ai/changelog/2026/12/21",
    ]

    ordered = _interleave_known_pages(sources, known)

    # One page from each source appears in the first three slots, stalest first.
    assert ordered[0].startswith("https://docs.sarvam.ai/guide-")
    assert ordered[1].startswith("https://docs.sarvam.ai/api-reference/")
    assert ordered[2].startswith("https://docs.sarvam.ai/changelog/")
    assert sorted(ordered) == sorted(known)
