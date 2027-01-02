"""Pure extraction and scoring helpers for the insight pages.

Everything here is deterministic and derived from indexed document text:
deprecation notices, pricing and rate-limit lines, error-code mentions, code
examples, answer confidence and follow-up suggestions. No external calls and
no hardcoded Sarvam facts — the repository layer attaches source metadata.
"""

from __future__ import annotations

import re
import textwrap
from dataclasses import dataclass, field
from datetime import date
from urllib.parse import urlparse

from app.schemas.chat import Confidence

# --- Deprecation notices ---

_DEPRECATION_RE = re.compile(
    r"\b(deprecat\w*|sunset\w*|shut\s*down|shutdown|discontinu\w*|end[- ]of[- ]life|eol|"
    r"no longer supported|retired?|removed in|replaced by|migrate to|migration guide)\b",
    re.IGNORECASE,
)
_STRONG_DEPRECATION_RE = re.compile(
    r"\b(deprecat\w*|sunset\w*|shut\s*down|shutdown|discontinu\w*|end[- ]of[- ]life|eol|"
    r"no longer supported|retired?|removed in)\b",
    re.IGNORECASE,
)
_WEAK_DEPRECATION_RE = re.compile(
    r"\b(replaced by|migrate to|migration guide)\b",
    re.IGNORECASE,
)
_PARAMETER_RE = re.compile(
    r"\b(parameters?|params?|arguments?|args?|fields?|options?|propert(?:y|ies)|"
    r"headers?|flags?|attributes?|settings?)\b",
    re.IGNORECASE,
)
_API_MENTION_RE = re.compile(
    r"\b(endpoints?|apis?|routes?|paths?|methods?|requests?)\b",
    re.IGNORECASE,
)
_GENERIC_DEPRECATION_HEADING_RE = re.compile(
    r"^(deprecat\w*|sunset\w*|shutdown|migration guide|end[- ]of[- ]life|eol)$",
    re.IGNORECASE,
)
_HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$", re.MULTILINE)
_CODE_FENCE_RE = re.compile(r"```(\w+)?\n(.*?)```", re.DOTALL)


def _strip_code_fences(text: str) -> str:
    """Remove fenced code blocks so code comments never look like notices."""
    return _CODE_FENCE_RE.sub("", text)


def _is_deprecation_sentence(sentence: str, heading_hit: bool) -> bool:
    """True for a real deprecation notice, not a deprecated parameter or a
    migration tutorial that merely says "migrate to"."""
    if _PARAMETER_RE.search(sentence):
        return False
    if _STRONG_DEPRECATION_RE.search(sentence):
        return True
    return heading_hit and bool(_WEAK_DEPRECATION_RE.search(sentence))


def _item_label(heading: str | None, title: str) -> str:
    if heading and not _GENERIC_DEPRECATION_HEADING_RE.match(heading.strip()):
        return heading
    return title
_MODEL_SLUG_RE = re.compile(r"/models/([a-z0-9.\-]+)", re.IGNORECASE)
_ENDPOINT_RE = re.compile(r"`?(GET|POST|PUT|PATCH|DELETE)\s+(/[A-Za-z0-9_\-./{}]+)`?")
_MONTHS = {
    "january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3,
    "april": 4, "apr": 4, "may": 5, "june": 6, "jun": 6, "july": 7, "jul": 7,
    "august": 8, "aug": 8, "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10, "november": 11, "nov": 11, "december": 12, "dec": 12,
}
_ISO_DATE_RE = re.compile(r"\b(20\d{2})-(\d{2})-(\d{2})\b")
_SLASH_DATE_RE = re.compile(r"\b(20\d{2})/(\d{1,2})/(\d{1,2})\b")
_MONTH_DAY_YEAR_RE = re.compile(
    r"\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b"
)
_DAY_MONTH_YEAR_RE = re.compile(
    r"\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(20\d{2})\b"
)
_DEADLINE_RE = re.compile(
    r"(until|by|effective|shut\s*down|shutdown|sunset|retire\w*|end[- ]of[- ]life|after)\b",
    re.IGNORECASE,
)
# Explicit replacement patterns only. Anything vaguer ("use the new endpoint",
# "recommended approach") is low confidence and must stay undocumented.
_REPLACEMENT_PATTERNS = [
    re.compile(
        r"replaced\s+by\s+`?([A-Za-z0-9][A-Za-z0-9._\-/: ]{1,80}?)`?"
        r"(?:[.,;)\n]|\s+(?:for|to|with|in|on|and)\b|$)",
        re.IGNORECASE,
    ),
    re.compile(
        r"migrat(?:e|ing)\s+to\s+(?:using\s+)?`?([A-Za-z0-9][A-Za-z0-9._\-/: ]{1,80}?)`?"
        r"(?:[.,;)\n]|\s+(?:for|to|with|in|on|and)\b|$)",
        re.IGNORECASE,
    ),
    re.compile(
        r"use\s+`?([A-Za-z0-9][A-Za-z0-9._\-/: ]{1,80}?)`?\s+instead",
        re.IGNORECASE,
    ),
    re.compile(
        r"use\s+`?([A-Za-z0-9][A-Za-z0-9._\-/: ]{1,80}?)`?\s+for\s+new\s+integrations",
        re.IGNORECASE,
    ),
]
_REPLACEMENT_STOPWORDS = {
    "using", "use", "the", "a", "an", "to", "please", "instead", "migrate",
    "migrating", "switch", "switching", "it", "them", "this", "that", "these",
    "those", "new", "latest", "model", "api", "endpoint", "version", "and",
    "or", "for", "with", "in", "on",
}


@dataclass
class ExtractedDeprecation:
    deprecated_item: str
    kind: str  # model | api | other
    shutdown_date: date | None
    replacement: str | None
    summary: str
    deprecated_date: date | None = None
    code_changes: list[tuple[str, str]] = field(default_factory=list)


def _sections(content: str) -> list[tuple[str | None, str]]:
    """Split markdown into (heading, body) sections."""
    matches = list(_HEADING_RE.finditer(content))
    if not matches:
        return [(None, content)]
    sections: list[tuple[str | None, str]] = []
    if matches[0].start() > 0:
        sections.append((None, content[: matches[0].start()]))
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(content)
        sections.append((match.group(2).strip(), content[match.end() : end]))
    return sections


def _sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+", text)
    return [part.strip() for part in parts if part.strip()]


def _date_candidates(text: str) -> list[tuple[int, date]]:
    candidates: list[tuple[int, date]] = []
    for regex, order in (
        (_ISO_DATE_RE, "ymd"),
        (_SLASH_DATE_RE, "ymd"),
        (_MONTH_DAY_YEAR_RE, "mdy"),
        (_DAY_MONTH_YEAR_RE, "dmy"),
    ):
        for match in regex.finditer(text):
            try:
                if order == "ymd":
                    parsed = date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
                elif order == "mdy":
                    month = _MONTHS.get(match.group(1).lower())
                    if not month:
                        continue
                    parsed = date(int(match.group(3)), month, int(match.group(2)))
                else:
                    month = _MONTHS.get(match.group(2).lower())
                    if not month:
                        continue
                    parsed = date(int(match.group(3)), month, int(match.group(1)))
            except ValueError:
                continue
            if 2020 <= parsed.year <= 2040:
                candidates.append((match.start(), parsed))
    return candidates


def _find_shutdown_date(text: str) -> date | None:
    candidates = _date_candidates(text)
    if not candidates:
        return None
    deadline = _DEADLINE_RE.search(text)
    if deadline:
        after = [candidate for candidate in candidates if candidate[0] > deadline.start()]
        if after:
            return min(after, key=lambda candidate: candidate[0])[1]
    return candidates[0][1]


_DEPRECATED_DATE_CUT_RE = re.compile(
    r"\b(shut\s*down|shutdown|sunset|retire\w*|end[- ]of[- ]life|removed?|until|by)\b",
    re.IGNORECASE,
)


def _find_deprecated_date(text: str) -> date | None:
    """The date a model/API was deprecated, when the notice states one."""
    match = re.search(r"\bdeprecat\w*", text, re.IGNORECASE)
    if not match:
        return None
    window = text[match.end() : match.end() + 120]
    cut = _DEPRECATED_DATE_CUT_RE.search(window)
    if cut:
        window = window[: cut.start()]
    candidates = _date_candidates(window)
    if not candidates:
        return None
    return min(candidates, key=lambda candidate: candidate[0])[1]


def _clean_replacement_candidate(value: str) -> str:
    value = re.split(r"[.;,\n(]", value)[0]
    value = re.split(r"\s+(?:for|to|with|in|on|and)\s+", value, maxsplit=1)[0]
    value = value.strip(" -:`")
    words = value.split()
    while words and words[0].lower().strip("`") in _REPLACEMENT_STOPWORDS:
        words.pop(0)
    return " ".join(words).strip(" -:`")[:80]


def normalise_model_id(value: str) -> str:
    """Canonical comparison key for a model id or name (bulbul:v2 == bulbul-v2)."""
    cleaned = clean_card_text(value).lower().strip()
    cleaned = re.sub(r"[\s:_]+", "-", cleaned)
    cleaned = re.sub(r"[^a-z0-9.\-]+", "", cleaned)
    return cleaned.strip("-.")


def _is_valid_replacement(value: str, model_ids: set[str] | None = None) -> bool:
    """Only accept a model id or endpoint, never a stray English word."""
    if len(value) < 3 or len(value) > 80:
        return False
    if value.lower() in _REPLACEMENT_STOPWORDS:
        return False
    if re.match(r"^(GET|POST|PUT|PATCH|DELETE)\s+/", value):
        return True
    if not re.search(r"[A-Za-z]", value):
        return False
    # Model ids carry a digit or a separator (bulbul:v2, sarvam-105b-v2,
    # sarvam-translate:v1, embeddinggemma-2); plain words such as "using" do not.
    if not re.search(r"[0-9]|[:/._-]", value):
        return False
    if len(value.split()) > 2:
        return False
    if model_ids is not None:
        catalogue = {normalise_model_id(item) for item in model_ids if item}
        if normalise_model_id(value) not in catalogue:
            return False
    return True


def _find_replacement(text: str, model_ids: set[str] | None = None) -> str | None:
    for pattern in _REPLACEMENT_PATTERNS:
        for match in pattern.finditer(text):
            value = _clean_replacement_candidate(match.group(1))
            if _is_valid_replacement(value, model_ids):
                return value
    return None


def _mentions_only_as_target(lowered_sentence: str, needles: set[str]) -> bool:
    """True when the model name appears only after a migration phrase."""
    positions = [
        lowered_sentence.find(needle)
        for needle in needles
        if needle and needle in lowered_sentence
    ]
    if not positions:
        return False
    prefix = lowered_sentence[: min(positions)]
    return bool(
        re.search(
            r"(?:migrat(?:e|ing)\s+to|switch(?:ing)?\s+to|replaced\s+by|use|using|"
            r"recommend(?:ed|s|ing)?)\s*`?\s*$",
            prefix,
        )
    )


_GENERIC_MODEL_SLUGS = {
    "model",
    "models",
    "model-id",
    "model-ids",
    "model_ids",
    "deprecations",
    "deprecation",
}
_DEPRECATED_SUBJECT_RE = re.compile(
    r"`?([A-Za-z][A-Za-z0-9._-]*(?:\s+[A-Za-z0-9][A-Za-z0-9._-]*)?(?::[A-Za-z0-9._-]+)?)`?"
    r"\s+(?:is|are|has\s+been|was|will\s+be)\s+(?:now\s+)?deprecated",
    re.IGNORECASE,
)
_SUBJECT_STOPWORDS = {
    "the",
    "this",
    "that",
    "it",
    "these",
    "those",
    "a",
    "an",
    "endpoint",
    "api",
    "parameter",
    "feature",
    "version",
    "model",
    "models",
}


def _deprecated_subject(text: str, model_ids: set[str] | None = None) -> str | None:
    """The model id named as the subject of "X is deprecated"."""
    catalogue = (
        {normalise_model_id(item) for item in model_ids if item} if model_ids else set()
    )
    for match in _DEPRECATED_SUBJECT_RE.finditer(text):
        candidate = clean_card_text(match.group(1))
        if not candidate:
            continue
        if candidate.split()[0].lower() in _SUBJECT_STOPWORDS:
            continue
        if re.search(r"[0-9:\-]", candidate):
            return candidate
        if catalogue and normalise_model_id(candidate) in catalogue:
            return candidate
    return None


def _deprecated_item(
    title: str,
    url: str,
    heading: str | None,
    body: str,
    category: str,
    context: str = "",
    subject: str | None = None,
) -> tuple[str, str]:
    endpoint = _ENDPOINT_RE.search(context)
    if endpoint:
        return f"{endpoint.group(1)} {endpoint.group(2)}", "api"
    is_api = (
        category == "api_reference"
        or "/api-reference/" in url
        or "/api/api-guides-tutorials/" in url
    )
    slug = _MODEL_SLUG_RE.search(url)
    if slug and slug.group(1).lower() not in _GENERIC_MODEL_SLUGS:
        return slug.group(1), "model"
    if subject and not is_api:
        return subject, "model"
    if slug:
        return slug.group(1), "model"
    if category == "model_doc":
        return _item_label(heading, title), "model"
    if is_api:
        return _item_label(heading, title), "api"
    return _item_label(heading, title), "other"


def extract_deprecations(
    content: str,
    *,
    title: str,
    url: str,
    category: str,
    model_ids: set[str] | None = None,
) -> list[ExtractedDeprecation]:
    """Find deprecation notices in one document's markdown content.

    When `model_ids` is supplied (the model catalogue), a model replacement is
    only accepted if it names a catalogued model; otherwise it stays None.
    """
    results: list[ExtractedDeprecation] = []
    seen: set[tuple[str, date | None, str]] = set()
    slug_match = _MODEL_SLUG_RE.search(url)
    slug = slug_match.group(1).lower() if slug_match else ""
    is_model_doc = category == "model_doc"
    is_api_doc = (
        category == "api_reference"
        or "/api-reference/" in url
        or "/api/api-guides-tutorials/" in url
    )
    for heading, body in _sections(content):
        heading_hit = bool(heading and _STRONG_DEPRECATION_RE.search(heading))
        sentences = _sentences(_strip_code_fences(body))
        matched_indices = [
            index
            for index, sentence in enumerate(sentences)
            if _is_deprecation_sentence(sentence, heading_hit)
        ]
        if not matched_indices and not heading_hit:
            continue
        if not matched_indices:
            matched_indices = [
                index
                for index, sentence in enumerate(sentences[:2])
                if not _PARAMETER_RE.search(sentence)
            ]
        if not matched_indices:
            continue
        # Subject relevance: a model doc only deprecates the model when the
        # sentence names this model (or says "this model"); an API doc only when
        # it names the endpoint/API. Parameter notices were already filtered out.
        relevant_indices: list[int] = []
        own_needles = {slug, title.lower(), (heading or "").lower()}
        own_needles.discard("")
        for index in matched_indices:
            sentence = sentences[index]
            if is_model_doc:
                lowered = sentence.lower()
                mentions_own = any(needle in lowered for needle in own_needles)
                mentions_this_model = bool(
                    re.search(r"\b(?:this|the)\s+model\b", lowered)
                )
                if not mentions_own and not mentions_this_model:
                    continue
                # "Migrate to Sarvam-105B" names the replacement, not the
                # deprecated model: never attach another model's notice here.
                if (
                    mentions_own
                    and not mentions_this_model
                    and _mentions_only_as_target(lowered, own_needles)
                ):
                    continue
            elif is_api_doc and not heading_hit and not _API_MENTION_RE.search(sentence):
                continue
            relevant_indices.append(index)
        if not relevant_indices:
            continue
        matched_indices = relevant_indices
        summary = clean_card_text(
            " ".join(sentences[index] for index in matched_indices[:2])
        )[:400]
        if is_legal_or_eula(summary):
            summary = ""
        context_parts: list[str] = []
        for index in matched_indices:
            context_parts.append(sentences[index])
            if index + 1 < len(sentences) and (index + 1) not in matched_indices:
                context_parts.append(sentences[index + 1])
        context = " ".join(context_parts)
        item, kind = _deprecated_item(
            title,
            url,
            heading,
            body,
            category,
            f"{heading or ''} {context}",
            subject=_deprecated_subject(context, model_ids),
        )
        item = clean_deprecated_item(item)
        if not item:
            continue
        shutdown = _find_shutdown_date(context)
        deprecated_date = _find_deprecated_date(context) or _find_deprecated_date(body)
        # Migration guidance often sits in a later sentence of the same section,
        # not only next to the deprecation sentence.
        replacement = _find_replacement(context, model_ids) or _find_replacement(body, model_ids)
        if replacement:
            replacement = clean_card_text(replacement)
            if not _is_valid_replacement(replacement, model_ids):
                replacement = None
        code_changes = [
            ((language or "text").lower(), code.strip()[:2000])
            for language, code in _CODE_FENCE_RE.findall(body)
            if code.strip()
        ][:4]
        key = (item.lower(), shutdown, (replacement or "").lower())
        if key in seen:
            continue
        seen.add(key)
        results.append(
            ExtractedDeprecation(
                deprecated_item=item,
                kind=kind,
                shutdown_date=shutdown,
                replacement=replacement,
                summary=summary,
                deprecated_date=deprecated_date,
                code_changes=code_changes,
            )
        )
    return results


def deprecation_matches_model(
    deprecated_item: str,
    summary: str,
    kind: str,
    model_id: str,
    name: str,
) -> bool:
    """Shared deprecation flag used by Models, Compare and Deprecations."""
    if kind != "model":
        return False
    item = clean_deprecated_item(deprecated_item).strip().lower()
    needles = {model_id.strip().lower(), name.strip().lower()}
    needles.discard("")
    if not needles:
        return False
    if item in needles:
        return True
    item_norm = normalise_model_id(item)
    if any(item_norm == normalise_model_id(needle) for needle in needles):
        return True
    if any(needle in item and "deprecat" in item for needle in needles):
        return True
    summary_lower = (summary or "").lower()
    return any(needle in summary_lower for needle in needles) and any(
        word in summary_lower
        for word in ("deprecat", "retired", "sunset", "shut down", "shutdown", "no longer supported")
    )


# --- Pricing and rate limits ---

_PRICE_VALUE_RE = re.compile(
    r"(₹\s*\d|\$\s*\d|€\s*\d|\bRs\.?\s*\d|\bINR\s*\d|\bUSD\s*\d|"
    r"\b\d+(?:\.\d+)?\s*(?:₹|Rs\.?|INR|USD|\$|€)|"
    r"\b\d+(?:\.\d+)?\s*credits?\b|"
    r"\b\d+(?:\.\d+)?\s*(?:per\s+1[KkMm]\b|per\s+1,?000\b|per\s+token\b|per\s+character\b|/\s*1[KkMm]\b))",
    re.IGNORECASE,
)
_RATE_VALUE_RE = re.compile(
    r"(\b\d[\d,]*\s*(?:requests?|calls?)\s*(?:per|/)\s*(?:second|minute|hour|day)\b|"
    r"\b\d[\d,]*\s*(?:rpm|rps|qps)\b|"
    r"\b(?:rpm|rps|qps)\s*[:=]?\s*\d[\d,]*\b|"
    r"\b\d[\d,]*\s*concurrent\s*(?:requests?|calls?)?\b|"
    r"\bconcurren\w*\s*(?:requests?|calls?)?\s*[:=]?\s*\d[\d,]*\b|"
    r"\brate\s*limit\w*\s*[:=]?\s*\d[\d,]*\b)",
    re.IGNORECASE,
)
_LIMIT_VALUE_RE = re.compile(
    r"(\b\d[\d,]*\s*(?:tokens?|characters?|chars?|kb|mb|pages?|languages?)\b|"
    r"\b(?:max(?:imum)?|limit|up to)\b[^.\n]{0,30}\d)",
    re.IGNORECASE,
)
_LIMIT_ITEM_RE = re.compile(
    r"^(input\s+limits?|max(?:imum)?\s+input(?:\s+(?:length|tokens?))?|"
    r"max(?:imum)?\s+(?:tokens?|characters?|chars?|file\s+size|pages?|output(?:\s+tokens?)?)|"
    r"context\s+window|output\s+limits?|token\s+limits?)$",
    re.IGNORECASE,
)
_LIMIT_HEADING_RE = re.compile(r"\b(limits?|pricing|rate|quotas?|caps?)\b", re.IGNORECASE)
_HTTP_STATUS_RE = re.compile(r"\b(?:400|401|403|404|408|409|413|422|429|500|502|503|504)\b")
_ERROR_WORD_RE = re.compile(
    r"\b(errors?|unauthorized|forbidden|not\s+found|too\s+many\s+requests|bad\s+request|"
    r"internal\s+server|status\s+codes?|http)\b",
    re.IGNORECASE,
)
_SETUP_LINE_RE = re.compile(
    r"^\s*(?:step\s+\d+|pip\s+install|npm\s+install|yarn\s+add|import\s+|from\s+\w+\s+import|"
    r"export\s+|curl\b|const\s+|let\s+|var\s+|def\s+|class\s+|function\s+)",
    re.IGNORECASE,
)
_SETUP_TOKEN_RE = re.compile(
    r"\b(api-subscription-key|content-type|authorization|bearer|pip\s+install|npm\s+install|"
    r"\.env|base_url|environment\s+variable)\b",
    re.IGNORECASE,
)
_TABLE_SEPARATOR_RE = re.compile(r"^\|?[\s:\-|]+\|?$")
_TABLE_SEPARATOR_LINE_RE = re.compile(r"^\s*\|?[\s:\-|]+\|?\s*$")
_HEADING_PREFIX_RE = re.compile(r"^\s*#{1,6}\s*")
_LIST_PREFIX_RE = re.compile(r"^\s*(?:>|[-+•])\s*")
_MD_LINK_RE = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
_HTML_TAG_RE = re.compile(r"<[^>]+>")


def clean_card_text(text: str) -> str:
    """Shared cleaning pipeline for every card/cell surface.

    Strips Markdown headings, blockquotes, list markers, emphasis, backticks,
    links/images, HTML tags, table separator rows and pipe characters, then
    collapses whitespace. Never leaves raw "##", "###" or "|" in card text.
    """
    if not text:
        return ""
    text = _MD_LINK_RE.sub(lambda match: match.group(1), text)
    text = _HTML_TAG_RE.sub("", text)
    # Escaped underscores/words from markdown (e.g. \\editor_flow\\) become plain.
    text = re.sub(r"\\([A-Za-z_])", r"\1", text)
    text = text.replace("\\", "")
    # Drop table separator rows entirely.
    text = "\n".join(
        line for line in text.splitlines() if not _TABLE_SEPARATOR_LINE_RE.match(line)
    )
    # Strip heading/list/blockquote markers at the start of every line.
    lines: list[str] = []
    for line in text.splitlines():
        previous = None
        while previous != line:
            previous = line
            line = _HEADING_PREFIX_RE.sub("", line)
            line = _LIST_PREFIX_RE.sub("", line)
        lines.append(line)
    text = " ".join(lines)
    text = text.replace("`", "").replace("*", "").replace("__", "").replace("~", "")
    # Pipes become a separator, never raw table syntax.
    text = text.replace("|", " · ")
    text = re.sub(r"(?:\s*·\s*){2,}", " · ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text.strip(" ·")


# Backwards-compatible alias used by existing callers/tests.
_clean_markdown = clean_card_text


def normalise_for_dedupe(text: str) -> str:
    """Lowercase, cleaned, punctuation-free key for duplicate detection."""
    cleaned = clean_card_text(text).lower()
    return re.sub(r"[^a-z0-9]+", " ", cleaned).strip()


def normalise_label(label: str) -> str:
    """Normalised group label, ignoring trailing generic words."""
    key = normalise_for_dedupe(label)
    return re.sub(r"\b(model|api|pricing|price|cost)\b$", "", key).strip()


def clean_deprecated_item(item: str) -> str:
    """Clean a deprecated item label and drop a "(deprecated)" marker."""
    cleaned = clean_card_text(item)
    cleaned = re.sub(
        r"\s*\((?:deprecated|sunset|retired|end[- ]of[- ]life)\)\s*",
        " ",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -:·")
    return cleaned[:120]


def normalise_code(code: str) -> str:
    """Normalise a code block for duplicate detection (indent/blank lines)."""
    text = textwrap.dedent(code.replace("\r\n", "\n").replace("\r", "\n")).strip()
    lines = [line.rstrip() for line in text.splitlines()]
    out: list[str] = []
    blank = False
    for line in lines:
        if not line.strip():
            if not blank:
                out.append("")
            blank = True
        else:
            out.append(line)
            blank = False
    return "\n".join(out).strip()


def code_fingerprint(code: str) -> str:
    """Comment-insensitive fingerprint so the same snippet is shown once."""
    lines: list[str] = []
    for line in normalise_code(code).splitlines():
        stripped = line.strip()
        if stripped.startswith("#") or stripped.startswith("//"):
            continue
        collapsed = re.sub(r"\s+", " ", line).strip()
        if collapsed:
            lines.append(collapsed)
    return "\n".join(lines)


_LEGAL_TEXT_RE = re.compile(
    r"(\bEULA\b|\bend[- ]user\s+licen[cs]e\b|\blicen[cs]e\s+agreement\b|"
    r"\bterms\s+(?:of\s+)?(?:use|service)\b|\bterms\s+and\s+conditions\b|"
    r"\bgoverned\s+by\b|\blimitation\s+of\s+liability\b|\bwithout\s+warranty\b|"
    r"\bintellectual\s+property\b|\bindemnif\w*\b|\bconfidential\w*\b|"
    r"\bjurisdiction\b|\barbitration\b|\bliability\b|\bagreement\b)",
    re.IGNORECASE,
)

_GENERIC_PRICING_LABEL_RE = re.compile(
    r"^(related|related\s+links?|overview|introduction|contents|table\s+of\s+contents|"
    r"see\s+also|further\s+reading|next\s+steps|summary|pricing|price)$|"
    r"\boverview\b$",
    re.IGNORECASE,
)
_NON_PRICING_LABEL_RE = re.compile(
    r"^(architecture|overview|header|headers|example|examples|curl|request|requests|"
    r"response|responses|endpoint|endpoints|method|methods|url|description|notes?|faq|"
    r"getting\s+started|introduction|contents|table\s+of\s+contents|related|"
    r"related\s+links?|see\s+also|further\s+reading|next\s+steps|summary|changelog|"
    r"migration|deprecation|parameters?|params?|fields?|attributes?|authentication|"
    r"errors?|status\s+codes?)$",
    re.IGNORECASE,
)
_NON_PRICING_LABEL_ANY_RE = re.compile(
    r"\b(architecture|overview|header|headers|example|examples|curl|"
    r"table\s+of\s+contents)\b",
    re.IGNORECASE,
)
_NON_PRICING_VALUE_RE = re.compile(
    r"^\s*(?:curl\b|```|GET\s+/|POST\s+/|PUT\s+/|PATCH\s+/|DELETE\s+/)",
    re.IGNORECASE,
)
_THIRD_PARTY_MODEL_RE = re.compile(
    r"\b(gpt-?\d|gpt-4|gpt-3|claude|gemini|llama|mistral|mixtral|openai|anthropic|"
    r"cohere|azure|bedrock|vertex|palm|grok|deepseek|qwen)\b",
    re.IGNORECASE,
)
_NUMERIC_PRICE_RE = re.compile(
    r"(₹\s*\d|\$\s*\d|€\s*\d|\bRs\.?\s*\d|\bINR\s*\d|\bUSD\s*\d|"
    r"\b\d+(?:\.\d+)?\s*(?:₹|Rs\.?|INR|USD|\$|€)|"
    r"\b\d[\d,]*\s*(?:requests?|calls?|rpm|rps|qps|concurrent|credits?)\b|"
    r"\b(?:rpm|rps|qps)\s*[:=]?\s*\d|\bconcurren\w*\s*(?:requests?|calls?)?\s*[:=]?\s*\d|"
    r"\brate\s*limit\w*\s*[:=]?\s*\d)",
    re.IGNORECASE,
)
_PRICING_ITEM_ALIASES = {
    "input limits": "Input limits",
    "input limit": "Input limits",
    "max input length": "Input limits",
    "max input": "Input limits",
    "max input tokens": "Input limits",
    "maximum input length": "Input limits",
    "maximum input tokens": "Input limits",
}
_GENERIC_GROUP_RE = re.compile(
    r"^(model|models|parameter|parameters|param|params|item|items|feature|features|plan|plans|"
    r"price|prices|pricing|cost|costs|input|output|name|value|values|description|details|"
    r"overview|introduction|setup|getting\s+started|errors?|status\s+codes?|authentication|"
    r"rate\s+limits?|limits?|input\s+limits?|max\s+input(?:\s+length)?|context\s+window|"
    r"related|related\s+links?|see\s+also|further\s+reading|next\s+steps|summary|changelog|"
    r"migration|deprecation|examples?|curl|request|requests|response|responses|endpoint|"
    r"endpoints|method|methods|url|notes?|faq|table\s+of\s+contents|contents)$",
    re.IGNORECASE,
)


def title_case_heading(value: str) -> str:
    """Title Case a group heading, preserving acronyms and model IDs."""
    cleaned = clean_card_text(value)
    if not cleaned:
        return ""
    words: list[str] = []
    for word in cleaned.split():
        if len(word) >= 2 and word.isupper():
            words.append(word)
        else:
            words.append(word.title())
    return " ".join(words)


def canonical_pricing_item(item: str) -> str:
    """Map synonymous row items (Input limits / Max input length) to one name."""
    cleaned = clean_card_text(item)
    key = normalise_for_dedupe(cleaned)
    return _PRICING_ITEM_ALIASES.get(key, cleaned)


def has_price_value(text: str) -> bool:
    """True when text carries an actual numeric price."""
    return bool(_PRICE_VALUE_RE.search(text or ""))


def has_rate_limit_value(text: str) -> bool:
    """True when text carries an actual numeric request rate limit."""
    return bool(_RATE_VALUE_RE.search(text or ""))


def has_limit_value(text: str) -> bool:
    """True when text carries an actual numeric input limit."""
    return bool(_LIMIT_VALUE_RE.search(text or ""))


def has_pricing_value(text: str) -> bool:
    """True when text carries an actual price, rate or limit value."""
    return has_price_value(text) or has_rate_limit_value(text) or has_limit_value(text)


def is_legal_or_eula(text: str) -> bool:
    return bool(_LEGAL_TEXT_RE.search(text or ""))


# Backwards-compatible alias.
_looks_like_legal = is_legal_or_eula


@dataclass
class ExtractedPricing:
    kind: str  # price | rate_limit
    label: str
    value_text: str
    cells: list[str] = field(default_factory=list)
    model: str = ""
    item: str = ""
    value_part: str = ""


def _specific_group(heading: str, title: str | None, kind: str) -> str:
    for candidate in (heading, title or ""):
        candidate = clean_card_text(candidate)[:80]
        if candidate and not _GENERIC_GROUP_RE.match(candidate.strip()):
            return candidate
    return {"rate_limit": "Rate Limits", "limit": "Input Limits"}.get(kind, "Pricing")


def _line_item_and_value(cleaned: str, group: str, kind: str) -> tuple[str, str]:
    segments = [
        segment.strip()
        for segment in re.split(r"\s*[·|]\s*|\s+-\s+|:\s*", cleaned)
        if segment.strip()
    ]
    value_index = None
    for index, segment in enumerate(segments):
        if (
            _PRICE_VALUE_RE.search(segment)
            or _RATE_VALUE_RE.search(segment)
            or _LIMIT_VALUE_RE.search(segment)
        ):
            value_index = index
            break
    if value_index is not None and value_index > 0:
        candidate = segments[value_index - 1][:80]
        if normalise_for_dedupe(candidate) != normalise_for_dedupe(group):
            return candidate, " · ".join(segments[value_index:])[:400]
    lead = re.split(r"\s+(?=[\d₹$€]|Rs\.?\b|INR\b|USD\b)", cleaned, maxsplit=1)[0]
    lead = lead.strip(" -:·")[:80]
    default_item = {"rate_limit": "Rate limit", "limit": "Input limits"}.get(kind, "Price")
    if kind == "limit" and lead.lower() in {"max", "maximum", "limit", "up to"}:
        item = "Input limits"
    elif kind == "rate_limit" and lead.lower() in {"max", "maximum", "limit", "rate limit"}:
        item = "Rate limit"
    elif (
        lead
        and len(lead.split()) <= 6
        and not _GENERIC_PRICING_LABEL_RE.match(lead)
        and normalise_for_dedupe(lead) != normalise_for_dedupe(group)
    ):
        item = lead
    else:
        item = default_item
    value_part = cleaned[:400]
    if value_index is not None:
        value_part = " · ".join(segments[value_index:])[:400]
    return item, value_part


def extract_pricing_entries(
    content: str, title: str | None = None
) -> list[ExtractedPricing]:
    """Extract exact price, rate-limit and input-limit rows from one document."""
    entries: list[ExtractedPricing] = []
    seen: set[tuple[str, str, str]] = set()
    heading = ""
    in_fence = False
    lines = content.split("\n")
    for index, raw_line in enumerate(lines):
        line = raw_line.strip()
        if line.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence or not line:
            continue
        heading_match = re.match(r"^#{1,6}\s+(.+)$", line)
        if heading_match:
            heading = clean_card_text(heading_match.group(1))
            continue
        if _TABLE_SEPARATOR_RE.match(line):
            continue
        is_table = line.startswith("|") and line.endswith("|")
        if is_table:
            # A markdown table header row is followed by a separator row.
            next_line = next((item.strip() for item in lines[index + 1 :] if item.strip()), "")
            if _TABLE_SEPARATOR_RE.match(next_line):
                continue
        cleaned = clean_card_text(line)
        if not cleaned or is_legal_or_eula(cleaned):
            continue
        if _NON_PRICING_VALUE_RE.match(cleaned) or _SETUP_LINE_RE.match(cleaned):
            continue
        if _SETUP_TOKEN_RE.search(cleaned):
            continue
        if len(cleaned.split()) > 30:
            continue
        cells = (
            [clean_card_text(cell) for cell in line.strip("|").split("|")]
            if is_table
            else []
        )
        cells = [cell for cell in cells if cell]
        is_rate = bool(_RATE_VALUE_RE.search(cleaned))
        is_price = bool(_PRICE_VALUE_RE.search(cleaned))
        if (
            _HTTP_STATUS_RE.search(cleaned)
            and _ERROR_WORD_RE.search(cleaned)
            and not is_rate
            and not is_price
        ):
            continue
        table_item = ""
        if is_table and len(cells) >= 3:
            table_item = cells[1]
        elif is_table and len(cells) == 2:
            table_item = cells[0]
        is_limit = False
        if not is_rate and not is_price:
            if is_table and _LIMIT_ITEM_RE.match(table_item.strip()):
                is_limit = bool(_LIMIT_VALUE_RE.search(cleaned))
            elif (
                not is_table
                and _LIMIT_HEADING_RE.search(heading)
                and _LIMIT_VALUE_RE.search(cleaned)
            ):
                is_limit = True
        if not is_rate and not is_price and not is_limit:
            continue
        kind = "rate_limit" if is_rate else ("price" if is_price else "limit")
        if is_table and cells:
            if len(cells) >= 3:
                raw_model = cells[0][:80]
                item = cells[1][:80]
                value_part = " · ".join(cells[2:])[:400]
            elif len(cells) == 2:
                raw_model = cells[0][:80]
                if _LIMIT_ITEM_RE.match(raw_model.strip()) or _GENERIC_GROUP_RE.match(
                    raw_model.strip()
                ):
                    item = raw_model
                    value_part = cells[1][:400]
                    raw_model = ""
                else:
                    item = {"rate_limit": "Rate limit", "limit": "Input limits"}.get(
                        kind, "Price"
                    )
                    value_part = cells[1][:400]
            else:
                raw_model = ""
                item = {"rate_limit": "Rate limit", "limit": "Input limits"}.get(
                    kind, "Price"
                )
                value_part = cells[0][:400]
            if raw_model and not _GENERIC_GROUP_RE.match(raw_model.strip()):
                group = raw_model
            else:
                group = _specific_group(heading, title, kind)
            label = group
            value_text = " · ".join(cells)[:400]
            entry_cells = cells
        else:
            group = _specific_group(heading, title, kind)
            item, value_part = _line_item_and_value(cleaned, group, kind)
            label = group
            value_text = cleaned[:400]
            entry_cells = []
        if _GENERIC_PRICING_LABEL_RE.match(label.strip()):
            label = _specific_group(heading, title, kind)
        if not label or _GENERIC_PRICING_LABEL_RE.match(label.strip()):
            continue
        if _NON_PRICING_LABEL_RE.match(label.strip()) or _NON_PRICING_LABEL_ANY_RE.search(label):
            continue
        if _NON_PRICING_LABEL_RE.match(item.strip()) or _NON_PRICING_LABEL_ANY_RE.search(item):
            continue
        if _THIRD_PARTY_MODEL_RE.search(label) and not _NUMERIC_PRICE_RE.search(cleaned):
            continue
        if is_legal_or_eula(label) or is_legal_or_eula(value_text):
            continue
        item = canonical_pricing_item(item)
        key = (
            normalise_for_dedupe(group),
            normalise_for_dedupe(item),
            normalise_for_dedupe(value_part),
        )
        if not all(key) or key in seen:
            continue
        seen.add(key)
        entries.append(
            ExtractedPricing(
                kind=kind,
                label=label,
                value_text=value_text,
                cells=entry_cells,
                model=group,
                item=item,
                value_part=value_part,
            )
        )
    return entries


# --- Error code mentions ---


def extract_error_code_snippets(content: str, code: int) -> list[str]:
    """Clean lines in a document that mention an HTTP status code, with context."""
    pattern = re.compile(rf"\b{code}\b")
    lines = content.split("\n")
    snippets: list[str] = []
    seen: set[str] = set()
    in_fence = False
    for index, raw_line in enumerate(lines):
        line = raw_line.strip()
        if line.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence or not line:
            continue
        if not pattern.search(line):
            continue
        # Headings such as "### Unauthorized (401)" are navigation, not evidence.
        if re.match(r"^#{1,6}\s", line):
            continue
        cleaned = clean_card_text(line)
        if not cleaned or is_legal_or_eula(cleaned):
            continue
        is_table = line.startswith("|") and line.endswith("|")
        if index + 1 < len(lines):
            following_raw = lines[index + 1].strip()
            following_is_table = following_raw.startswith("|") and following_raw.endswith("|")
            if (
                following_raw
                and not following_raw.startswith("#")
                and not following_raw.startswith("```")
                and not _TABLE_SEPARATOR_RE.match(following_raw)
                and not (is_table and following_is_table)
            ):
                following = clean_card_text(following_raw)
                if following and not is_legal_or_eula(following):
                    cleaned = f"{cleaned} {following}"
        snippet = cleaned[:300]
        key = normalise_for_dedupe(snippet)
        if not key or key in seen:
            continue
        seen.add(key)
        snippets.append(snippet)
        if len(snippets) >= 3:
            break
    return snippets


# --- Code examples ---

_LANGUAGE_ALIASES = {
    "py": "python",
    "python": "python",
    "js": "javascript",
    "javascript": "javascript",
    "ts": "javascript",
    "typescript": "javascript",
    "bash": "bash",
    "sh": "bash",
    "shell": "bash",
    "curl": "bash",
}
_LANGUAGE_ORDER = ["python", "javascript", "bash"]


@dataclass
class ExtractedExample:
    language: str
    code: str
    heading: str | None
    model: str | None = None


_MODEL_IN_CODE_RE = re.compile(
    r'''["']?model(?:_name|_id)?["']?\s*[:=]\s*["']([A-Za-z0-9][A-Za-z0-9._:\-]{1,60})["']''',
    re.IGNORECASE,
)


def detect_model_in_code(code: str) -> str | None:
    """The model id a snippet targets, when it sets one explicitly."""
    match = _MODEL_IN_CODE_RE.search(code or "")
    if not match:
        return None
    value = match.group(1).strip()
    return value or None


def extract_examples(content: str) -> list[ExtractedExample]:
    """Code fences with a recognised language and the nearest heading above them."""
    examples: list[ExtractedExample] = []
    for match in _CODE_FENCE_RE.finditer(content):
        language = _LANGUAGE_ALIASES.get((match.group(1) or "").lower())
        if not language:
            continue
        code = normalise_code(match.group(2))
        if not code:
            continue
        before = content[: match.start()]
        headings = re.findall(r"^#{1,6}\s+(.+?)\s*$", before, re.MULTILINE)
        heading = clean_card_text(headings[-1]) if headings else None
        examples.append(
            ExtractedExample(
                language=language,
                code=code[:2000],
                heading=heading or None,
                model=detect_model_in_code(code),
            )
        )
    return examples


# --- Canonical product taxonomy for examples ---

_PRODUCT_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(text[- ]to[- ]speech|tts|bulbul)\b", re.IGNORECASE), "Text to Speech"),
    (
        re.compile(
            r"\b(speech[- ]to[- ]text|stt|asr|saaras|saarika|transcribe|transcription)\b",
            re.IGNORECASE,
        ),
        "Speech to Text",
    ),
    (re.compile(r"\b(translation|translate|mayura)\b", re.IGNORECASE), "Translation"),
    (
        re.compile(r"\b(language[- ]identification|language\s+id|\blid\b)\b", re.IGNORECASE),
        "Language Identification",
    ),
    (
        re.compile(r"\b(vision|document\s+intelligence|doc[- ]?ai|ocr|image)\b", re.IGNORECASE),
        "Document Intelligence",
    ),
    (re.compile(r"\b(embedding|embeddings)\b", re.IGNORECASE), "Embeddings"),
    (
        re.compile(
            r"\b(chat|completions?|sarvam-105b|sarvam-m|llm|reasoning)\b", re.IGNORECASE
        ),
        "Chat",
    ),
    (re.compile(r"\b(authentication|api[- ]key|authorization)\b", re.IGNORECASE), "Authentication"),
]
_HIDDEN_PRODUCT_BUCKETS = {
    "",
    "api",
    "docs",
    "api-reference",
    "api-guides-tutorials",
    "token-factory",
    "models",
    "migration",
    "migrations",
    "internal",
    "misc",
    "other",
    "general",
    "website",
    "example",
    "examples",
    "guide",
    "guides",
    "tutorial",
    "tutorials",
    "reference",
}
CANONICAL_PRODUCTS = [
    "Chat",
    "Text to Speech",
    "Speech to Text",
    "Translation",
    "Language Identification",
    "Document Intelligence",
    "Embeddings",
    "Authentication",
    "Other APIs",
]


def _match_product(text: str) -> str | None:
    for pattern, product in _PRODUCT_RULES:
        if pattern.search(text):
            return product
    return None


def canonical_product(url: str, title: str = "", content: str = "") -> str:
    """Map a document URL/title/content to a canonical Sarvam product/API."""
    path = urlparse(url or "").path.lower()
    product = (
        _match_product(path)
        or _match_product((title or "").lower())
        or _match_product((content or "")[:4000].lower())
    )
    if product:
        return product
    segments = [part for part in path.strip("/").split("/") if part]
    for segment in reversed(segments):
        if segment in _HIDDEN_PRODUCT_BUCKETS or segment.isdigit():
            continue
        return segment.replace("-", " ").replace("_", " ").title()
    return "Other APIs"


# --- Capability tags for the model catalogue ---

CAPABILITY_TAGS = ["chat", "vision", "tts", "stt", "translate", "embeddings"]


def capability_tags_for(
    modalities: list[str], model_id: str = "", name: str = ""
) -> list[str]:
    """Canonical capability tags from the same modalities the Models page shows."""
    haystack = f"{model_id} {name}".lower()
    modality_set = set(modalities)
    tags: set[str] = set()
    if "bulbul" in haystack or ("tts" in modality_set and "text" not in modality_set):
        tags.add("tts")
    elif any(key in haystack for key in ("saaras", "saarika", "transcribe")) or (
        "asr" in modality_set and "text" not in modality_set
    ):
        tags.add("stt")
    elif any(key in haystack for key in ("translate", "mayura")) or (
        "translation" in modality_set and "text" not in modality_set
    ):
        tags.add("translate")
    elif "embedding" in haystack or (
        "embeddings" in modality_set and "text" not in modality_set
    ):
        tags.add("embeddings")
    else:
        tags.add("chat")
        if "vision" in modality_set:
            tags.add("vision")
    return [tag for tag in CAPABILITY_TAGS if tag in tags]


# --- Documented API model ids for the model catalogue ---

_MODEL_ID_ROW_RE = re.compile(
    r"^\|\s*Model\s+ID\s*\|\s*(.+?)\s*\|?\s*$", re.IGNORECASE | re.MULTILINE
)
_ROW_TOKEN_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/-]*")
_MODEL_FIELD_RE = re.compile(
    r"""["']?model["']?\s*[:=]\s*["']([A-Za-z0-9][A-Za-z0-9._:/-]{1,80})["']""",
    re.IGNORECASE,
)
_COLON_MODEL_RE = re.compile(
    r"\b([a-z][a-z0-9-]*(?::[a-z0-9][a-z0-9._-]*)+)\b", re.IGNORECASE
)
_MODEL_ID_STOPWORDS = {
    "model", "models", "text", "image", "images", "video", "audio", "json",
    "string", "true", "false", "null", "none", "auto", "low", "high", "max",
    "medium", "minimal", "system", "user", "assistant", "developer", "tool",
    "function", "temperature", "top_p", "max_tokens", "stream", "stop", "seed",
    "n", "tools", "tool_choice", "response_format", "extra_body", "top_k",
    "repetition_penalty", "parallel_tool_calls", "stream_options", "logprobs",
    "top_logprobs", "reasoning_effort", "api-subscription-key", "content-type",
    "application/json",
}
_MODEL_FAMILY_PREFIXES = (
    "sarvam-105b", "sarvam-30b", "sarvam-translate", "sarvam-vision",
    "sarvam-prism", "sarvam-m", "sarvam-doc-ai", "sarvam-doc",
    "embeddinggemma", "bulbul", "saaras", "saarika", "mayura",
    "glm", "gemma", "deepseek", "kimi", "qwen", "clef",
)


def _model_family_prefix(model_id: str, name: str) -> str:
    haystack = normalise_model_id(f"{model_id} {name}")
    for prefix in _MODEL_FAMILY_PREFIXES:
        if haystack.startswith(prefix):
            return prefix
    return normalise_model_id(model_id).split("-")[0]


def _is_model_id_token(value: str) -> bool:
    token = value.strip().strip("`'\"")
    if not token or len(token) > 80:
        return False
    if token.lower() in _MODEL_ID_STOPWORDS:
        return False
    if not re.search(r"[A-Za-z]", token):
        return False
    if not re.search(r"[0-9]|[:/._-]", token):
        return False
    if len(token.split()) > 1:
        return False
    return True


def documented_model_ids(model_id: str, name: str, content: str) -> list[str]:
    """API model ids documented on a model page (e.g. bulbul:v4-flash, glm5.3-flash).

    Prefers the "Model ID" row of the page's at-a-glance table, then code
    examples (`model="..."`), then colon-form ids in prose. Only tokens that
    belong to the same model family are kept so a page mentioning another
    model in passing never adds that model to this entry.
    """
    family = _model_family_prefix(model_id, name)
    candidates: list[str] = []
    row_match = _MODEL_ID_ROW_RE.search(content or "")
    if row_match:
        candidates.extend(_ROW_TOKEN_RE.findall(row_match.group(1)))
    if not candidates:
        candidates.extend(match.group(1) for match in _MODEL_FIELD_RE.finditer(content or ""))
    if not candidates:
        candidates.extend(match.group(1) for match in _COLON_MODEL_RE.finditer(content or ""))
    result: list[str] = []
    seen: set[str] = set()
    for raw in candidates:
        token = raw.strip().strip("`'\"")
        if not _is_model_id_token(token):
            continue
        if family and not normalise_model_id(token).startswith(family):
            continue
        key = normalise_model_id(token)
        if key in seen:
            continue
        seen.add(key)
        result.append(token)
    return result or [model_id]


# --- Answer confidence and follow-ups ---


def compute_confidence(
    *,
    sufficient: bool,
    evidence_count: int,
    vector_top_score: float | None,
    keyword_hit_count: int,
    provider_used: bool,
    official_evidence_count: int | None = None,
) -> Confidence:
    """Deterministic confidence from the retrieval signals already computed.

    When any cited evidence is not from an official source, the score is
    reduced and the level is capped at medium so weak or third-party evidence
    never reads as high confidence.
    """
    if not sufficient or not provider_used or evidence_count <= 0:
        return Confidence(
            level="none",
            score=0.0,
            reason="No sufficient evidence was found in the indexed sources.",
        )
    evidence_part = min(evidence_count, 5) / 5 * 0.4
    vector_part = max(0.0, min(1.0, vector_top_score or 0.0)) * 0.4
    keyword_part = min(keyword_hit_count, 5) / 5 * 0.2
    score = round(evidence_part + vector_part + keyword_part, 2)
    non_official = 0
    if official_evidence_count is not None:
        non_official = max(0, evidence_count - official_evidence_count)
    if non_official > 0:
        score = round(score * 0.7, 2)
    if score >= 0.7 and non_official == 0:
        level = "high"
    elif score >= 0.45:
        level = "medium"
    else:
        level = "low"
    vector_text = f"{vector_top_score:.2f}" if vector_top_score is not None else "n/a"
    reason = (
        f"{evidence_count} cited source(s), top semantic match {vector_text}, "
        f"{keyword_hit_count} keyword hit(s)."
    )
    if non_official > 0:
        reason += f" {non_official} of {evidence_count} cited source(s) are not official."
    return Confidence(level=level, score=score, reason=reason)


def _field(item: object, name: str) -> str:
    if isinstance(item, dict):
        value = item.get(name)
    else:
        value = getattr(item, name, None)
    return str(value).strip() if value else ""


def _normalize_entity(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


_GENERIC_FOLLOW_UP_HEADINGS = {
    "overview",
    "introduction",
    "summary",
    "contents",
    "table of contents",
    "getting started",
}


def build_follow_up_questions(
    question: str,
    citations: list,
    entity_terms: list[str] | None = None,
) -> list[str]:
    """Deterministic follow-up prompts grounded in the answer's cited evidence.

    Only section headings of the evidence the answer actually cites and entity
    terms that appear in that cited evidence feed the suggestions. When nothing
    grounded is available the list is empty, so the UI hides the section instead
    of showing noise or assuming an invented entity is real.
    """
    asked = question.strip().lower()
    candidates: list[str] = []
    seen_headings: set[str] = set()
    citation_text_parts: list[str] = []
    for citation in citations:
        for field_name in ("heading", "source_title", "snippet"):
            value = _field(citation, field_name)
            if value:
                citation_text_parts.append(value)
    citation_text = _normalize_entity(" ".join(citation_text_parts))
    for citation in citations[:3]:
        heading = _field(citation, "heading")
        normalized = heading.lower()
        if not heading or len(heading) > 90 or normalized in seen_headings:
            continue
        if normalized in asked or normalized in _GENERIC_FOLLOW_UP_HEADINGS:
            continue
        seen_headings.add(normalized)
        candidates.append(f"What does the documentation say about {heading}?")
    for term in (entity_terms or [])[:1]:
        cleaned = term.strip()
        if not cleaned or _normalize_entity(cleaned) not in citation_text:
            continue
        candidates.append(f"How do I use {cleaned} in Python?")
        candidates.append(f"What are the limits for {cleaned}?")
    result: list[str] = []
    seen = {asked}
    for candidate in candidates:
        normalized = candidate.strip()
        if not normalized or normalized.lower() in seen or len(normalized) > 140:
            continue
        seen.add(normalized.lower())
        result.append(normalized)
        if len(result) >= 3:
            break
    return result
