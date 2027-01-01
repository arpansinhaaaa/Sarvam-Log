"""Extractors: raw fetched bytes -> normalised markdown-ish content + metadata.

Extraction strategy per source domain:

- docs.sarvam.ai: the documentation advertises clean Markdown at `{url}.md`
  (llms.txt). Fetching that form gives the highest-fidelity extraction with
  headings, tables and code blocks intact, so it is the primary strategy.
- www.sarvam.ai: Trafilatura main-content extraction (the extractor named in
  Architecture.md), with a BeautifulSoup fallback.
- PDFs: PyMuPDF text extraction (only if public PDFs are approved as sources).
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

logger = logging.getLogger("sarvam_intelligence.extractors")

_MD_TITLE = re.compile(r"^#\s+(.+?)\s*$", re.MULTILINE)
_MD_H2 = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)
_CHANGELOG_PATH = re.compile(r"/changelog/(\d{4})/(\d{1,2})/(\d{1,2})(?:/|$)")
_MONTHS = (
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
)
_DATE_PATTERNS = [
    re.compile(r"(20\d{2})-(\d{2})-(\d{2})"),
]


@dataclass
class ExtractedContent:
    title: str
    content: str
    content_type: str  # markdown | html | pdf | github
    language: str = "en-IN"
    publication_date: datetime | None = None


def extract_markdown(url: str, body: str) -> ExtractedContent:
    """Clean Markdown page (docs.sarvam.ai `.md` form)."""
    title_match = _MD_TITLE.search(body)
    if title_match:
        title = title_match.group(1).strip()
    else:
        title = changelog_title(url, body) or _title_from_url(url)
    # Drop the repeated H1 and editorial boilerplate lines at the top.
    body = _MD_TITLE.sub("", body, count=1).strip()
    body = _strip_md_notes(body)
    publication = _date_from_text(body)
    return ExtractedContent(
        title=title,
        content=body,
        content_type="markdown",
        publication_date=publication,
    )


def changelog_title(url: str, body: str) -> str | None:
    """Readable title for a dated changelog page (its `.md` form has no H1).

    `/changelog/2026/12/21` becomes `Sarvam Changelog — 21 Dec 2026: <first H2>`
    instead of the bare URL segment `21`.
    """
    match = _CHANGELOG_PATH.search(urlparse(url).path)
    if not match:
        return None
    year, month, day = (int(group) for group in match.groups())
    try:
        datetime(year, month, day, tzinfo=timezone.utc)
    except ValueError:
        return None
    date_label = f"{day} {_MONTHS[month - 1]} {year}"
    heading = _MD_H2.search(body)
    if heading:
        return f"Sarvam Changelog — {date_label}: {heading.group(1).strip()}"
    return f"Sarvam Changelog — {date_label}"


def _strip_md_notes(body: str) -> str:
    """Remove documentation chrome lines that carry no answer content."""
    kept: list[str] = []
    for line in body.split("\n"):
        stripped = line.strip()
        if stripped.startswith("> This page is for"):
            continue
        if stripped.startswith("> For clean Markdown of any page"):
            continue
        if stripped.startswith("> For a section index"):
            continue
        if stripped.startswith("> To search these docs"):
            continue
        if stripped.startswith("> Before writing code"):
            continue
        kept.append(line)
    return "\n".join(kept).strip()


def extract_html(url: str, html_body: str) -> ExtractedContent:
    """Main-content extraction for the marketing/blog site."""
    title, text = "", ""
    publication = None
    try:
        import trafilatura

        # trafilatura 2.x has no `include_code` parameter; code fences survive
        # extraction as part of the page text by default.
        text = trafilatura.extract(html_body, include_tables=True) or ""
        metadata = trafilatura.extract_metadata(html_body)
        title = (metadata.title if metadata else "") or ""
        if metadata and getattr(metadata, "date", None):
            try:
                publication = datetime.fromisoformat(str(metadata.date).replace("Z", "+00:00"))
            except ValueError:
                publication = None
            publication = _clamp_future(publication)
    except Exception as exc:  # noqa: BLE001 - trafilatura may raise on odd pages
        logger.warning("Trafilatura extraction failed for %s: %s", url, exc)
    if not text:
        title, text = _bs4_fallback(url, html_body)
        publication = None
    if not title:
        title = _title_from_url(url)
    return ExtractedContent(
        title=title.strip(),
        content=text.strip(),
        content_type="html",
        publication_date=publication,
    )


def _bs4_fallback(url: str, html_body: str) -> tuple[str, str]:
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html_body, "html.parser")
    for tag in soup(["script", "style", "nav", "header", "footer", "aside", "noscript", "form"]):
        tag.decompose()
    title_tag = soup.find("title")
    title = title_tag.get_text(strip=True) if title_tag else ""
    main = soup.find("main") or soup.find("article") or soup.body or soup
    lines: list[str] = []
    for element in main.find_all(["h1", "h2", "h3", "h4", "p", "li", "pre", "blockquote", "table"]):
        if element.name and element.name.startswith("h"):
            level = int(element.name[1])
            lines.append(f"\n{'#' * level} {element.get_text(' ', strip=True)}\n")
        elif element.name == "pre":
            lines.append(f"\n```\n{element.get_text()}\n```\n")
        elif element.name == "li":
            lines.append(f"- {element.get_text(' ', strip=True)}")
        else:
            text = element.get_text(" ", strip=True)
            if text:
                lines.append(text + "\n")
    return title, "\n".join(lines)


def extract_pdf(url: str, data: bytes) -> ExtractedContent:
    try:
        import pymupdf

        doc = pymupdf.open(stream=data, filetype="pdf")
        pages = [page.get_text("text") for page in doc]
        title = doc.metadata.get("title") or _title_from_url(url)
        doc.close()
        return ExtractedContent(title=title.strip(), content="\n\n".join(pages), content_type="pdf")
    except Exception as exc:  # noqa: BLE001
        logger.warning("PDF extraction failed for %s: %s", url, exc)
        return ExtractedContent(title=_title_from_url(url), content="", content_type="pdf")


def _title_from_url(url: str) -> str:
    path = url.rstrip("/").split("/")[-1] or "Sarvam source"
    return path.replace("-", " ").strip().capitalize()


def _clamp_future(value: datetime | None) -> datetime | None:
    """Ignore publication dates more than a day in the future (bad page metadata)."""
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    if value > datetime.now(timezone.utc) + timedelta(days=1):
        return None
    return value


def _date_from_text(text: str) -> datetime | None:
    for pattern in _DATE_PATTERNS:
        match = pattern.search(text[:2000])
        if match:
            year, month, day = (int(g) for g in match.groups())
            try:
                return _clamp_future(datetime(year, month, day, tzinfo=timezone.utc))
            except ValueError:
                continue
    return None
