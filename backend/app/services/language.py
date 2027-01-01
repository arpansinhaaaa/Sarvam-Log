"""Language handling for the six MVP languages.

Detection strategy (documented in docs/TECHNICAL_RESEARCH.md §1.5):

- The user's selected response language is authoritative.
- When detection is needed, Unicode script ranges distinguish Bengali, Tamil,
  Gurmukhi (Punjabi) and Latin (English) deterministically and for free.
- Hindi and Marathi share the Devanagari script; the selector resolves them and
  the default is the selected language. The detected language code is passed to
  Sarvam Translate as `source_language_code` on the translation path.
"""

from __future__ import annotations

from app.schemas.common import DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES

_SCRIPTS: list[tuple[str, str]] = [
    ("\u0980", "\u09FF", "bn-IN"),   # Bengali
    ("\u0B80", "\u0BFF", "ta-IN"),   # Tamil
    ("\u0A00", "\u0A7F", "pa-IN"),   # Gurmukhi (Punjabi)
    ("\u0900", "\u097F", "hi-IN"),   # Devanagari (Hindi default; Marathi shares script)
    ("\u0000", "\u007F", "en-IN"),   # Basic Latin
]


def detect_language(text: str, default: str | None = None) -> str:
    """Best-effort script-based detection of the question language.

    Returns `default` (or en-IN) for Latin/unknown text, since English questions
    and code-mixed queries are the common case there.
    """
    if not text:
        return default or DEFAULT_LANGUAGE
    counts: dict[str, int] = {}
    for ch in text:
        for low, high, lang in _SCRIPTS:
            if low <= ch <= high:
                counts[lang] = counts.get(lang, 0) + 1
                break
    if not counts:
        return default or DEFAULT_LANGUAGE
    # Any non-Latin script wins over Latin: Latin characters are the carrier
    # in code-mixed questions ("सरवम 105B की context window क्या है?"), so raw
    # character counts would wrongly classify them as English.
    non_latin = {lang: n for lang, n in counts.items() if lang != "en-IN"}
    if not non_latin:
        # Latin-only text: honour the default instead of assuming English.
        return default or DEFAULT_LANGUAGE
    detected = max(non_latin.items(), key=lambda kv: kv[1])[0]
    # Hindi and Marathi share the Devanagari script. When the user selected one
    # of them, the selector is authoritative; otherwise default to Hindi.
    if detected == "hi-IN" and default in ("hi-IN", "mr-IN"):
        return default
    return detected


def normalise_language(code: str | None) -> str:
    """Validate a supplied language code; fall back to the MVP default."""
    if not code:
        return DEFAULT_LANGUAGE
    code = code.strip()
    if code in SUPPORTED_LANGUAGES:
        return code
    # Accept bare base codes (en, hi, bn, ta, pa, mr) as friendly aliases.
    alias = f"{code.split('-')[0].lower()}"
    aliases = {k.split("-")[0]: k for k in SUPPORTED_LANGUAGES}
    if alias in aliases:
        return aliases[alias]
    return DEFAULT_LANGUAGE


def needs_translation(detected_language: str) -> bool:
    """Translation into English is applied selectively (Architecture §8.2)."""
    return detected_language != "en-IN"
