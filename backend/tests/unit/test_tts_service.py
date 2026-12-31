"""Unit tests: text-to-speech text preparation, chunking and WAV assembly."""

from __future__ import annotations

import io
import wave

from app.services.tts import chunk_text, concatenate_wav, plain_text_for_speech
from tests.conftest import make_wav_bytes


def test_plain_text_strips_markdown_and_citations():
    markdown = """## Heading

Sarvam 105B is a model [E1]. See [the docs](https://docs.sarvam.ai) for `api-subscription-key`.

- First item
- Second item

```python
print("code")
```

| Model | Context |
| --- | --- |
| 105B | 128K |
"""
    text = plain_text_for_speech(markdown)
    assert "[E1]" not in text
    assert "##" not in text
    assert "```" not in text
    assert "https://docs.sarvam.ai" not in text
    assert "the docs" in text
    assert "api-subscription-key" in text
    assert "print(" not in text
    assert "Heading" in text
    assert "First item" in text
    assert "105B" in text


def test_chunk_text_respects_limit_and_prefers_sentences():
    text = ("This is a sentence. " * 200).strip()
    chunks = chunk_text(text, max_chars=200)
    assert len(chunks) > 1
    assert all(len(chunk) <= 200 for chunk in chunks)
    assert "".join(chunks).replace(" ", "") == text.replace(" ", "")


def test_concatenate_wav_joins_segments():
    first = make_wav_bytes(b"\x00\x00" * 100)
    second = make_wav_bytes(b"\x01\x00" * 100)
    combined = concatenate_wav([first, second])
    with wave.open(io.BytesIO(combined), "rb") as wav:
        assert wav.getnframes() == 200
        assert wav.getframerate() == 22050


def test_concatenate_wav_rejects_inconsistent_formats():
    first = make_wav_bytes(b"\x00\x00" * 100, sample_rate=22050)
    second = make_wav_bytes(b"\x00\x00" * 100, sample_rate=16000)
    try:
        concatenate_wav([first, second])
    except ValueError as exc:
        assert "Inconsistent" in str(exc)
    else:
        raise AssertionError("expected ValueError")
