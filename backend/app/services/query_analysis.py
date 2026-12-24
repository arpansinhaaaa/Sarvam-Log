"""Lightweight query understanding (Rules.md §7).

A comparison or multi-entity question ("What is the difference between Saaras
and Bulbul?") must retrieve evidence for EVERY entity it names, not only for
the question as a whole. This module extracts the distinctive terms from a
question — cheap, deterministic, no extra model calls — so the retrieval
pipeline can run one focused search per entity and fuse the results in.
"""

from __future__ import annotations

import re

# Question scaffolding and generic verbs that are never entity names. Kept
# deliberately small: a term not listed here simply becomes an extra (harmless)
# per-term search.
_STOPWORDS = frozenset(
    {
        "the", "a", "an", "and", "or", "of", "for", "to", "in", "on", "with", "into",
        "from", "by", "at", "is", "are", "was", "were", "be", "been", "being", "am",
        "what", "which", "who", "how", "why", "when", "where", "whats",
        "do", "does", "did", "can", "could", "should", "would", "will",
        "i", "me", "my", "you", "your", "we", "our", "it", "its", "this", "that",
        "these", "those", "there", "their", "any", "about", "please",
        "difference", "differences", "differ", "between", "compare", "comparison",
        "vs", "versus", "tell", "show", "give", "explain", "list",
        "using", "use", "used", "available",
    }
)

# Word characters with internal hyphens (e.g. Sarvam-105B), script-agnostic;
# tokens may start with a digit (e.g. 105B) — pure numbers are dropped later.
_TOKEN_RE = re.compile(r"\w+(?:-\w+)*", re.UNICODE)

MAX_ENTITY_TERMS = 3
MIN_TERM_LENGTH = 3


def extract_entity_terms(question: str, limit: int = MAX_ENTITY_TERMS) -> list[str]:
    """The distinctive terms in a question, most-likely-entity first.

    Ranking signal: a term capitalized in the question (product names usually
    are) outranks a lowercase one; longer terms outrank shorter ones; original
    order breaks ties. Stopwords, case-insensitive duplicates and pure numbers
    are dropped. Indic scripts flow through the same rules.
    """
    candidates: list[tuple[int, int, int, str]] = []
    seen: set[str] = set()

    for match in _TOKEN_RE.finditer(question):
        term = match.group(0)
        if len(term) < MIN_TERM_LENGTH or term.isdigit():
            continue
        key = term.lower()
        if key in _STOPWORDS or key in seen:
            continue
        seen.add(key)
        candidates.append((1 if term[0].isupper() else 0, len(term), match.start(), term))

    candidates.sort(key=lambda c: (-c[0], -c[1], c[2]))
    return [term for _cap, _length, _position, term in candidates[:limit]]


def tokenize_words(text: str) -> list[str]:
    """The raw tokens of a text, without stopword or length filtering."""
    return _TOKEN_RE.findall(text)


def edit_distance(a: str, b: str, limit: int) -> int:
    """Levenshtein distance, capped: returns limit + 1 as soon as the distance
    provably exceeds `limit` (cheap early exit, no full matrix)."""
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    previous = list(range(len(b) + 1))
    for i, char_a in enumerate(a, start=1):
        current = [i]
        row_minimum = i
        for j, char_b in enumerate(b, start=1):
            cost = 0 if char_a == char_b else 1
            value = min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
            current.append(value)
            row_minimum = min(row_minimum, value)
        if row_minimum > limit:
            return limit + 1
        previous = current
    return previous[len(b)]


def _edit_budget(word: str) -> int:
    """Shorter words tolerate fewer edits, so near-matches stay meaningful."""
    return 0 if len(word) <= 3 else 1 if len(word) <= 4 else 2


def expand_entity_terms(
    terms: list[str], vocabulary: set[str], max_variants_per_term: int = 2
) -> list[str]:
    """Terms plus their canonical spellings from the knowledge base's own
    vocabulary (the indexed document titles).

    Questions misspell or simplify model names ("saras" for the documented
    "Saaras"); the index itself is the best dictionary. A vocabulary word is a
    variant when it contains the term or sits within a small edit distance,
    tightest first. Variants only ever widen the search; they never replace
    the term as typed.
    """
    expanded: list[str] = []
    seen: set[str] = {term.lower() for term in terms}

    for term in terms:
        expanded.append(term)
        lowered = term.lower()
        budget = _edit_budget(lowered)
        variants: list[tuple[int, str]] = []
        for word in vocabulary:
            if len(word) < MIN_TERM_LENGTH:
                continue
            if lowered in word or word in lowered:
                variants.append((0, word))
            elif budget > 0 and edit_distance(lowered, word, budget) <= budget:
                variants.append((edit_distance(lowered, word, budget), word))
        variants.sort()
        taken: set[str] = set()
        for _distance, word in variants:
            if len(taken) >= max_variants_per_term:
                break
            if word in seen:
                continue
            seen.add(word)
            taken.add(word)
            expanded.append(word)

    return expanded
