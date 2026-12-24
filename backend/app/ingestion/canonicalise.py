"""Content canonicalisation and hashing.

Canonicalisation is deterministic so the same meaningful content always hashes
identically: presentation-only differences (whitespace runs, trailing spaces,
blank line counts) do not create new versions, while real text changes do.
"""

from __future__ import annotations

import hashlib
import re

_BLANK_RUN = re.compile(r"\n{3,}")
_TRAILING = re.compile(r"[ \t]+\n")
_TABS = re.compile(r"[ \t]+")


def canonicalise(content: str) -> str:
    """Normalise whitespace without discarding meaningful text.

    - CRLF and CR -> LF.
    - Tabs and multi-space runs inside lines collapse to one space.
    - Trailing whitespace stripped per line.
    - 3+ blank lines collapse to one blank line.
    - Leading/trailing blank space removed.
    """
    text = content.replace("\r\n", "\n").replace("\r", "\n")
    lines = [_TABS.sub(" ", line).rstrip() for line in text.split("\n")]
    text = "\n".join(lines)
    text = _BLANK_RUN.sub("\n\n", text)
    return text.strip()


def content_hash(canonical_content: str) -> str:
    return hashlib.sha256(canonical_content.encode("utf-8")).hexdigest()


def first_excerpt(content: str, max_sentences: int = 2, max_chars: int = 400) -> str:
    """Extractive excerpt for update summaries; labelled as an excerpt, not AI output."""
    text = content.strip()
    sentences = [s.strip() for s in re.split(r"(?<=[.!?।॥])\s+", text) if s.strip()]
    excerpt = " ".join(sentences[:max_sentences])
    return excerpt[:max_chars]
