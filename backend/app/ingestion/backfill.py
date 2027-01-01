"""One-time backfill for source ownership, changelog titles and excerpts.

Run after deploying the longest-prefix source matcher:

    python -m app.ingestion.backfill --dry-run
    python -m app.ingestion.backfill

The script is idempotent: a second run reports zero changes. It:

1. Reassigns every document to the source whose URL path prefix owns it
   (merging duplicates when the target source already has the same URL).
2. Replaces numeric changelog titles ("21") with dated, readable titles.
3. Recomputes stored excerpt summaries as clean plain text (no raw Markdown).
4. Recomputes stored diff summaries so counts match the actual line diff.

It loads rows in batches and prints progress so a remote Neon run is visible
instead of appearing to hang.
"""

from __future__ import annotations

import argparse
import asyncio
from dataclasses import dataclass, field

from sqlalchemy import delete, literal, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ChangeEvent, Document, DocumentChunk, DocumentVersion, Source
from app.db.session import get_session_factory
from app.ingestion.canonicalise import first_excerpt
from app.ingestion.extractors.content import changelog_title
from app.ingestion.source_matching import source_for_url
from app.ingestion.versioning import summarize_diff


@dataclass
class BackfillStats:
    documents_scanned: int = 0
    reassigned: int = 0
    merged: int = 0
    titles_fixed: int = 0
    summaries_fixed: int = 0
    change_summaries_fixed: int = 0
    errors: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {
            "documents_scanned": self.documents_scanned,
            "reassigned": self.reassigned,
            "merged": self.merged,
            "titles_fixed": self.titles_fixed,
            "summaries_fixed": self.summaries_fixed,
            "change_summaries_fixed": self.change_summaries_fixed,
            "errors": self.errors,
        }


async def _merge_document(
    db: AsyncSession, keeper: Document, duplicate: Document, stats: BackfillStats
) -> None:
    """Move a duplicate document's history onto the keeper, then delete it."""
    keeper_versions = {
        version.content_hash: version
        for version in (
            await db.execute(
                select(DocumentVersion).where(DocumentVersion.document_id == keeper.id)
            )
        ).scalars().all()
    }
    duplicate_versions = (
        await db.execute(
            select(DocumentVersion).where(DocumentVersion.document_id == duplicate.id)
        )
    ).scalars().all()

    version_map: dict[str, str] = {}
    for version in duplicate_versions:
        existing = keeper_versions.get(version.content_hash)
        if existing is not None:
            version_map[version.id] = existing.id
            await db.execute(delete(DocumentChunk).where(DocumentChunk.version_id == version.id))
            await db.delete(version)
        else:
            version.document_id = keeper.id
            await db.execute(
                update(DocumentChunk)
                .where(DocumentChunk.version_id == version.id)
                .values(document_id=keeper.id)
            )
            version_map[version.id] = version.id
            keeper_versions[version.content_hash] = version

    events = (
        await db.execute(select(ChangeEvent).where(ChangeEvent.document_id == duplicate.id))
    ).scalars().all()
    for event in events:
        event.document_id = keeper.id
        if event.old_version_id:
            event.old_version_id = version_map.get(event.old_version_id)
        event.new_version_id = version_map.get(event.new_version_id, event.new_version_id)

    if duplicate.current_version_id:
        mapped_current = version_map.get(duplicate.current_version_id)
        if mapped_current and keeper.current_version_id is None:
            keeper.current_version_id = mapped_current
    if not keeper.title:
        keeper.title = duplicate.title
    if not keeper.category:
        keeper.category = duplicate.category

    # Flush the moved versions/events first, then delete the duplicate row with
    # a bulk statement. ORM `db.delete(duplicate)` would try to null out the
    # `document_id` of every version in the relationship, including the ones
    # just moved to the keeper, and violate the NOT NULL constraint.
    await db.flush()
    await db.execute(delete(Document).where(Document.id == duplicate.id))
    db.expunge(duplicate)
    stats.merged += 1


async def _versions_by_id(
    db: AsyncSession, version_ids: list[str]
) -> dict[str, DocumentVersion]:
    versions: dict[str, DocumentVersion] = {}
    for start in range(0, len(version_ids), 500):
        batch = version_ids[start : start + 500]
        rows = (
            await db.execute(select(DocumentVersion).where(DocumentVersion.id.in_(batch)))
        ).scalars().all()
        versions.update({version.id: version for version in rows})
    return versions


async def backfill(dry_run: bool = False, progress=print) -> BackfillStats:
    stats = BackfillStats()
    factory = get_session_factory()
    async with factory() as db:
        progress("Connecting to database...", flush=True)
        await db.execute(text("SELECT 1"))
        progress("Loading sources and documents...", flush=True)
        sources = list((await db.execute(select(Source))).scalars().all())
        documents = list((await db.execute(select(Document))).scalars().all())
        stats.documents_scanned = len(documents)
        progress(f"Loaded {len(sources)} sources, {len(documents)} documents", flush=True)

        # 1. Source ownership by longest URL path prefix.
        existing_by_key = {
            (document.source_id, document.canonical_url): document for document in documents
        }
        duplicates: list[tuple[Document, Document]] = []
        for index, document in enumerate(documents, start=1):
            target = source_for_url(sources, document.canonical_url)
            if target is None or target.id == document.source_id:
                continue
            key = (target.id, document.canonical_url)
            existing = existing_by_key.get(key)
            if existing is None:
                existing_by_key.pop((document.source_id, document.canonical_url), None)
                document.source_id = target.id
                existing_by_key[key] = document
                stats.reassigned += 1
            else:
                duplicates.append((existing, document))
            if index % 200 == 0:
                progress(
                    f"Source ownership: {index}/{len(documents)} scanned, "
                    f"{stats.reassigned} reassigned, {len(duplicates)} duplicates",
                    flush=True,
                )
        await db.flush()
        for keeper, duplicate in duplicates:
            await _merge_document(db, keeper, duplicate, stats)
        if duplicates:
            await db.flush()
        progress(
            f"Source ownership done: {stats.reassigned} reassigned, {stats.merged} merged",
            flush=True,
        )

        # 2. Changelog titles (re-query because merges may have deleted rows).
        progress("Fixing changelog titles...", flush=True)
        documents = list((await db.execute(select(Document))).scalars().all())
        current_version_ids = [
            document.current_version_id
            for document in documents
            if document.current_version_id
        ]
        versions_by_id = await _versions_by_id(db, current_version_ids)
        for document in documents:
            if not document.current_version_id:
                continue
            version = versions_by_id.get(document.current_version_id)
            if version is None:
                continue
            title = changelog_title(document.canonical_url, version.content)
            if title and title != document.title:
                document.title = title
                stats.titles_fixed += 1
                # Keep the denormalized full-text column in step with the title.
                await db.execute(
                    update(DocumentChunk)
                    .where(DocumentChunk.version_id == version.id)
                    .values(search_text=literal(title) + " " + DocumentChunk.content)
                )
        progress(f"Changelog titles done: {stats.titles_fixed} fixed", flush=True)

        # 3. Excerpt summaries as clean plain text.
        progress("Cleaning excerpt summaries...", flush=True)
        versions = (
            await db.execute(
                select(DocumentVersion).where(DocumentVersion.summary_kind == "excerpt")
            )
        ).scalars().all()
        for version in versions:
            summary = first_excerpt(version.content) or None
            if summary != version.summary:
                version.summary = summary
                stats.summaries_fixed += 1
        progress(f"Excerpt summaries done: {stats.summaries_fixed} fixed", flush=True)

        # 4. Diff summaries consistent with the stored versions.
        progress("Recomputing diff summaries...", flush=True)
        events = (
            await db.execute(select(ChangeEvent).where(ChangeEvent.summary_kind == "diff"))
        ).scalars().all()
        version_ids: set[str] = set()
        for event in events:
            version_ids.add(event.new_version_id)
            if event.old_version_id:
                version_ids.add(event.old_version_id)
        versions_by_id = await _versions_by_id(db, list(version_ids))
        for event in events:
            new_version = versions_by_id.get(event.new_version_id)
            old_version = (
                versions_by_id.get(event.old_version_id) if event.old_version_id else None
            )
            if new_version is None:
                continue
            summary, _added, _removed = summarize_diff(
                old_version.content if old_version else "", new_version.content
            )
            if summary != event.change_summary:
                event.change_summary = summary
                stats.change_summaries_fixed += 1
        progress(
            f"Diff summaries done: {stats.change_summaries_fixed} fixed", flush=True
        )

        if dry_run:
            await db.rollback()
            progress("Dry run complete; rolled back.", flush=True)
        else:
            await db.commit()
            progress("Backfill committed.", flush=True)
    return stats


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Report what would change without committing anything.",
    )
    args = parser.parse_args()
    stats = asyncio.run(backfill(dry_run=args.dry_run))
    print(stats.as_dict(), flush=True)


if __name__ == "__main__":
    main()
