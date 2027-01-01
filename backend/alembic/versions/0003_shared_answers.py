"""Shared Ask answers table.

Stores an anonymous snapshot of an Ask answer so it can be shared with a
random link (`/?a=<id>`). No user id and no IP address are stored.

Revision ID: 0003_shared_answers
Revises: 0002_search_text
Create Date: 2027-01-01
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0003_shared_answers"
down_revision: Union[str, None] = "0002_search_text"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "shared_answers",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("response_language", sa.String(length=16), nullable=False, server_default="en-IN"),
        sa.Column("detected_language", sa.String(length=16), nullable=True),
        sa.Column("citations", sa.JSON(), nullable=True),
        sa.Column("related_documents", sa.JSON(), nullable=True),
        sa.Column("retrieval_metadata", sa.JSON(), nullable=True),
        sa.Column("provider_used", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("shared_answers")
