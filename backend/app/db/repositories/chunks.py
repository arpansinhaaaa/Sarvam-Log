"""Retrieval queries over document chunks.

Two search paths, per Architecture §8.3:

1. Vector search — pgvector cosine distance on PostgreSQL. On SQLite (local
   dev/tests) the same candidates are computed in Python; this is the documented
   test fallback, not the production path.
2. Keyword search — PostgreSQL full-text search (websearch_to_tsquery + ts_rank).
   On SQLite, a simple case-insensitive term-matching fallback.

Both paths must return chunks carrying their relevance score
(vector_score / keyword_score): ranking's evidence-sufficiency gate refuses to
answer when no candidate has any score. On PostgreSQL the scores are computed
in SQL; on SQLite they are computed in Python after the fetch.

Only chunks belonging to each document's current version participate: current-state
questions must not be answered from stale versions. Historical versions stay in the
database for the Change Tracker.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Document, DocumentVersion


@dataclass
class RetrievedChunk:
    chunk_id: str
    document_id: str
    version_id: str
    chunk_index: int
    heading_path: str | None
    content: str
    document_title: str
    canonical_url: str
    document_category: str
    source_title: str
    source_category: str
    reliability: str
    version_number: int
    indexed_at: datetime | None = None
    publication_date: datetime | None = None
    vector_score: float | None = None
    keyword_score: float | None = None
    fused_score: float = 0.0
    evidence_id: str = ""  # [E1] style marker assigned at evidence selection
    rank: int = 0
    extra: dict = field(default_factory=dict)


_SELECT_COLUMNS = """
SELECT c.id AS chunk_id, c.document_id, c.version_id, c.chunk_index,
       c.heading_path, c.content,
       d.title AS document_title, d.canonical_url, d.category AS document_category,
       s.title AS source_title, s.category AS source_category, s.reliability,
       v.version_number, v.indexed_at, v.publication_date
"""

_JOINS_WHERE = """
FROM document_chunks c
JOIN documents d ON d.id = c.document_id
JOIN sources s ON s.id = d.source_id
JOIN document_versions v ON v.id = c.version_id
WHERE d.current_version_id = c.version_id
"""

_BASE_SELECT = _SELECT_COLUMNS + _JOINS_WHERE

# SQLite fallback needs the raw vector in the row to score in Python.
_SQLITE_SELECT = """
SELECT c.id AS chunk_id, c.document_id, c.version_id, c.chunk_index,
       c.heading_path, c.content, c.embedding,
       d.title AS document_title, d.canonical_url, d.category AS document_category,
       s.title AS source_title, s.category AS source_category, s.reliability,
       v.version_number, v.indexed_at, v.publication_date
FROM document_chunks c
JOIN documents d ON d.id = c.document_id
JOIN sources s ON s.id = d.source_id
JOIN document_versions v ON v.id = c.version_id
WHERE d.current_version_id = c.version_id AND c.embedding IS NOT NULL
"""


def _row_to_chunk(row, vector_score: float | None = None, keyword_score: float | None = None) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=row.chunk_id,
        document_id=row.document_id,
        version_id=row.version_id,
        chunk_index=row.chunk_index,
        heading_path=row.heading_path,
        content=row.content,
        document_title=row.document_title or "",
        canonical_url=row.canonical_url,
        document_category=row.document_category or "other",
        source_title=row.source_title or "",
        source_category=row.source_category or "other",
        reliability=row.reliability or "official",
        version_number=row.version_number,
        indexed_at=row.indexed_at,
        publication_date=row.publication_date,
        vector_score=vector_score,
        keyword_score=keyword_score,
    )


async def vector_search(db: AsyncSession, query_vector: list[float], top_k: int) -> list[RetrievedChunk]:
    if not query_vector:
        return []
    dialect = db.bind.dialect.name if db.bind is not None else "sqlite"

    if dialect == "postgresql":
        # Cosine similarity (1 - pgvector cosine distance) is selected so the
        # ranked rows carry a score; ranking cannot gate on a score that was
        # never computed.
        sql = text(
            _SELECT_COLUMNS
            + ", 1 - (c.embedding <=> CAST(:qv AS vector)) AS vector_score"
            + _JOINS_WHERE
            + " AND c.embedding IS NOT NULL"
            + " ORDER BY c.embedding <=> CAST(:qv AS vector) LIMIT :k"
        )
        result = await db.execute(sql, {"qv": str(query_vector), "k": top_k})
        rows = result.mappings().all()
        return [_row_to_chunk(r, vector_score=r.vector_score) for r in rows]

    # SQLite test fallback: cosine similarity computed in Python.
    sql = text(_SQLITE_SELECT)
    result = await db.execute(sql)
    rows = result.mappings().all()
    scored: list[tuple[float, RetrievedChunk]] = []
    qv = query_vector
    qnorm = sum(x * x for x in qv) ** 0.5
    for row in rows:
        vec = row.embedding if isinstance(row.embedding, list) else []
        if len(vec) != len(qv):
            continue
        vnorm = sum(x * x for x in vec) ** 0.5
        if vnorm == 0:
            continue
        score = sum(a * b for a, b in zip(qv, vec)) / (qnorm * vnorm)
        scored.append((score, _row_to_chunk(row, vector_score=score)))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [chunk for _score, chunk in scored[:top_k]]


def _keyword_terms(query: str) -> list[str]:
    return [t for t in query.lower().split() if len(t) >= 2][:20]


# Common question words that carry no topical signal for related documents.
_RELATED_STOPWORDS = {
    "the", "and", "for", "with", "how", "what", "why", "can", "use",
    "using", "from", "that", "this", "are", "is", "of", "to", "in",
    "on", "do", "does", "my", "me", "it", "its", "about", "which",
    "when", "where", "who", "you", "your", "be", "or", "by", "as",
    "at", "if", "not", "but", "we", "they", "them", "their", "there",
    "here", "more", "most", "some", "any", "all", "into", "than",
    "then", "so", "such", "no", "yes", "please", "tell", "show",
    "give", "need", "want", "get", "make", "difference", "between",
}

# Titles too generic to be a useful "related document" on their own, and the
# page categories that are navigation or legal boilerplate rather than topics.
_GENERIC_RELATED_TITLES = {
    "overview",
    "introduction",
    "home",
    "welcome",
    "documentation",
    "docs",
    "sarvam ai",
    "index",
    "api reference",
    "reference",
    "changelog",
    "pricing",
    "models",
    "apis",
    "about",
    "terms of service",
    "privacy policy",
}
_GENERIC_RELATED_CATEGORIES = {"website", "legal", "github", "github_release"}
# Terms too broad to signal a topical match on their own.
_RELATED_GENERIC_TERMS = {
    "sarvam",
    "sarvam.ai",
    "sarvamai",
    "api",
    "apis",
    "model",
    "models",
    "docs",
    "documentation",
    "ai",
    "platform",
}


async def keyword_search(db: AsyncSession, query_text: str, top_k: int) -> list[RetrievedChunk]:
    terms = _keyword_terms(query_text)
    if not terms:
        return []
    dialect = db.bind.dialect.name if db.bind is not None else "sqlite"

    if dialect == "postgresql":
        # ts_rank is selected so the matched rows carry a keyword score for the
        # same evidence-sufficiency gate. The expression must match the GIN
        # index on to_tsvector('english', search_text) exactly, or PostgreSQL
        # falls back to stemming the whole corpus per query (measured: ~30s
        # per retrieval round on the production corpus).
        sql = text(
            _SELECT_COLUMNS
            + ", ts_rank(to_tsvector('english', c.search_text),"
            + " websearch_to_tsquery('english', :q)) AS keyword_score"
            + _JOINS_WHERE
            + " AND to_tsvector('english', c.search_text)"
            + "   @@ websearch_to_tsquery('english', :q)"
            + " ORDER BY ts_rank(to_tsvector('english', c.search_text),"
            + "   websearch_to_tsquery('english', :q)) DESC"
            + " LIMIT :k"
        )
        result = await db.execute(sql, {"q": query_text, "k": top_k})
        return [_row_to_chunk(r, keyword_score=r.keyword_score) for r in result.mappings().all()]

    # SQLite test fallback: fraction of query terms present (case-insensitive).
    sql = text(_BASE_SELECT)
    result = await db.execute(sql)
    rows = result.mappings().all()
    scored: list[tuple[float, RetrievedChunk]] = []
    for row in rows:
        haystack = f"{row.document_title or ''}\n{row.content}".lower()
        hits = sum(1 for t in terms if t in haystack)
        if hits:
            scored.append((hits / len(terms), _row_to_chunk(row, keyword_score=hits / len(terms))))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [chunk for _score, chunk in scored[:top_k]]


async def document_titles(db: AsyncSession) -> list[str]:
    """Distinct indexed document titles — the corpus's own vocabulary for
    matching question entities to their canonical spellings."""
    result = await db.execute(
        text("SELECT DISTINCT title FROM documents WHERE title IS NOT NULL")
    )
    return [row.title for row in result.all()]


async def related_documents(
    db: AsyncSession,
    document_ids: list[str],
    query: str | None = None,
    limit: int = 5,
) -> list[dict]:
    """Documents genuinely related to the question, excluding the evidence set.

    Candidates must share a question term with their title, or at least two
    distinct question terms with their current content; a single incidental
    body mention is noise, not a related document. Generic hub/legal pages are
    never suggested, and the evidence documents themselves are excluded.
    """
    if not document_ids:
        return []
    terms = [
        term
        for term in _keyword_terms(query or "")[:20]
        if len(term) >= 3
        and term not in _RELATED_STOPWORDS
        and term not in _RELATED_GENERIC_TERMS
    ][:8]
    if not terms:
        return []

    term_filters = []
    for term in terms:
        like = f"%{term}%"
        term_filters.append(
            or_(Document.title.ilike(like), DocumentVersion.content.ilike(like))
        )
    stmt = (
        select(
            Document.id,
            Document.title,
            Document.canonical_url,
            Document.category,
            DocumentVersion.last_changed_at,
            DocumentVersion.content,
        )
        .join(DocumentVersion, DocumentVersion.id == Document.current_version_id)
        .where(Document.id.notin_(document_ids), or_(*term_filters))
        .order_by(DocumentVersion.last_changed_at.desc())
        .limit(80)
    )
    rows = (await db.execute(stmt)).all()

    scored: list[tuple[int, float, object]] = []
    for row in rows:
        title = (row.title or "").strip().lower()
        if title in _GENERIC_RELATED_TITLES or (row.category or "") in _GENERIC_RELATED_CATEGORIES:
            continue
        content = (row.content or "").lower()
        title_hits = 0
        content_hits = 0
        for term in terms:
            if term in title:
                title_hits += 1
            elif term in content:
                content_hits += 1
        score = title_hits * 3 + content_hits
        if title_hits == 0 and score < 2:
            continue
        changed = row.last_changed_at.timestamp() if row.last_changed_at else 0.0
        scored.append((score, changed, row))
    scored.sort(key=lambda item: (-item[0], -item[1]))
    return [
        {
            "id": row.id,
            "title": row.title,
            "canonical_url": row.canonical_url,
            "category": row.category,
            "last_changed_at": row.last_changed_at,
        }
        for _score, _changed, row in scored[:limit]
    ]
