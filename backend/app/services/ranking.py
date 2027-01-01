"""Result fusion and ranking.

Reciprocal Rank Fusion (RRF) combines the result lists from the original-language
vector search, the (optional) translated-query vector search, and keyword search.
Documented ranking signals, applied after fusion:

- Source authority: official Sarvam sources rank above third-party material.
- Freshness: indexed-at is a mild tie-break, never the primary signal
  (Architecture §8.3: "Do not let freshness alone outrank a clearly more relevant
  authoritative source").
"""

from __future__ import annotations

from app.db.repositories.chunks import RetrievedChunk

_AUTHORITY_WEIGHTS = {
    "official": 1.0,
    "approved": 0.95,
    "third_party": 0.85,
}


def fuse_and_rank(
    result_lists: list[list[RetrievedChunk]],
    k: int = 60,
    limit: int | None = None,
) -> list[RetrievedChunk]:
    """RRF across ranked lists; returns candidates sorted by fused score."""
    fused: dict[str, float] = {}
    by_chunk: dict[str, RetrievedChunk] = {}

    for result_list in result_lists:
        for rank, chunk in enumerate(result_list, start=1):
            fused[chunk.chunk_id] = fused.get(chunk.chunk_id, 0.0) + 1.0 / (k + rank)
            if chunk.chunk_id not in by_chunk:
                by_chunk[chunk.chunk_id] = chunk

    ranked: list[RetrievedChunk] = []
    for chunk_id, score in fused.items():
        chunk = by_chunk[chunk_id]
        authority = _AUTHORITY_WEIGHTS.get(chunk.reliability, 0.85)
        chunk.fused_score = score * authority
        ranked.append(chunk)

    # Freshness as a stable tie-break only.
    ranked.sort(key=lambda c: (-c.fused_score, c.indexed_at or 0, c.chunk_id))

    for i, chunk in enumerate(ranked, start=1):
        chunk.rank = i
    return ranked[: limit] if limit else ranked


def evidence_is_sufficient(
    candidates: list[RetrievedChunk],
    min_cosine: float,
    min_fused: float = 0.005,
) -> bool:
    """A candidate must clear at least one relevance signal.

    - A strong vector match (cosine >= min_cosine), or
    - a keyword hit with a meaningful fused rank.
    """
    if not candidates:
        return False
    for chunk in candidates:
        if chunk.vector_score is not None and chunk.vector_score >= min_cosine:
            return True
        if chunk.keyword_score is not None and chunk.keyword_score > 0 and chunk.fused_score >= min_fused:
            return True
    return False


def _mentions(chunk: RetrievedChunk, term: str) -> bool:
    """Case-insensitive containment of a term in a chunk's text or metadata."""
    needle = term.lower()
    return (
        needle in chunk.content.lower()
        or needle in (chunk.document_title or "").lower()
        or needle in (chunk.heading_path or "").lower()
    )


def select_evidence(
    candidates: list[RetrievedChunk],
    limit: int,
    coverage_terms: list[str] | None = None,
) -> list[RetrievedChunk]:
    """Deduplicate by document+chunk and cap the evidence set.

    `coverage_terms` (the entity terms extracted from the question) guarantee
    that the best-ranked chunk mentioning each term is represented in the
    evidence — a comparison of two models gets evidence for both even when one
    model's documents dominate the fused ranking. Chunks missing a term are
    never forced in: an unindexed entity simply stays unrepresented, and the
    model reports the gap. The final set keeps the candidates' fused rank
    order, so marker order still follows overall relevance.
    """
    selected: list[RetrievedChunk] = []
    selected_ids: set[str] = set()

    for term in coverage_terms or []:
        if len(selected) >= limit:
            break
        for chunk in candidates:
            if chunk.chunk_id in selected_ids:
                continue
            if _mentions(chunk, term):
                selected.append(chunk)
                selected_ids.add(chunk.chunk_id)
                break

    for chunk in candidates:
        if len(selected) >= limit:
            break
        if chunk.chunk_id in selected_ids:
            continue
        selected_ids.add(chunk.chunk_id)
        selected.append(chunk)

    selected.sort(key=lambda c: c.rank or 0)
    for i, chunk in enumerate(selected, start=1):
        chunk.evidence_id = f"E{i}"
    return selected[:limit]


def prefer_official_evidence(evidence: list[RetrievedChunk]) -> list[RetrievedChunk]:
    """Drop non-official evidence when official or approved evidence exists.

    Grounding guard: third-party pages (blogs, GitHub, community sources) must
    not put questionable model or pricing claims into an answer when the same
    question has official evidence. When only non-official evidence exists it
    is kept, confidence is capped and the prompt requires attribution.
    """
    official = [
        chunk
        for chunk in evidence
        if (chunk.reliability or "").lower() in ("official", "approved")
    ]
    if not official:
        return evidence
    for i, chunk in enumerate(official, start=1):
        chunk.evidence_id = f"E{i}"
    return official
