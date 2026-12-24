"""Unit tests: content canonicalisation, hashing and duplicate detection."""

from __future__ import annotations

from app.ingestion.canonicalise import canonicalise, content_hash, first_excerpt


class TestCanonicalise:
    def test_deterministic(self):
        text = "# Title\n\nSome content here.\n"
        assert canonicalise(text) == canonicalise(text)

    def test_line_endings_normalised(self):
        assert canonicalise("a\r\nb\rc") == "a\nb\nc"

    def test_whitespace_only_changes_do_not_change_hash(self):
        original = "# Heading\n\nParagraph one.\n\n\n\nParagraph two.  "
        modified = "#  Heading\n\nParagraph one.\n\nParagraph two."
        assert content_hash(canonicalise(original)) == content_hash(canonicalise(modified))

    def test_meaningful_change_changes_hash(self):
        original = "# Heading\n\nThe API costs Rs 5 per call."
        modified = "# Heading\n\nThe API costs Rs 6 per call."
        assert content_hash(canonicalise(original)) != content_hash(canonicalise(modified))

    def test_code_blocks_preserved(self):
        text = "```python\nx = 1\n```"
        assert "x = 1" in canonicalise(text)

    def test_strips_outer_whitespace_only(self):
        assert canonicalise("  \n\n  content  \n\n  ") == "content"


class TestFirstExcerpt:
    def test_takes_first_two_sentences(self):
        text = "Sentence one. Sentence two. Sentence three."
        assert first_excerpt(text) == "Sentence one. Sentence two."

    def test_caps_length(self):
        excerpt = first_excerpt("x" * 500, max_chars=400)
        assert len(excerpt) <= 401
