"""Unit tests: RRF fusion, authority weighting, evidence selection."""

from __future__ import annotations

from app.db.repositories.chunks import RetrievedChunk
from app.services.ranking import (
    evidence_is_sufficient,
    fuse_and_rank,
    prefer_official_evidence,
    select_evidence,
)


def chunk(chunk_id: str, vector: float | None = None, keyword: float | None = None, reliability: str = "official") -> RetrievedChunk:
    return RetrievedChunk(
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
        reliability=reliability,
        version_number=1,
        vector_score=vector,
        keyword_score=keyword,
    )


class TestPreferOfficialEvidence:
    def test_drops_third_party_when_official_exists(self):
        official = chunk("a", reliability="official")
        third_party = chunk("b", reliability="third_party")
        official.evidence_id = "E1"
        third_party.evidence_id = "E2"
        result = prefer_official_evidence([official, third_party])
        assert [c.chunk_id for c in result] == ["a"]
        assert result[0].evidence_id == "E1"

    def test_keeps_third_party_when_no_official_evidence(self):
        third_party = chunk("b", reliability="third_party")
        third_party.evidence_id = "E1"
        result = prefer_official_evidence([third_party])
        assert [c.chunk_id for c in result] == ["b"]
        assert result[0].evidence_id == "E1"

    def test_renumbers_markers_after_filtering(self):
        first = chunk("a", reliability="third_party")
        second = chunk("b", reliability="official")
        third = chunk("c", reliability="approved")
        first.evidence_id = "E1"
        second.evidence_id = "E2"
        third.evidence_id = "E3"
        result = prefer_official_evidence([first, second, third])
        assert [c.chunk_id for c in result] == ["b", "c"]
        assert [c.evidence_id for c in result] == ["E1", "E2"]


class TestFuseAndRank:
    def test_present_in_both_lists_outranks_one(self):
        vector_hits = [chunk("a"), chunk("b"), chunk("c")]
        keyword_hits = [chunk("c"), chunk("a")]
        ranked = fuse_and_rank([vector_hits, keyword_hits])
        ids = [c.chunk_id for c in ranked]
        assert ids.index("a") < ids.index("b")
        assert ids.index("c") < ids.index("b")

    def test_authority_weighting_prefers_official(self):
        third_party = [chunk("x", reliability="third_party")]
        official = [chunk("y", reliability="official")]
        # Same rank position in the two lists -> official must outrank third_party.
        ranked = fuse_and_rank([[third_party[0], official[0]]])
        assert ranked[0].chunk_id == "y"

    def test_deduplicates_across_lists(self):
        a1, a2 = chunk("a"), chunk("a")
        ranked = fuse_and_rank([[a1], [a2]])
        assert len(ranked) == 1

    def test_rank_assigned_sequentially(self):
        ranked = fuse_and_rank([[chunk(str(i)) for i in range(5)]])
        assert [c.rank for c in ranked] == [1, 2, 3, 4, 5]


class TestEvidenceSufficiency:
    def test_no_candidates_is_insufficient(self):
        assert not evidence_is_sufficient([], min_cosine=0.30)

    def test_strong_vector_match_is_sufficient(self):
        candidates = [chunk("a", vector=0.55)]
        assert evidence_is_sufficient(candidates, min_cosine=0.30)

    def test_weak_vector_alone_is_insufficient(self):
        candidates = [chunk("a", vector=0.12)]
        assert not evidence_is_sufficient(candidates, min_cosine=0.30)

    def test_keyword_match_counts(self):
        c = chunk("a", keyword=1.0)
        c.fused_score = 0.02
        assert evidence_is_sufficient([c], min_cosine=0.30)


class TestSelectEvidence:
    def test_caps_and_assigns_markers(self):
        candidates = [chunk(str(i), vector=0.5) for i in range(10)]
        selected = select_evidence(candidates, limit=4)
        assert len(selected) == 4
        assert [c.evidence_id for c in selected] == ["E1", "E2", "E3", "E4"]

    def test_deduplicates_by_chunk_id(self):
        a1, a2 = chunk("a"), chunk("a")
        selected = select_evidence([a1, a2], limit=5)
        assert len(selected) == 1

    def test_coverage_terms_pull_in_each_entity(self):
        # Eight Bulbul chunks outrank the single Saaras chunk…
        bulbul = [chunk(f"bulbul-{i}") for i in range(8)]
        for i, c in enumerate(bulbul, start=1):
            c.content = f"Bulbul v4 Flash is a TTS model {i}"
        saaras = chunk("saaras-0")
        saaras.content = "Saaras is an ASR model"
        ranked = fuse_and_rank([[*bulbul, saaras]])

        selected = select_evidence(ranked, limit=6, coverage_terms=["Saaras", "Bulbul"])
        ids = {c.chunk_id for c in selected}
        assert "saaras-0" in ids, "the Saaras entity must be represented in evidence"
        assert len(selected) == 6

    def test_coverage_term_without_matches_is_skipped(self):
        candidates = [chunk("a", vector=0.5), chunk("b", vector=0.45)]
        selected = select_evidence(candidates, limit=2, coverage_terms=["nonexistent"])
        assert {c.chunk_id for c in selected} == {"a", "b"}

    def test_selection_keeps_fused_rank_order_with_coverage(self):
        ranked = fuse_and_rank([[chunk("a"), chunk("z")]])  # 'a' ranks 1, 'z' ranks 2
        ranked[1].content = "Saaras ASR"  # the coverage chunk ranks second
        selected = select_evidence(ranked, limit=2, coverage_terms=["Saaras"])
        assert [c.chunk_id for c in selected] == ["a", "z"], "coverage must not reorder evidence"
