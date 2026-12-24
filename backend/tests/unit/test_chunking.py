"""Unit tests: semantic chunking preserves headings, code blocks and ordering."""

from __future__ import annotations

from app.ingestion.chunking import chunk_content


class TestChunking:
    def test_headings_carried_into_chunks(self):
        content = "# Page\n\n## Setup\n\nInstall the SDK with pip.\n\n## Usage\n\nCall the API like this."
        chunks = chunk_content(content, title="Page")
        assert chunks[0].chunk_index == 0
        joined = "\n\n".join(c.content for c in chunks)
        assert "Install the SDK" in joined and "Call the API" in joined
        assert any(c.heading_path and "Setup" in c.heading_path for c in chunks)
        assert any(c.heading_path and "Usage" in c.heading_path for c in chunks)

    def test_code_block_never_split(self):
        code = "\n".join(f"line_{i} = {i}" for i in range(300))
        content = f"# Guide\n\nIntro paragraph.\n\n```python\n{code}\n```"
        chunks = chunk_content(content, title="Guide")
        # The whole fenced block must sit in exactly one chunk.
        containing = [c for c in chunks if "line_0 = 0" in c.content]
        assert len(containing) == 1
        assert "line_299 = 299" in containing[0].content
        assert "```" in containing[0].content

    def test_chunks_have_contiguous_indices(self):
        content = "# A\n\n" + "\n\n".join(f"Section {i} with enough words to matter here." for i in range(40))
        chunks = chunk_content(content)
        assert [c.chunk_index for c in chunks] == list(range(len(chunks)))

    def test_oversized_block_is_split_with_cap(self):
        block = "\n".join("word " * 3 + f"{i}" for i in range(2000))
        content = f"# Big\n\n{block}"
        chunks = chunk_content(content)
        assert all(len(c.content) <= 5001 for c in chunks)
        assert len(chunks) >= 2

    def test_empty_content_yields_nothing(self):
        assert chunk_content("   \n\n  ") == []

    def test_plain_text_single_chunk(self):
        chunks = chunk_content("Just a short paragraph.")
        assert len(chunks) == 1
        assert chunks[0].content == "Just a short paragraph."
