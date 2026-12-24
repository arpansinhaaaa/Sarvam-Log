"""Semantic chunking.

Rules (Architecture §7.6):
- Keep headings with the content they introduce.
- Never split a fenced code block from the explanation around it.
- Chunks stay within the embedding model's input limit (8,192 tokens; we target
  a much smaller character budget with a hard cap).
- Do not merge unrelated sections just to reach the target size.
- Never drop content: a section too small to stand alone attaches to the
  neighbouring chunk instead of being discarded.

The chunker operates on the normalised markdown-ish text the extractors emit.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

_TARGET_CHARS = 1400
_HARD_CAP_CHARS = 5000
_MIN_CHARS = 80


@dataclass
class Chunk:
    chunk_index: int
    heading_path: str | None
    content: str


def _split_code_safe(section_text: str) -> list[str]:
    """Split a section into paragraph blocks while keeping fenced code intact."""
    blocks: list[str] = []
    current: list[str] = []
    in_code = False
    for line in section_text.split("\n"):
        stripped = line.strip()
        if stripped.startswith("```"):
            in_code = not in_code
            current.append(line)
            if not in_code:
                blocks.append("\n".join(current))
                current = []
            continue
        if not in_code and not stripped and current:
            blocks.append("\n".join(current))
            current = []
            continue
        current.append(line)
    if current:
        blocks.append("\n".join(current))
    return [b.strip("\n") for b in blocks if b.strip()]


def _split_by_headings(content: str) -> list[tuple[str | None, str]]:
    """Return (heading_path, section_text) pairs preserving heading hierarchy."""
    heading_re = re.compile(r"^(#{1,6})\s+(.+)$", re.MULTILINE)
    matches = list(heading_re.finditer(content))
    if not matches:
        return [(None, content)]
    sections: list[tuple[str | None, str]] = []
    stack: list[str] = []
    for i, match in enumerate(matches):
        level = len(match.group(1))
        title = match.group(2).strip()
        stack = stack[: level - 1]
        stack.append(title)
        start = match.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(content)
        body = content[start:end].strip("\n")
        heading_path = " > ".join(stack)
        sections.append((heading_path, f"# {title}\n{body}" if body else f"# {title}"))
    return sections


def _split_long_block(block: str) -> list[str]:
    """Split an oversized block on line boundaries as a last resort."""
    pieces: list[str] = []
    current: list[str] = []
    current_len = 0
    for line in block.split("\n"):
        line_len = len(line) + 1
        if current_len + line_len > _HARD_CAP_CHARS and current:
            pieces.append("\n".join(current))
            current, current_len = [], 0
        current.append(line)
        current_len += line_len
    if current:
        pieces.append("\n".join(current))
    return [p for p in pieces if p.strip()]


def chunk_content(content: str, title: str = "") -> list[Chunk]:
    """Split normalised markdown-ish content into retrieval-sized chunks.

    Each heading's section is chunked independently so headings stay with their
    content; oversized blocks are split as a last resort; tiny trailing
    fragments attach to the previous chunk instead of being dropped.
    """
    sections = _split_by_headings(content)
    chunks: list[Chunk] = []

    def emit(heading_path: str | None, text: str) -> None:
        text = text.strip()
        if not text:
            return
        # A section with its own heading always stands alone, however small:
        # merging it into a different section would break heading traceability.
        # Only headingless fragments attach to the previous chunk.
        if (
            heading_path is None
            and len(text) < _MIN_CHARS
            and chunks
            and chunks[-1].content
        ):
            chunks[-1].content = f"{chunks[-1].content}\n\n{text}"
            return
        chunks.append(Chunk(chunk_index=len(chunks), heading_path=heading_path, content=text))

    for heading_path, section_text in sections:
        buffer: list[str] = []
        buffer_len = 0

        def flush() -> None:
            nonlocal buffer, buffer_len
            if buffer:
                emit(heading_path, "\n\n".join(buffer))
                buffer, buffer_len = [], 0

        for block in _split_code_safe(section_text):
            block_len = len(block) + 2
            if block_len > _HARD_CAP_CHARS:
                flush()
                for piece in _split_long_block(block):
                    emit(heading_path, piece)
                continue
            if buffer_len + block_len > _TARGET_CHARS and buffer:
                flush()
            buffer.append(block)
            buffer_len += block_len
        flush()

    for i, chunk in enumerate(chunks):
        chunk.chunk_index = i
    if not chunks and content.strip():
        chunks.append(Chunk(chunk_index=0, heading_path=None, content=content.strip()[:_HARD_CAP_CHARS]))
    return chunks
