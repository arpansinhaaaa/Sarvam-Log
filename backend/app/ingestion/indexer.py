"""Embedding + keyword indexing for document versions.

Idempotency (Rules §10): indexing a version replaces that version's chunks
atomically and marks `indexed_at` only on success. Unchanged content is never
re-embedded (versioning skips identical hashes upstream). A failed indexing run
leaves the previous good chunks intact: chunks are only deleted after the new
embedding batch succeeds.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import DocumentChunk, DocumentVersion
from app.ingestion.chunking import chunk_content
from app.services.embeddings import EmbeddingService
from app.services.sarvam_client import SarvamClient, SarvamError

logger = logging.getLogger("sarvam_intelligence.indexer")


class Indexer:
    def __init__(self, db: AsyncSession, sarvam_client: SarvamClient | None = None) -> None:
        self.db = db
        self.embeddings = EmbeddingService(client=sarvam_client)

    async def index_version(
        self,
        document_id: str,
        version: DocumentVersion,
        title: str,
    ) -> int:
        """Chunk, embed and store the version's content. Returns chunk count."""
        chunks = chunk_content(version.content, title=title)
        if not chunks:
            logger.warning("No chunks produced for version %s; marking indexed with 0 chunks", version.id)
            version.indexed_at = datetime.now(timezone.utc)
            return 0

        contents = [c.content for c in chunks]
        try:
            vectors = await self.embeddings.embed_documents(title, contents)
        except SarvamError as exc:
            logger.warning("Embedding failed for version %s (%s); version left unindexed", version.id, exc.code)
            raise

        # Embeddings succeeded: replace this version's chunks atomically.
        await self.db.execute(delete(DocumentChunk).where(DocumentChunk.version_id == version.id))
        for chunk, vector in zip(chunks, vectors):
            self.db.add(
                DocumentChunk(
                    document_id=document_id,
                    version_id=version.id,
                    chunk_index=chunk.chunk_index,
                    heading_path=chunk.heading_path,
                    content=chunk.content,
                    # Must match the migration backfill format exactly so the
                    # GIN index expression sees one consistent text.
                    search_text=f"{title or ''} {chunk.content}",
                    embedding=vector,
                    token_count=max(1, len(chunk.content) // 4),
                    metadata_json={"version_number": version.version_number, "title": title},
                )
            )
        version.indexed_at = datetime.now(timezone.utc)
        await self.db.flush()
        return len(chunks)

    async def already_indexed(self, version_id: str) -> bool:
        result = await self.db.execute(
            select(DocumentVersion.indexed_at).where(DocumentVersion.id == version_id)
        )
        indexed_at = result.scalar_one_or_none()
        return indexed_at is not None
