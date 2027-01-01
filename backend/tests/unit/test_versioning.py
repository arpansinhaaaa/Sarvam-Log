"""Unit tests: versioning — immutability, idempotency, change events."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from app.db.models import ChangeEvent, Document, DocumentVersion, Source
from app.ingestion.versioning import upsert_document


@pytest.fixture
async def source(db_session) -> Source:
    src = Source(
        url="https://docs.sarvam.ai/",
        domain="docs.sarvam.ai",
        title="Sarvam Docs",
        category="documentation",
        source_type="index",
        reliability="official",
    )
    db_session.add(src)
    await db_session.flush()
    return src


async def _ingest(db_session, source, content: str, url="https://docs.sarvam.ai/api/pricing"):
    return await upsert_document(
        db_session,
        source,
        canonical_url=url,
        original_url=url,
        title="Pricing",
        category="pricing",
        language="en-IN",
        content=content,
        publication_date=datetime(2026, 12, 1, tzinfo=timezone.utc),
    )


async def test_first_ingest_creates_document_and_version_1(db_session, source):
    result = await _ingest(db_session, source, "# Pricing\n\nRs 10 per 1M tokens.")
    assert result.is_new_document and result.is_changed
    assert result.version.version_number == 1
    assert result.change_event is None  # no change event for brand-new documents
    assert result.document.current_version_id == result.version.id


async def test_reingest_identical_content_is_skipped(db_session, source):
    first = await _ingest(db_session, source, "# Pricing\n\nSame content.")
    second = await _ingest(db_session, source, "# Pricing\n\nSame content.")
    assert second.is_changed is False
    assert second.version.id == first.version.id
    versions = (await db_session.execute(select(DocumentVersion))).scalars().all()
    assert len(versions) == 1  # no duplicate version row


async def test_whitespace_only_change_is_not_a_new_version(db_session, source):
    await _ingest(db_session, source, "# Pricing\n\nContent here.\n\n\n\nExtra blanks.")
    result = await _ingest(db_session, source, "#  Pricing\n\nContent here.\n\nExtra blanks.")
    assert result.is_changed is False


async def test_content_change_creates_version_2_and_change_event(db_session, source):
    await _ingest(db_session, source, "# Pricing\n\nInput: Rs 10. Output: Rs 25.")
    result = await _ingest(db_session, source, "# Pricing\n\nInput: Rs 12. Output: Rs 30.")
    assert result.is_changed and result.version.version_number == 2
    assert result.change_event is not None
    assert result.change_event.old_version_id != result.change_event.new_version_id
    assert "changed" in (result.change_event.change_summary or "")
    events = (await db_session.execute(select(ChangeEvent))).scalars().all()
    assert len(events) == 1


async def test_old_version_is_never_overwritten(db_session, source):
    first = await _ingest(db_session, source, "# V1 content")
    second = await _ingest(db_session, source, "# V2 content that differs")
    old = await db_session.get(DocumentVersion, first.version.id)
    assert old.content == "# V1 content"  # immutable history
    assert old.version_number == 1
    assert second.version.previous_version_id == first.version.id


async def test_revert_to_earlier_content_reuses_existing_version(db_session, source):
    first = await _ingest(db_session, source, "# Pricing\n\nVersion one.")
    second = await _ingest(db_session, source, "# Pricing\n\nVersion two.")
    assert second.version.version_number == 2

    reverted = await _ingest(db_session, source, "# Pricing\n\nVersion one.")
    assert reverted.is_changed
    assert reverted.version.id == first.version.id
    assert reverted.document.current_version_id == first.version.id
    assert reverted.change_event is not None
    assert reverted.change_event.old_version_id == second.version.id
    assert reverted.change_event.new_version_id == first.version.id

    versions = (await db_session.execute(select(DocumentVersion))).scalars().all()
    assert len(versions) == 2  # no duplicate (document_id, content_hash) row
    events = (await db_session.execute(select(ChangeEvent))).scalars().all()
    assert len(events) == 2


async def test_new_document_with_changed_later_is_distinguishable(db_session, source):
    first = await _ingest(db_session, source, "# Unique page", url="https://docs.sarvam.ai/unique")
    second = await _ingest(db_session, source, "# Unique page updated", url="https://docs.sarvam.ai/unique")
    assert first.is_new_document and not second.is_new_document
    assert second.is_changed
    docs = (await db_session.execute(select(Document))).scalars().all()
    assert len(docs) == 1  # same document, second version


async def test_same_url_two_sources_isolated(db_session, source):
    other = Source(
        url="https://www.sarvam.ai/",
        domain="www.sarvam.ai",
        title="Main site",
        category="website",
        source_type="website",
        reliability="official",
    )
    db_session.add(other)
    await db_session.flush()
    await _ingest(db_session, source, "same text", url="https://docs.sarvam.ai/shared")
    result = await _ingest(db_session, other, "same text", url="https://docs.sarvam.ai/shared")
    # Different source -> separate canonical document identity.
    assert result.is_new_document
    docs = (await db_session.execute(select(Document))).scalars().all()
    assert len(docs) == 2
