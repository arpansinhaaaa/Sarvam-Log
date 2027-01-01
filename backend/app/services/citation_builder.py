"""Citation construction.

Citations are assembled from actual retrieval records in backend code
(Rules §7, Architecture §8.6). The language model only places [E#] markers;
it never produces URLs, titles or version IDs. A citation is emitted only when
its evidence block was actually supplied to the model.
"""

from __future__ import annotations

import re

from app.db.repositories.chunks import RetrievedChunk
from app.schemas.chat import Citation
from app.services.answer_generation import used_markers


def build_citations(
    answer: str,
    evidence: list[RetrievedChunk],
    include_unmarked: bool = True,
) -> list[Citation]:
    """Citations for the evidence blocks referenced by the answer, in marker order.

    `include_unmarked=True` appends any supplied-but-uncited evidence blocks after
    the referenced ones so the user can still open every source behind the answer.
    """
    by_marker = {chunk.evidence_id: chunk for chunk in evidence}
    citations: list[Citation] = []
    seen: set[str] = set()

    for marker in used_markers(answer):
        chunk = by_marker.get(marker)
        if chunk is None or marker in seen:
            continue  # marker that was never supplied as evidence is dropped
        seen.add(marker)
        citations.append(_to_citation(chunk))

    if include_unmarked:
        for chunk in evidence:
            if chunk.evidence_id in seen:
                continue
            seen.add(chunk.evidence_id)
            citations.append(_to_citation(chunk))
    # Sources are always listed in evidence order (E1, E2, ...), regardless of
    # the order the model happened to place its inline markers.
    citations.sort(key=_evidence_number)
    return citations


def _evidence_number(citation: Citation) -> int:
    match = re.search(r"(\d+)$", citation.evidence_id)
    return int(match.group(1)) if match else 10**9


def _to_citation(chunk: RetrievedChunk) -> Citation:
    text = chunk.content.strip()
    snippet = text[:400] + ("…" if len(text) > 400 else "")
    return Citation(
        evidence_id=chunk.evidence_id,
        source_title=chunk.document_title or chunk.source_title or "Sarvam source",
        url=chunk.canonical_url,
        heading=chunk.heading_path,
        document_id=chunk.document_id,
        version_id=chunk.version_id,
        version_number=chunk.version_number,
        publication_date=chunk.publication_date,
        indexed_at=chunk.indexed_at,
        snippet=snippet or None,
    )


def validate_citations(citations: list[Citation], evidence: list[RetrievedChunk]) -> bool:
    """Every citation must resolve to a supplied evidence chunk (same version)."""
    evidence_keys = {(chunk.document_id, chunk.version_id) for chunk in evidence}
    return all((c.document_id, c.version_id) in evidence_keys for c in citations)
