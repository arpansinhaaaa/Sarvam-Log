"""Integration test: the one-time backfill is correct and idempotent."""

from __future__ import annotations

from sqlalchemy import select

from app.db.models import Document, DocumentChunk, DocumentVersion, Source
from app.ingestion.backfill import backfill
from app.ingestion.registry import seed_registry


async def test_backfill_reassigns_sources_and_cleans_titles_and_summaries(db_session):
    await seed_registry()
    sources = (await db_session.execute(select(Source))).scalars().all()
    privacy = next(s for s in sources if s.url == "https://www.sarvam.ai/privacy-policy")
    blog = next(s for s in sources if s.url == "https://www.sarvam.ai/blogs")
    changelog = next(s for s in sources if s.url == "https://docs.sarvam.ai/changelog/")

    blog_doc = Document(
        source_id=privacy.id,
        canonical_url="https://www.sarvam.ai/blogs/some-post",
        original_url="https://www.sarvam.ai/blogs/some-post",
        title="Some Post",
        category="blog",
        language="en-IN",
    )
    changelog_doc = Document(
        source_id=privacy.id,
        canonical_url="https://docs.sarvam.ai/changelog/2026/12/21",
        original_url="https://docs.sarvam.ai/changelog/2026/12/21",
        title="21",
        category="changelog",
        language="en-IN",
    )
    db_session.add_all([blog_doc, changelog_doc])
    await db_session.flush()

    blog_version = DocumentVersion(
        document_id=blog_doc.id,
        version_number=1,
        content="## What changed\n\n> Note: replaced with `sarvam-105b`.",
        content_hash="h-blog",
        summary="## What changed > Note: replaced with `sarvam-105b`.",
        summary_kind="excerpt",
    )
    changelog_version = DocumentVersion(
        document_id=changelog_doc.id,
        version_number=1,
        content=(
            "## Manage workspace secrets with the REST API\n\n"
            "Voice Agents\n\nYou can now manage secrets."
        ),
        content_hash="h-changelog",
        summary="## Manage workspace secrets",
        summary_kind="excerpt",
    )
    db_session.add_all([blog_version, changelog_version])
    await db_session.flush()
    blog_doc.current_version_id = blog_version.id
    changelog_doc.current_version_id = changelog_version.id
    chunk = DocumentChunk(
        document_id=changelog_doc.id,
        version_id=changelog_version.id,
        chunk_index=0,
        content="Manage workspace secrets with the REST API",
        search_text="21 Manage workspace secrets with the REST API",
        token_count=8,
    )
    db_session.add(chunk)
    await db_session.commit()

    stats = await backfill(dry_run=False, progress=lambda *args, **kwargs: None)
    assert stats.reassigned >= 2
    assert stats.titles_fixed >= 1
    assert stats.summaries_fixed >= 2

    await db_session.refresh(blog_doc)
    await db_session.refresh(changelog_doc)
    await db_session.refresh(blog_version)
    await db_session.refresh(changelog_version)
    await db_session.refresh(chunk)
    assert blog_doc.source_id == blog.id
    assert changelog_doc.source_id == changelog.id
    assert (
        changelog_doc.title
        == "Sarvam Changelog — 21 Dec 2026: Manage workspace secrets with the REST API"
    )
    assert "##" not in (blog_version.summary or "")
    assert "sarvam-105b" in (blog_version.summary or "")
    assert "##" not in (changelog_version.summary or "")
    assert chunk.search_text.startswith(
        "Sarvam Changelog — 21 Dec 2026: Manage workspace secrets with the REST API"
    )

    # Idempotent: a second run changes nothing.
    second = await backfill(dry_run=False, progress=lambda *args, **kwargs: None)
    assert second.reassigned == 0
    assert second.titles_fixed == 0
    assert second.summaries_fixed == 0


async def test_backfill_merges_duplicate_documents_without_nulling_versions(db_session):
    await seed_registry()
    sources = (await db_session.execute(select(Source))).scalars().all()
    privacy = next(s for s in sources if s.url == "https://www.sarvam.ai/privacy-policy")
    blog = next(s for s in sources if s.url == "https://www.sarvam.ai/blogs")

    # Same URL stored under the wrong source and the right source.
    wrong = Document(
        source_id=privacy.id,
        canonical_url="https://www.sarvam.ai/blogs/duplicate-post",
        original_url="https://www.sarvam.ai/blogs/duplicate-post",
        title="Duplicate Post",
        category="blog",
        language="en-IN",
    )
    right = Document(
        source_id=blog.id,
        canonical_url="https://www.sarvam.ai/blogs/duplicate-post",
        original_url="https://www.sarvam.ai/blogs/duplicate-post",
        title="Duplicate Post",
        category="blog",
        language="en-IN",
    )
    db_session.add_all([wrong, right])
    await db_session.flush()

    wrong_version = DocumentVersion(
        document_id=wrong.id,
        version_number=1,
        content="Wrong-source version.",
        content_hash="h-dup-wrong",
    )
    right_version = DocumentVersion(
        document_id=right.id,
        version_number=1,
        content="Right-source version.",
        content_hash="h-dup-right",
    )
    db_session.add_all([wrong_version, right_version])
    await db_session.flush()
    wrong.current_version_id = wrong_version.id
    right.current_version_id = right_version.id
    db_session.add(
        DocumentChunk(
            document_id=wrong.id,
            version_id=wrong_version.id,
            chunk_index=0,
            content="Wrong-source version.",
            search_text="Duplicate Post Wrong-source version.",
            token_count=4,
        )
    )
    await db_session.commit()

    stats = await backfill(dry_run=False, progress=lambda *args, **kwargs: None)
    assert stats.merged >= 1

    versions = (await db_session.execute(select(DocumentVersion))).scalars().all()
    assert all(version.document_id is not None for version in versions)
    remaining = (await db_session.execute(select(Document))).scalars().all()
    assert len([doc for doc in remaining if doc.canonical_url.endswith("/duplicate-post")]) == 1
    chunks = (await db_session.execute(select(DocumentChunk))).scalars().all()
    assert all(chunk.document_id is not None for chunk in chunks)
