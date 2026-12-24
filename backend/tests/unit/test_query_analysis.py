"""Unit tests: entity-term extraction for multi-entity retrieval."""

from __future__ import annotations

from app.services.query_analysis import (
    MAX_ENTITY_TERMS,
    edit_distance,
    expand_entity_terms,
    extract_entity_terms,
)


class TestExtractEntityTerms:
    def test_comparison_question_yields_both_entities(self):
        assert extract_entity_terms("What is the difference between Saaras and Bulbul?") == [
            "Saaras",
            "Bulbul",
        ]

    def test_lowercase_question_still_extracts_both(self):
        assert extract_entity_terms("what is the difference between saaras and bulbul?") == [
            "saaras",
            "bulbul",
        ]

    def test_capitalized_terms_outrank_lowercase_ones(self):
        assert extract_entity_terms("How do I integrate Saaras ASR into my application?")[:2] == [
            "Saaras",
            "ASR",
        ]

    def test_question_scaffolding_is_ignored(self):
        assert extract_entity_terms("What is the difference between the models?") == ["models"]

    def test_hyphenated_model_ids_survive(self):
        assert extract_entity_terms("What is Sarvam-105B?") == ["Sarvam-105B"]

    def test_case_insensitive_duplicates_collapse(self):
        assert extract_entity_terms("Bulbul v4 and bulbul v3") == ["Bulbul"]

    def test_pure_numbers_are_dropped_but_mixed_tokens_kept(self):
        # "Compare" is question scaffolding; "105" is a pure number; "105B" is not.
        assert extract_entity_terms("Compare 105 and 105B") == ["105B"]

    def test_limit_caps_the_term_count(self):
        question = "Compare Saaras, Bulbul, Sarvam-105B and Sahayta in depth"
        terms = extract_entity_terms(question)
        assert len(terms) == MAX_ENTITY_TERMS


class TestExpandEntityTerms:
    def test_misspelling_finds_the_canonical_word(self):
        # The documented spelling is "Saaras"; the question said "saras".
        expanded = expand_entity_terms(["saras", "bulbul"], {"saaras", "bulbul", "saarasv2"})
        assert "saaras" in expanded
        assert "bulbul" in expanded
        # The term as typed is always searched too.
        assert "saras" in expanded

    def test_substring_terms_match_full_model_ids(self):
        expanded = expand_entity_terms(["105b"], {"sarvam-105b"})
        assert "sarvam-105b" in expanded

    def test_short_words_only_match_by_containment(self):
        # Length-3 words get no edit budget: "api" must not become "app".
        expanded = expand_entity_terms(["api"], {"app", "apis"})
        assert "apis" in expanded
        assert "app" not in expanded

    def test_variants_are_capped_per_term(self):
        vocabulary = {"saaras", "saaras1", "saaras2", "saaras3"}
        expanded = expand_entity_terms(["saras"], vocabulary, max_variants_per_term=2)
        assert len(expanded) == 3  # the term plus at most two variants


class TestEditDistance:
    def test_zero_for_identical_words(self):
        assert edit_distance("bulbul", "bulbul", 2) == 0

    def test_single_insertion(self):
        assert edit_distance("saras", "saaras", 2) == 1

    def test_returns_limit_plus_one_beyond_budget(self):
        assert edit_distance("saras", "completely", 2) == 3

    def test_length_gap_exits_early(self):
        assert edit_distance("abc", "abcdefg", 2) == 3
