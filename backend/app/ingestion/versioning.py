"""Change detection and versioning.

Guarantees (Rules §10):
- Versions are immutable: a changed document creates a new row, never an update.
- `(document_id, content_hash)` uniqueness prevents duplicate versions for
  unchanged content; re-ingesting identical content only refreshes timestamps.
- A change event records old/new versions with an honest diff-derived summary.
- The last known good version is never deleted after a failed fetch/index.
- New documents (first version) and modified documents (later versions) are
  distinguishable via version_number.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ChangeEvent, Document, DocumentVersion, Source
from app.ingestion.canonicalise import canonicalise, content_hash, first_excerpt
from app.ingestion.diffing import diff_lines, non_empty_lines

logger = logging.getLogger("sarvam_intelligence.versioning")


class VersioningResult:
    def __init__(
        self,
        document: Document,
        version: DocumentVersion,
        is_new_document: bool,
        is_changed: bool,
        change_event: ChangeEvent | None = None,
    ) -> None:
        self.document = document
        self.version = version
        self.is_new_document = is_new_document
        self.is_changed = is_changed
        self.change_event = change_event

    @property
    def needs_indexing(self) -> bool:
        return self.is_new_document or self.is_changed


def summarize_diff(old_content: str, new_content: str) -> tuple[str, list[str], list[str]]:
    """Honest diff summary: counts plus up to 5 added and 5 removed line samples."""
    added, removed = diff_lines(old_content, new_content)
    total = len(added) + len(removed)
    summary = f"{total} line(s) changed: {len(added)} added, {len(removed)} removed."
    return summary, non_empty_lines(added)[:5], non_empty_lines(removed)[:5]


async def upsert_document(
    db: AsyncSession,
    source: Source,
    *,
    canonical_url: str,
    original_url: str,
    title: str,
    category: str,
    language: str,
    content: str,
    publication_date: datetime | None,
) -> VersioningResult:
    """Idempotent document/version upsert with change detection.

    Steps (Architecture §7.5): canonicalise -> hash -> compare with the stored
    version -> skip if unchanged -> else create an immutable new version and a
    change event.
    """
    canonical = canonicalise(content)
    digest = content_hash(canonical)

    result = await db.execute(
        select(Document).where(
            Document.source_id == source.id, Document.canonical_url == canonical_url
        )
    )
    document = result.scalar_one_or_none()

    if document is None:
        document = Document(
            source_id=source.id,
            canonical_url=canonical_url,
            original_url=original_url,
            title=title or canonical_url,
            category=category,
            language=language,
        )
        db.add(document)
        await db.flush()
        is_new_document = True
    else:
        is_new_document = False
        document.title = title or document.title
        document.category = category or document.category

    # Skip when the current version already has this exact content hash.
    if document.current_version_id and not is_new_document:
        current = await db.get(DocumentVersion, document.current_version_id)
        if current is not None and current.content_hash == digest:
            return VersioningResult(document, current, is_new_document, is_changed=False)

    # Content may match an older version (a page reverted to an earlier state).
    # Reuse that immutable row instead of inserting a duplicate hash, which
    # would violate uq_version_content_hash.
    existing = (
        await db.execute(
            select(DocumentVersion).where(
                DocumentVersion.document_id == document.id,
                DocumentVersion.content_hash == digest,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        previous = (
            await db.get(DocumentVersion, document.current_version_id)
            if document.current_version_id
            else None
        )
        document.current_version_id = existing.id
        document.updated_at = datetime.now(timezone.utc)
        change_event = None
        if previous is not None and not is_new_document:
            diff_summary, _added, _removed = summarize_diff(previous.content, existing.content)
            change_event = ChangeEvent(
                document_id=document.id,
                old_version_id=previous.id,
                new_version_id=existing.id,
                change_summary=diff_summary,
                summary_kind="diff",
                detected_at=datetime.now(timezone.utc),
            )
            db.add(change_event)
            await db.flush()
        return VersioningResult(
            document, existing, is_new_document, is_changed=True, change_event=change_event
        )

    # New immutable version.
    previous = None
    if document.current_version_id:
        previous = await db.get(DocumentVersion, document.current_version_id)
    version_number = (previous.version_number + 1) if previous else 1

    summary = first_excerpt(canonical)
    version = DocumentVersion(
        document_id=document.id,
        version_number=version_number,
        content=canonical,
        content_hash=digest,
        publication_date=publication_date,
        first_seen_at=datetime.now(timezone.utc),
        last_changed_at=datetime.now(timezone.utc),
        previous_version_id=previous.id if previous else None,
        summary=summary or None,
        summary_kind="excerpt",
    )
    db.add(version)
    await db.flush()

    document.current_version_id = version.id
    document.updated_at = datetime.now(timezone.utc)

    change_event = None
    if previous is not None and not is_new_document:
        diff_summary, _added, _removed = summarize_diff(previous.content, canonical)
        change_event = ChangeEvent(
            document_id=document.id,
            old_version_id=previous.id,
            new_version_id=version.id,
            change_summary=diff_summary,
            summary_kind="diff",
            detected_at=datetime.now(timezone.utc),
        )
        db.add(change_event)
        await db.flush()

    return VersioningResult(
        document, version, is_new_document, is_changed=True, change_event=change_event
    )
