"""Database models.

Entities per PRD §10 / Architecture §6:
sources, documents, document_versions, document_chunks, ingestion_jobs,
feedback, change_events.

Notes:
- `document_versions` are immutable snapshots; a changed document gets a new row,
  never an overwrite.
- `document_chunks` reference the exact version they were chunked from, which is
  what makes citations verifiable.
- The embedding column uses pgvector's Vector(768) on PostgreSQL and a JSON list on
  SQLite (the documented local-dev/test fallback). Vector dimensions are validated
  in application code before insert on both dialects.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDMixin, utcnow


def _embedding_column():
    """Vector(768) on PostgreSQL, JSON list on SQLite (local dev/tests)."""
    from sqlalchemy import JSON as SAJSON

    try:
        from pgvector.sqlalchemy import Vector

        return SAJSON().with_variant(Vector(768), "postgresql")
    except Exception:  # pragma: no cover - pgvector always installed in prod
        return SAJSON()


class Source(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "sources"

    url: Mapped[str] = mapped_column(String(2048), nullable=False, unique=True)
    domain: Mapped[str] = mapped_column(String(255), nullable=False)
    title: Mapped[str] = mapped_column(String(512), nullable=False, default="")
    category: Mapped[str] = mapped_column(String(64), nullable=False, default="other")
    source_type: Mapped[str] = mapped_column(String(64), nullable=False, default="website")
    reliability: Mapped[str] = mapped_column(String(32), nullable=False, default="official")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Discovery / fetch cadence in hours (PRD §8.3 defaults; configurable per source).
    check_interval_hours: Mapped[int] = mapped_column(Integer, default=6, nullable=False)
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    last_successful_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    last_failure_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    last_failure_reason: Mapped[str | None] = mapped_column(String(1024), default=None)

    documents: Mapped[list["Document"]] = relationship(back_populates="source")


class Document(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "documents"
    __table_args__ = (UniqueConstraint("source_id", "canonical_url", name="uq_document_source_url"),)

    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    canonical_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    original_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    title: Mapped[str] = mapped_column(String(512), nullable=False, default="")
    category: Mapped[str] = mapped_column(String(64), nullable=False, default="other")
    language: Mapped[str] = mapped_column(String(16), nullable=False, default="en-IN")
    current_version_id: Mapped[str | None] = mapped_column(String(36), default=None)
    is_indexed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    source: Mapped["Source"] = relationship(back_populates="documents")
    versions: Mapped[list["DocumentVersion"]] = relationship(
        back_populates="document", order_by="DocumentVersion.version_number"
    )


class DocumentVersion(UUIDMixin, Base):
    __tablename__ = "document_versions"

    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id"), nullable=False)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    publication_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    indexed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    previous_version_id: Mapped[str | None] = mapped_column(String(36), default=None)
    # Short change/excerpt summary, clearly labelled by `summary_kind` (never presented
    # as an AI summary when it is an extractive excerpt).
    summary: Mapped[str | None] = mapped_column(Text, default=None)
    summary_kind: Mapped[str | None] = mapped_column(String(16), default=None)  # excerpt | generated

    document: Mapped["Document"] = relationship(back_populates="versions")

    __table_args__ = (
        UniqueConstraint("document_id", "content_hash", name="uq_version_content_hash"),
        Index("ix_versions_document", "document_id"),
    )


class DocumentChunk(UUIDMixin, Base):
    __tablename__ = "document_chunks"
    __table_args__ = (
        UniqueConstraint("version_id", "chunk_index", name="uq_chunk_version_index"),
        Index("ix_chunks_document", "document_id"),
    )

    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id"), nullable=False)
    version_id: Mapped[str] = mapped_column(ForeignKey("document_versions.id"), nullable=False)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    heading_path: Mapped[str | None] = mapped_column(String(1024), default=None)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # Denormalized "title + content" so full-text search matches a single
    # table's GIN index expression (an index cannot span the join to
    # documents.title). Populated at indexing time and backfilled by migration.
    search_text: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    embedding = mapped_column(_embedding_column(), nullable=True)
    token_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    metadata_json: Mapped[dict | None] = mapped_column(JSON, default=dict)


class IngestionJob(UUIDMixin, Base):
    __tablename__ = "ingestion_jobs"

    source_id: Mapped[str | None] = mapped_column(String(36), default=None)  # None = global run
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="running")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    error_message: Mapped[str | None] = mapped_column(Text, default=None)
    pages_processed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    pages_changed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    trigger: Mapped[str] = mapped_column(String(32), default="manual", nullable=False)  # manual | scheduled
    metadata_json: Mapped[dict | None] = mapped_column(JSON, default=dict)


class Feedback(UUIDMixin, Base):
    __tablename__ = "feedback"

    question: Mapped[str] = mapped_column(Text, nullable=False)
    answer_reference: Mapped[str | None] = mapped_column(String(512), default=None)
    feedback_type: Mapped[str] = mapped_column(String(32), nullable=False)
    message: Mapped[str | None] = mapped_column(Text, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ChangeEvent(UUIDMixin, Base):
    __tablename__ = "change_events"
    __table_args__ = (Index("ix_change_events_detected", "detected_at"),)

    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id"), nullable=False)
    old_version_id: Mapped[str | None] = mapped_column(String(36), default=None)
    new_version_id: Mapped[str] = mapped_column(String(36), nullable=False)
    change_summary: Mapped[str | None] = mapped_column(Text, default=None)
    summary_kind: Mapped[str | None] = mapped_column(String(16), default=None)  # diff | generated
    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class SharedAnswer(UUIDMixin, Base):
    """An anonymously stored Ask answer with a random share id.

    No user id and no IP address are stored; the row only holds the question,
    answer, citations and retrieval metadata the user chose to share.
    """

    __tablename__ = "shared_answers"

    question: Mapped[str] = mapped_column(Text, nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    response_language: Mapped[str] = mapped_column(String(16), nullable=False, default="en-IN")
    detected_language: Mapped[str | None] = mapped_column(String(16), default=None)
    citations: Mapped[list | None] = mapped_column(JSON, default=list)
    related_documents: Mapped[list | None] = mapped_column(JSON, default=list)
    retrieval_metadata: Mapped[dict | None] = mapped_column(JSON, default=dict)
    provider_used: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
