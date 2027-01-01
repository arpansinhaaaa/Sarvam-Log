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

# Markdown stripping for excerpts: summaries are plain prose, never raw syntax.
_CODE_FENCE = re.compile(r"```.*?```", re.DOTALL)
_MD_IMAGE = re.compile(r"!\[([^\]]*)\]\([^)]*\)")
_MD_LINK = re.compile(r"\[([^\]]+)\]\([^)]*\)")
_HTML_TAG = re.compile(r"</?[a-zA-Z][^>]*>")
_HEADING = re.compile(r"^#{1,6}\s+", re.MULTILINE)
_BLOCKQUOTE = re.compile(r"^\s*>\s?", re.MULTILINE)
_LIST_MARKER = re.compile(r"^\s*(?:[-*+]|\d+\.)\s+", re.MULTILINE)
_TABLE_SEPARATOR = re.compile(r"^\s*\|?[\s:|-]+\|?\s*$", re.MULTILINE)
_EMPHASIS = re.compile(r"(\*\*|__|~~|`)")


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


def plain_text(content: str) -> str:
    """Strip Markdown/HTML syntax while keeping the readable words."""
    text = _CODE_FENCE.sub(" ", content)
    text = _MD_IMAGE.sub(r"\1", text)
    text = _MD_LINK.sub(r"\1", text)
    text = _HTML_TAG.sub("", text)
    text = _HEADING.sub("", text)
    text = _BLOCKQUOTE.sub("", text)
    text = _LIST_MARKER.sub("", text)
    text = _TABLE_SEPARATOR.sub("", text)
    text = text.replace("|", " ")
    text = _EMPHASIS.sub("", text)
    return re.sub(r"\s+", " ", text).strip()


def first_excerpt(content: str, max_sentences: int = 2, max_chars: int = 400) -> str:
    """Extractive excerpt for update summaries; labelled as an excerpt, not AI output."""
    text = plain_text(content)
    sentences = [s.strip() for s in re.split(r"(?<=[.!?।॥])\s+", text) if s.strip()]
    excerpt = " ".join(sentences[:max_sentences])
    return excerpt[:max_chars]
