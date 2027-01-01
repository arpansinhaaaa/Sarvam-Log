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

    def test_strips_raw_markdown_syntax(self):
        text = "## What changed\n\n> Note: replaced with `sarvam-105b`.\n\nMore detail."
        excerpt = first_excerpt(text)
        assert "##" not in excerpt
        assert ">" not in excerpt
        assert "`" not in excerpt
        assert "sarvam-105b" in excerpt
        assert "Note:" in excerpt

    def test_keeps_link_and_image_text(self):
        text = "See [sarvam-105b](https://docs.sarvam.ai) and ![sarvam-vision](badge.png)."
        excerpt = first_excerpt(text)
        assert "sarvam-105b" in excerpt
        assert "sarvam-vision" in excerpt
        assert "https://" not in excerpt

    def test_drops_code_fences(self):
        text = "Intro.\n\n```python\nprint('x')\n```\n\nOutro."
        excerpt = first_excerpt(text)
        assert "```" not in excerpt
        assert "print" not in excerpt
