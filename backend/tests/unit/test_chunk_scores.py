"""Unit tests: the PostgreSQL retrieval path must compute and attach scores.

Regression guard: vector_search and keyword_search used to return chunks with
vector_score=None / keyword_score=None on PostgreSQL (scores were only computed
on the SQLite test fallback), so evidence_is_sufficient always returned False
in production and every chat answer abstained with zero citations. The SQLite
suite could not catch this; these tests exercise the PostgreSQL branch with a
dialect-double session so the production SQL must select the score columns and
attach them to the returned chunks.
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.db.repositories import chunks as chunk_repo
from app.services.ranking import evidence_is_sufficient, fuse_and_rank


def _row(chunk_id: str, **extra) -> SimpleNamespace:
    return SimpleNamespace(
        chunk_id=chunk_id,
        document_id=f"doc-{chunk_id}",
        version_id=f"ver-{chunk_id}",
        chunk_index=0,
        heading_path=None,
        content=f"content {chunk_id}",
        document_title=f"Doc {chunk_id}",
        canonical_url=f"https://docs.sarvam.ai/{chunk_id}",
        document_category="documentation",
        source_title="Docs",
        source_category="documentation",
        reliability="official",
        version_number=1,
        indexed_at=None,
        publication_date=None,
        **extra,
    )


class _FakePostgresDB:
    """AsyncSession double whose bind reports the PostgreSQL dialect."""

    def __init__(self, rows: list) -> None:
        self._rows = rows
        self.executed: list[str] = []

    @property
    def bind(self) -> SimpleNamespace:
        return SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))

    async def execute(self, sql, params=None):
        self.executed.append(str(sql))
        rows = self._rows
        return SimpleNamespace(mappings=lambda: SimpleNamespace(all=lambda: rows))


async def test_postgres_vector_search_computes_similarity_in_sql():
    db = _FakePostgresDB([_row("a", vector_score=0.42)])
    hits = await chunk_repo.vector_search(db, [0.1] * 8, top_k=5)

    # The SQL must select a vector_score column (cosine similarity via pgvector
    # distance); on a real PostgreSQL row the column would not exist otherwise.
    assert "AS vector_score" in db.executed[0]
    assert "<=>" in db.executed[0]
    # ... and the returned chunk must carry that score, not None.
    assert hits[0].vector_score == pytest.approx(0.42)


async def test_postgres_keyword_search_computes_ts_rank_in_sql():
    db = _FakePostgresDB([_row("b", keyword_score=0.06)])
    hits = await chunk_repo.keyword_search(db, "sarvam pricing", top_k=5)

    assert "AS keyword_score" in db.executed[0]
    assert "ts_rank" in db.executed[0]
    assert hits[0].keyword_score == pytest.approx(0.06)


async def test_postgres_hits_satisfy_evidence_threshold():
    """The invariant that was broken end to end: a relevant PostgreSQL hit
    must make evidence_is_sufficient True so chat can answer with citations."""
    db = _FakePostgresDB([_row("a", vector_score=0.42), _row("b", vector_score=0.31)])
    hits = await chunk_repo.vector_search(db, [0.1] * 8, top_k=5)

    candidates = fuse_and_rank([hits])
    assert evidence_is_sufficient(candidates, min_cosine=0.30)
