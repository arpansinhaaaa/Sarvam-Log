"""Text-to-speech helpers: plain-text preparation, chunking and WAV assembly.

The Sarvam REST text-to-speech endpoint accepts up to 2,500 characters per
request and returns base64-encoded WAV audio. Answers can be longer and carry
Markdown and citation markers, so this module:

- strips Markdown and ``[E#]`` citation markers into speakable prose,
- splits long text at paragraph/sentence boundaries under the request cap,
- concatenates the returned WAV segments into one playable WAV file.
"""

from __future__ import annotations

import io
import re
import wave

_CITATION_RE = re.compile(r"\[E\d+\]")
_CODE_FENCE_RE = re.compile(r"```[\s\S]*?```")
_IMAGE_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]*\)")
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_TABLE_SEPARATOR_RE = re.compile(r"^\s*\|?[\s:|-]+\|[\s:|-]*$", re.MULTILINE)
_HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s+", re.MULTILINE)
_BLOCKQUOTE_RE = re.compile(r"^\s{0,3}>\s?", re.MULTILINE)
_BULLET_RE = re.compile(r"^\s{0,3}[-*+]\s+", re.MULTILINE)
_HR_RE = re.compile(r"^\s*([-*_]\s*){3,}$", re.MULTILINE)
_INLINE_CODE_RE = re.compile(r"`([^`]*)`")
_EMPHASIS_RE = re.compile(r"\*\*|__|~~|\*")
_MULTI_SPACE_RE = re.compile(r"[ \t]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")


def plain_text_for_speech(markdown: str) -> str:
    """Turn an answer's Markdown into clean prose for text-to-speech."""
    text = markdown or ""
    text = _CITATION_RE.sub("", text)
    text = _CODE_FENCE_RE.sub(" ", text)
    text = _IMAGE_RE.sub("", text)
    text = _LINK_RE.sub(r"\1", text)
    text = _HTML_TAG_RE.sub("", text)
    text = _TABLE_SEPARATOR_RE.sub("", text)
    text = _HR_RE.sub("", text)
    text = _HEADING_RE.sub("", text)
    text = _BLOCKQUOTE_RE.sub("", text)
    text = _BULLET_RE.sub("", text)
    text = _INLINE_CODE_RE.sub(r"\1", text)
    text = _EMPHASIS_RE.sub("", text)
    text = text.replace("|", ", ")
    text = _MULTI_SPACE_RE.sub(" ", text)
    text = _MULTI_NEWLINE_RE.sub("\n\n", text)
    return text.strip()


def chunk_text(text: str, max_chars: int = 2400) -> list[str]:
    """Split text into chunks no longer than ``max_chars``.

    Prefers paragraph breaks, then sentence punctuation, then spaces, and only
    hard-splits when no boundary is available.
    """
    text = text.strip()
    if not text:
        return []
    chunks: list[str] = []
    remaining = text
    while len(remaining) > max_chars:
        window = remaining[:max_chars]
        split_at = window.rfind("\n\n")
        if split_at < max_chars // 2:
            candidates = [window.rfind(mark) for mark in (". ", "? ", "! ", "। ", "\n")]
            best = max(candidates)
            if best >= max_chars // 2:
                split_at = best + 1
        if split_at < max_chars // 2:
            split_at = window.rfind(" ")
        if split_at <= 0:
            split_at = max_chars
        chunks.append(remaining[:split_at].strip())
        remaining = remaining[split_at:].strip()
    if remaining:
        chunks.append(remaining)
    return [chunk for chunk in chunks if chunk]


def concatenate_wav(segments: list[bytes]) -> bytes:
    """Join WAV segments that share the same format into one WAV file."""
    if not segments:
        raise ValueError("No audio segments to concatenate.")
    if len(segments) == 1:
        return segments[0]
    output = io.BytesIO()
    params: tuple[int, int, int] | None = None
    with wave.open(output, "wb") as out:
        for segment in segments:
            with wave.open(io.BytesIO(segment), "rb") as src:
                current = (src.getnchannels(), src.getsampwidth(), src.getframerate())
                if params is None:
                    params = current
                    out.setnchannels(current[0])
                    out.setsampwidth(current[1])
                    out.setframerate(current[2])
                elif current != params:
                    raise ValueError("Inconsistent WAV formats between segments.")
                out.writeframes(src.readframes(src.getnframes()))
    return output.getvalue()
