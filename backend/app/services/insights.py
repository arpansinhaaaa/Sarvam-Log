"""Pure extraction and scoring helpers for the insight pages.

Everything here is deterministic and derived from indexed document text:
deprecation notices, pricing and rate-limit lines, error-code mentions, code
examples, answer confidence and follow-up suggestions. No external calls and
no hardcoded Sarvam facts — the repository layer attaches source metadata.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date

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
_REPLACEMENT_PATTERNS = [
    re.compile(r"replaced\s+by\s+`?([A-Za-z0-9][A-Za-z0-9._\-/ ]{1,80}?)(?:`|\s|$)", re.IGNORECASE),
    re.compile(r"use\s+`?([A-Za-z0-9][A-Za-z0-9._\-/ ]{1,80}?)`?\s+instead", re.IGNORECASE),
    re.compile(r"migrate\s+to\s+`?([A-Za-z0-9][A-Za-z0-9._\-/ ]{1,80}?)(?:`|\s|$)", re.IGNORECASE),
    re.compile(r"switch\s+to\s+`?([A-Za-z0-9][A-Za-z0-9._\-/ ]{1,80}?)(?:`|\s|$)", re.IGNORECASE),
    re.compile(r"recommend(?:ed|s|ing)?\s+`?([A-Za-z0-9][A-Za-z0-9._\-/ ]{1,80}?)(?:`|\s|$)", re.IGNORECASE),
]


@dataclass
class ExtractedDeprecation:
    deprecated_item: str
    kind: str  # model | api | other
    shutdown_date: date | None
    replacement: str | None
    summary: str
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


def _find_shutdown_date(text: str) -> date | None:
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
    if not candidates:
        return None
    deadline = _DEADLINE_RE.search(text)
    if deadline:
        after = [candidate for candidate in candidates if candidate[0] > deadline.start()]
        if after:
            return min(after, key=lambda candidate: candidate[0])[1]
    return candidates[0][1]


def _find_replacement(text: str) -> str | None:
    for pattern in _REPLACEMENT_PATTERNS:
        match = pattern.search(text)
        if not match:
            continue
        value = re.split(r"[.;,\n(]| for | to | with | in ", match.group(1))[0]
        value = value.strip(" -:")[:80]
        if len(value) >= 2:
            return value
    return None


def _deprecated_item(
    title: str,
    url: str,
    heading: str | None,
    body: str,
    category: str,
    context: str = "",
) -> tuple[str, str]:
    endpoint = _ENDPOINT_RE.search(context)
    if endpoint:
        return f"{endpoint.group(1)} {endpoint.group(2)}", "api"
    slug = _MODEL_SLUG_RE.search(url)
    if slug:
        return slug.group(1), "model"
    if category == "model_doc":
        return _item_label(heading, title), "model"
    if category == "api_reference" or "/api-reference/" in url or "/api/api-guides-tutorials/" in url:
        return _item_label(heading, title), "api"
    return _item_label(heading, title), "other"


def extract_deprecations(
    content: str,
    *,
    title: str,
    url: str,
    category: str,
) -> list[ExtractedDeprecation]:
    """Find deprecation notices in one document's markdown content."""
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
        # sentence names the model (or says "model"); an API doc only when it
        # names the endpoint/API. Parameter notices were already filtered out.
        relevant_indices: list[int] = []
        for index in matched_indices:
            sentence = sentences[index]
            if is_model_doc:
                needles = {slug, title.lower(), (heading or "").lower(), "model"}
                if not any(needle and needle in sentence.lower() for needle in needles):
                    continue
            elif is_api_doc and not heading_hit and not _API_MENTION_RE.search(sentence):
                continue
            relevant_indices.append(index)
        if not relevant_indices:
            continue
        matched_indices = relevant_indices
        summary = _clean_markdown(" ".join(sentences[index] for index in matched_indices[:2]))[:400]
        context_parts: list[str] = []
        for index in matched_indices:
            context_parts.append(sentences[index])
            if index + 1 < len(sentences) and (index + 1) not in matched_indices:
                context_parts.append(sentences[index + 1])
        context = " ".join(context_parts)
        item, kind = _deprecated_item(
            title, url, heading, body, category, f"{heading or ''} {context}"
        )
        item = _clean_markdown(item)
        shutdown = _find_shutdown_date(context)
        # Migration guidance often sits in a later sentence of the same section,
        # not only next to the deprecation sentence.
        replacement = _find_replacement(context) or _find_replacement(body)
        if replacement:
            replacement = _clean_markdown(replacement)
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
                code_changes=code_changes,
            )
        )
    return results


# --- Pricing and rate limits ---

_PRICE_RE = re.compile(
    r"(₹|\$|€|\bRs\.?\b|\bINR\b|\bUSD\b|\bprice\b|\bpricing\b|\bcost\b|"
    r"\bper\s+1[KkMm]\b|\bper\s+1,?000\b|\bper\s+token\b|\bper\s+character\b|"
    r"\bper\s+minute\b|\bper\s+hour\b|\bcredits?\b|\bfree\s+tier\b)",
    re.IGNORECASE,
)
_RATE_RE = re.compile(
    r"(\brate\s*limit\w*|\brequests?\s+per\b|\brpm\b|\brps\b|\bqps\b|\bconcurren\w*|"
    r"\bper\s+second\b|\bper\s+minute\b|\bthrottl\w*|\b429\b)",
    re.IGNORECASE,
)
_TABLE_SEPARATOR_RE = re.compile(r"^\|?[\s:\-|]+\|?$")
_MD_LINK_RE = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
_HTML_TAG_RE = re.compile(r"<[^>]+>")


def _clean_markdown(text: str) -> str:
    """Strip markdown/HTML so table cells read as plain text."""
    text = _MD_LINK_RE.sub(lambda match: match.group(1), text)
    text = _HTML_TAG_RE.sub("", text)
    # Escaped underscores/words from markdown (e.g. \\editor_flow\\) become plain.
    text = re.sub(r"\\([A-Za-z_])", r"\1", text)
    text = text.replace("\\", "")
    text = text.replace("`", "").replace("*", "").replace("__", "").replace("|", " ")
    # Strip leading blockquote/heading/list markers repeatedly (e.g. "> - item").
    previous = None
    while previous != text:
        previous = text
        text = re.sub(r"^\s*(?:#{1,6}|>|[-+•])\s*", "", text)
    return re.sub(r"\s+", " ", text).strip()


_LEGAL_TEXT_RE = re.compile(
    r"(\bEULA\b|\bend[- ]user\s+licen[cs]e\b|\blicen[cs]e\s+agreement\b|"
    r"\bterms\s+and\s+conditions\b|\bgoverned\s+by\b|\blimitation\s+of\s+liability\b|"
    r"\bwithout\s+warranty\b|\bintellectual\s+property\b)",
    re.IGNORECASE,
)

_GENERIC_PRICING_LABEL_RE = re.compile(
    r"^(related|related\s+links?|overview|introduction|contents|table\s+of\s+contents|"
    r"see\s+also|further\s+reading|next\s+steps|summary)$|"
    r"\boverview\b$",
    re.IGNORECASE,
)


def _looks_like_legal(text: str) -> bool:
    return bool(_LEGAL_TEXT_RE.search(text))


@dataclass
class ExtractedPricing:
    kind: str  # price | rate_limit
    label: str
    value_text: str
    cells: list[str] = field(default_factory=list)


def extract_pricing_entries(content: str) -> list[ExtractedPricing]:
    """Extract exact price and rate-limit lines/rows from one document."""
    entries: list[ExtractedPricing] = []
    seen: set[str] = set()
    heading = ""
    in_fence = False
    for raw_line in content.split("\n"):
        line = raw_line.strip()
        if line.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence or not line:
            continue
        heading_match = re.match(r"^#{1,6}\s+(.+)$", line)
        if heading_match:
            heading = _clean_markdown(heading_match.group(1))
            continue
        if _TABLE_SEPARATOR_RE.match(line):
            continue
        cleaned = _clean_markdown(line)
        if _looks_like_legal(cleaned):
            continue
        has_digit = any(char.isdigit() for char in cleaned)
        is_rate = bool(_RATE_RE.search(cleaned)) and (has_digit or "limit" in cleaned.lower())
        is_price = bool(_PRICE_RE.search(cleaned)) and (has_digit or "free" in cleaned.lower())
        if not is_rate and not is_price:
            continue
        kind = "rate_limit" if is_rate else "price"
        if line.startswith("|") and line.endswith("|"):
            cells = [_clean_markdown(cell) for cell in line.strip("|").split("|")]
            cells = [cell for cell in cells if cell]
            label = (cells[0] if cells else heading)[:80]
            value_text = " · ".join(cells)[:400]
            entry_cells = cells
        else:
            label = heading[:80]
            value_text = cleaned[:400]
            entry_cells = []
        # Drop navigation/overview rows that are not pricing facts.
        if _GENERIC_PRICING_LABEL_RE.match(label.strip()):
            continue
        if not any(char.isdigit() for char in value_text) and "free" not in value_text.lower():
            continue
        if value_text in seen:
            continue
        seen.add(value_text)
        entries.append(
            ExtractedPricing(
                kind=kind, label=label, value_text=value_text, cells=entry_cells
            )
        )
    return entries


# --- Error code mentions ---


def extract_error_code_snippets(content: str, code: int) -> list[str]:
    """Lines in a document that mention an HTTP status code, with one line of context."""
    pattern = re.compile(rf"\b{code}\b")
    lines = content.split("\n")
    snippets: list[str] = []
    for index, line in enumerate(lines):
        if not pattern.search(line):
            continue
        snippet = line.strip()
        if index + 1 < len(lines):
            following = lines[index + 1].strip()
            if following and not following.startswith("#") and not following.startswith("```"):
                snippet = f"{snippet} {following}"
        snippet = snippet[:300]
        if snippet and snippet not in snippets:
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


def extract_examples(content: str) -> list[ExtractedExample]:
    """Code fences with a recognised language and the nearest heading above them."""
    examples: list[ExtractedExample] = []
    for match in _CODE_FENCE_RE.finditer(content):
        language = _LANGUAGE_ALIASES.get((match.group(1) or "").lower())
        if not language:
            continue
        code = match.group(2).strip()
        if not code:
            continue
        before = content[: match.start()]
        headings = re.findall(r"^#{1,6}\s+(.+?)\s*$", before, re.MULTILINE)
        examples.append(
            ExtractedExample(
                language=language,
                code=code[:2000],
                heading=headings[-1].strip() if headings else None,
            )
        )
    return examples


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
