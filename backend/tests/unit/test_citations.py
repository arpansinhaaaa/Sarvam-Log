"""Unit tests: citation construction from retrieval records only."""

from __future__ import annotations

from app.db.repositories.chunks import RetrievedChunk
from app.services.citation_builder import build_citations, validate_citations


def chunk(eid: str, doc: str = "doc-1", version: str = "ver-1") -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"c-{eid}",
        document_id=doc,
        version_id=version,
        chunk_index=0,
        heading_path="Limits",
        content="The model supports a 128K context window.",
        document_title="Sarvam-105B",
        canonical_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        document_category="model_doc",
        source_title="Docs",
        source_category="documentation",
        reliability="official",
        version_number=3,
        evidence_id=eid,
    )


class TestBuildCitations:
    def test_citation_for_each_marked_evidence(self):
        answer = "The context window is 128K [E1] and reasoning is hybrid [E2]."
        citations = build_citations(answer, [chunk("E1"), chunk("E2")])
        assert [c.evidence_id for c in citations] == ["E1", "E2"]
        assert citations[0].url == "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b"
        assert citations[0].document_id == "doc-1"
        assert citations[0].version_id == "ver-1"

    def test_unknown_marker_is_dropped(self):
        answer = "Something [E9]."
        citations = build_citations(answer, [chunk("E1")])
        assert [c.evidence_id for c in citations] == ["E1"]  # E9 never supplied -> only unmarked E1 remains

    def test_uncited_evidence_still_openable(self):
        answer = "Answer cites only E1 [E1]."
        citations = build_citations(answer, [chunk("E1"), chunk("E2")])
        assert [c.evidence_id for c in citations] == ["E1", "E2"]

    def test_no_markers_uses_all_evidence_in_order(self):
        citations = build_citations("No citations in this text.", [chunk("E1"), chunk("E2")])
        assert [c.evidence_id for c in citations] == ["E1", "E2"]

    def test_heading_and_version_metadata_present(self):
        citations = build_citations("x [E1]", [chunk("E1")])
        assert citations[0].heading == "Limits"
        assert citations[0].version_number == 3

    def test_citation_never_invented_by_model(self):
        # The model output references a URL, but citations must come from records:
        answer = "See https://evil.example.com [E1]."
        citations = build_citations(answer, [chunk("E1")])
        assert citations[0].url == "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b"

    def test_citations_are_sorted_by_evidence_number(self):
        answer = "First [E2] then [E1]."
        citations = build_citations(answer, [chunk("E1"), chunk("E2")])
        assert [c.evidence_id for c in citations] == ["E1", "E2"]

    def test_every_cited_marker_is_present_in_order(self):
        evidence = [chunk(f"E{i}") for i in range(1, 7)]
        answer = "Uses [E1] and [E2]."
        citations = build_citations(answer, evidence)
        assert [c.evidence_id for c in citations] == ["E1", "E2", "E3", "E4", "E5", "E6"]

    def test_uncited_e1_is_not_invented(self):
        evidence = [chunk(f"E{i}") for i in range(2, 7)]
        citations = build_citations("Uses [E2].", evidence)
        assert [c.evidence_id for c in citations] == ["E2", "E3", "E4", "E5", "E6"]


class TestValidateCitations:
    def test_valid_when_all_resolve(self):
        evidence_chunks = [chunk("E1"), chunk("E2")]
        citations = build_citations("[E1] [E2]", evidence_chunks)
        assert validate_citations(citations, evidence_chunks)

    def test_invalid_when_version_mismatch(self):
        other = [chunk("E1", version="ver-999")]
        citations = build_citations("[E1]", [chunk("E1")])
        assert not validate_citations(citations, other)
