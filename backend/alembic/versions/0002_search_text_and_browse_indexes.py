"""Full-text search on a single denormalized column + browse indexes.

Why: the keyword search matched `to_tsvector('english', title || ' ' || content)`,
but the existing GIN index covers `to_tsvector('english', content)` only — an
expression PostgreSQL cannot use for the query, so every keyword search
re-stemmed the whole corpus (measured: ~30s per retrieval round on the
production corpus). A GIN index cannot span the join to documents.title, so the
searchable text moves into a denormalized `search_text` column with its own
matching GIN index. The browse indexes cover the What's New / Models / APIs /
Changes queries (current-version join, category filter, recency ordering).

Revision ID: 0002_search_text
Revises: 0001_initial
Create Date: 2026-12-23
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0002_search_text"
down_revision: Union[str, None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Denormalized search text; format must match app/ingestion/indexer.py.
    op.add_column(
        "document_chunks",
        sa.Column("search_text", sa.Text(), nullable=False, server_default=""),
    )
    # Portable backfill (correlated subquery works on PostgreSQL and SQLite).
    op.execute(
        "UPDATE document_chunks SET search_text = "
        "(SELECT coalesce(d.title, '') || ' ' || document_chunks.content "
        "FROM documents d WHERE d.id = document_chunks.document_id)"
    )

    # Browse query indexes.
    op.create_index("ix_documents_current_version", "documents", ["current_version_id"])
    op.create_index("ix_documents_category", "documents", ["category"])
    op.create_index("ix_versions_last_changed", "document_versions", ["last_changed_at"])

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        # The expression must match keyword_search in
        # app/db/repositories/chunks.py exactly, or the index is unusable.
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_chunks_search_fts "
            "ON document_chunks USING gin (to_tsvector('english', search_text))"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_chunks_search_fts")
    op.drop_index("ix_versions_last_changed", table_name="document_versions")
    op.drop_index("ix_documents_category", table_name="documents")
    op.drop_index("ix_documents_current_version", table_name="documents")
    op.drop_column("document_chunks", "search_text")
