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

import difflib
import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ChangeEvent, Document, DocumentVersion, Source
from app.ingestion.canonicalise import canonicalise, content_hash, first_excerpt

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
    old_lines = old_content.splitlines()
    new_lines = new_content.splitlines()
    matcher = difflib.SequenceMatcher(a=old_lines, b=new_lines, autojunk=True)
    added: list[str] = []
    removed: list[str] = []
    for tag, _i1, _i2, j1, j2 in matcher.get_opcodes():
        if tag in ("insert", "replace"):
            added.extend(new_lines[j1:j2])
        if tag in ("delete", "replace"):
            removed.extend(old_lines[_i1:_i2])  # noqa: SLF001 - opcodes positions
    total = len(added) + len(removed)
    parts = [f"{total} line(s) changed: {len(added)} added, {len(removed)} removed."]
    return " ".join(parts), [l.strip() for l in added[:5] if l.strip()], [l.strip() for l in removed[:5] if l.strip()]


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
