"""Queries for the insight features: stats, weekly digest, deprecation guides,
pricing/rate limits, error codes, examples, model comparison, shared answers
and feedback analytics.

All facts come from persisted documents, versions, change events and feedback
rows. Extraction helpers live in app.services.insights.
"""

from __future__ import annotations

import re
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlparse

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cached
from app.core.config import settings
from app.db.models import (
    ChangeEvent,
    Document,
    DocumentVersion,
    Feedback,
    IngestionJob,
    SharedAnswer,
    Source,
)
from app.db.repositories import browse
from app.schemas.browse import PageMeta
from app.schemas.insights import (
    CodeChange,
    DeprecationGuide,
    DeprecationPage,
    DeprecationSource,
    DigestItem,
    DigestOut,
    DigestSourceCount,
    ErrorCodeOut,
    ErrorCodePage,
    ErrorSourceSnippet,
    ExampleFacets,
    ExampleOut,
    ExamplePage,
    ExampleSource,
    FeedbackAnalytics,
    FeedbackDaily,
    FeedbackIssue,
    ModelCompareEntry,
    ModelCompareOut,
    PricingEntry,
    PricingGroup,
    PricingPage,
    PricingPageMeta,
    PricingSummary,
    SharedAnswerCreate,
    StatsOut,
)
from app.services.freshness import last_successful_sync_at
from app.services.insights import (
    _GENERIC_PRICING_LABEL_RE,
    canonical_pricing_item,
    canonical_product,
    clean_card_text,
    clean_deprecated_item,
    code_fingerprint,
    deprecation_matches_model,
    extract_deprecations,
    extract_error_code_snippets,
    extract_examples,
    extract_pricing_entries,
    has_limit_value,
    has_price_value,
    has_rate_limit_value,
    is_legal_or_eula,
    normalise_code,
    normalise_for_dedupe,
    normalise_label,
    title_case_heading,
)

_WEEK_RE = re.compile(r"^(\d{4})-W(\d{2})$")

# Legal/boilerplate pages sometimes mention prices or deprecations in passing;
# they are never a pricing or deprecation source even if miscategorised.
_LEGAL_URL_RE = re.compile(
    r"/(terms|privacy|legal|policy|refund|cancellation|acceptable-use|dpa|security)(?:[/?#-]|$)",
    re.IGNORECASE,
)
_LEGAL_TITLE_RE = re.compile(
    r"\b(terms of service|terms and conditions|privacy policy|legal notice|cookie policy|"
    r"refund policy|acceptable use)\b",
    re.IGNORECASE,
)


def _is_legal_like(document: Document) -> bool:
    url = document.canonical_url or ""
    title = document.title or ""
    return bool(_LEGAL_URL_RE.search(url) or _LEGAL_TITLE_RE.search(title))


# Error-code evidence must come from Sarvam API documentation, never from
# package registries (npm/PyPI) or generic marketing/legal pages.
_ERROR_SOURCE_ALLOWED_CATEGORIES = (
    "api_reference",
    "documentation",
    "model_doc",
    "changelog",
    "github_release",
)
_ERROR_SOURCE_EXCLUDE_URL_RE = re.compile(
    r"(npmjs\.com|registry\.npmjs|npmjs\.org|pypi\.org|yarnpkg\.com|unpkg\.com|"
    r"jsdelivr\.net|/about(?:[/?#]|$)|/contact(?:[/?#]|$)|/careers?(?:[/?#]|$)|"
    r"/pricing(?:[/?#]|$)|/terms(?:[/?#]|$)|/privacy(?:[/?#]|$)|/legal(?:[/?#]|$)|"
    r"/blog(?:[/?#]|$))",
    re.IGNORECASE,
)
_ERROR_SOURCE_EXCLUDE_TITLE_RE = re.compile(
    r"\b(npm|registry|package|about|contact|careers?|privacy|terms|legal|home|pricing)\b",
    re.IGNORECASE,
)
_SARVAM_API_HOST_RE = re.compile(
    r"^https?://(?:docs\.|api\.|www\.)?sarvam\.ai(?:/|$)", re.IGNORECASE
)


def _is_error_code_source(document: Document) -> bool:
    url = document.canonical_url or ""
    title = document.title or ""
    if document.category not in _ERROR_SOURCE_ALLOWED_CATEGORIES:
        return False
    if not _SARVAM_API_HOST_RE.match(url):
        return False
    if _ERROR_SOURCE_EXCLUDE_URL_RE.search(url):
        return False
    if _ERROR_SOURCE_EXCLUDE_TITLE_RE.search(title):
        return False
    return True


def _dedupe_text(value: str) -> str:
    """Normalise text for duplicate detection (case, punctuation, spacing)."""
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def _deprecation_key(item: str) -> str:
    """One key per deprecated model/API, ignoring separators and filler words."""
    key = normalise_for_dedupe(item)
    key = re.sub(
        r"\b(deprecated|deprecation|model|api|endpoint|sunset|retired)\b", " ", key
    )
    return re.sub(r"[\s:_\-]+", "", key).strip()

_CATEGORY_WEIGHT = {
    "model_doc": 9,
    "api_reference": 8,
    "changelog": 7,
    "github_release": 6,
    "pricing": 5,
    "documentation": 4,
    "blog": 3,
    "legal": 2,
    "github": 2,
    "website": 1,
}

# Authority order when the same fact appears in several documents.
_AUTHORITY_ORDER = {
    "model_doc": 0,
    "api_reference": 1,
    "changelog": 2,
    "documentation": 3,
    "pricing": 4,
    "blog": 5,
    "github": 6,
    "github_release": 7,
    "legal": 8,
    "website": 9,
}
_PRICING_CATEGORY_ORDER = {
    "pricing": 0,
    "model_doc": 1,
    "api_reference": 2,
    "documentation": 3,
}
_PRICING_CATEGORIES = tuple(_PRICING_CATEGORY_ORDER)
_EXAMPLE_CATEGORY_ORDER = {
    "api_reference": 0,
    "documentation": 1,
    "model_doc": 2,
    "blog": 3,
    "github": 4,
    "github_release": 5,
    "changelog": 6,
    "pricing": 7,
    "legal": 8,
    "website": 9,
}

_DEPRECATION_SQL_PATTERNS = (
    "%deprecat%",
    "%sunset%",
    "%shut down%",
    "%shutdown%",
    "%discontinu%",
    "%end of life%",
    "%no longer supported%",
    "%retired%",
    "%replaced by%",
    "%migrate to%",
    "%migration guide%",
)

_PRICING_SQL_PATTERNS = (
    "%rate limit%",
    "%₹%",
    "%per 1k%",
    "%per 1m%",
    "%per 1,000%",
    "%per token%",
    "%per character%",
    "%requests per%",
    "%rpm%",
    "%concurrent%",
    "%credits%",
    "%input limits%",
    "%max input%",
    "%context window%",
    "%usd%",
    "%inr%",
)

_ERROR_CODE_DEFS: dict[int, dict] = {
    401: {
        "title": "Unauthorized",
        "cause": (
            "The request is missing an API key, or the key sent in the "
            "api-subscription-key header is invalid or inactive."
        ),
        "fix": (
            "Check that the api-subscription-key header is present and contains a valid, "
            "active key. Do not retry until the key is corrected."
        ),
        "retryable": False,
        "python_code": (
            "import httpx\n\n"
            "response = httpx.post(\n"
            "    \"https://api.sarvam.ai/v2/chat/completions\",\n"
            "    headers={\"api-subscription-key\": \"YOUR_API_KEY\"},\n"
            "    json={\n"
            "        \"model\": \"sarvam-105b\",\n"
            "        \"messages\": [{\"role\": \"user\", \"content\": \"Hello\"}],\n"
            "    },\n"
            "    timeout=60,\n"
            ")\n"
            "if response.status_code == 401:\n"
            "    raise SystemExit(\"401 Unauthorized: check the api-subscription-key header.\")\n"
        ),
        "javascript_code": (
            "const response = await fetch(\"https://api.sarvam.ai/v2/chat/completions\", {\n"
            "  method: \"POST\",\n"
            "  headers: {\n"
            "    \"api-subscription-key\": \"YOUR_API_KEY\",\n"
            "    \"Content-Type\": \"application/json\",\n"
            "  },\n"
            "  body: JSON.stringify({\n"
            "    model: \"sarvam-105b\",\n"
            "    messages: [{ role: \"user\", content: \"Hello\" }],\n"
            "  }),\n"
            "});\n"
            "if (response.status === 401) {\n"
            "  throw new Error(\"401 Unauthorized: check the api-subscription-key header.\");\n"
            "}\n"
        ),
    },
    403: {
        "title": "Forbidden",
        "cause": (
            "The API key is recognised but does not have permission for this endpoint, "
            "model or subscription, or the key is not valid for the requested resource."
        ),
        "fix": (
            "Verify the key's subscription and endpoint access in the Sarvam dashboard, "
            "and confirm the model ID and endpoint are enabled for that key. Do not retry "
            "until access is fixed."
        ),
        "retryable": False,
        "python_code": (
            "import httpx\n\n"
            "response = httpx.post(\n"
            "    \"https://api.sarvam.ai/v2/chat/completions\",\n"
            "    headers={\"api-subscription-key\": \"YOUR_API_KEY\"},\n"
            "    json={\n"
            "        \"model\": \"sarvam-105b\",\n"
            "        \"messages\": [{\"role\": \"user\", \"content\": \"Hello\"}],\n"
            "    },\n"
            "    timeout=60,\n"
            ")\n"
            "if response.status_code == 403:\n"
            "    raise SystemExit(\"403 Forbidden: check key permissions and endpoint access.\")\n"
        ),
        "javascript_code": (
            "const response = await fetch(\"https://api.sarvam.ai/v2/chat/completions\", {\n"
            "  method: \"POST\",\n"
            "  headers: {\n"
            "    \"api-subscription-key\": \"YOUR_API_KEY\",\n"
            "    \"Content-Type\": \"application/json\",\n"
            "  },\n"
            "  body: JSON.stringify({\n"
            "    model: \"sarvam-105b\",\n"
            "    messages: [{ role: \"user\", content: \"Hello\" }],\n"
            "  }),\n"
            "});\n"
            "if (response.status === 403) {\n"
            "  throw new Error(\"403 Forbidden: check key permissions and endpoint access.\");\n"
            "}\n"
        ),
    },
    429: {
        "title": "Too Many Requests",
        "cause": (
            "The request exceeded the rate limit or quota for the API key. The response "
            "may include a Retry-After header with the number of seconds to wait."
        ),
        "fix": (
            "Back off and retry after the Retry-After delay (or exponential backoff), "
            "reduce concurrency, and check the documented rate limits for your plan."
        ),
        "retryable": True,
        "python_code": (
            "import time\n\n"
            "import httpx\n\n"
            "def post_with_retry(url: str, *, headers: dict, payload: dict, max_attempts: int = 4) -> httpx.Response:\n"
            "    response = httpx.Response(429)\n"
            "    for attempt in range(max_attempts):\n"
            "        response = httpx.post(url, headers=headers, json=payload, timeout=60)\n"
            "        if response.status_code != 429:\n"
            "            return response\n"
            "        retry_after = response.headers.get(\"Retry-After\")\n"
            "        delay = float(retry_after) if retry_after and retry_after.isdigit() else 2 ** attempt\n"
            "        time.sleep(min(delay, 30))\n"
            "    return response\n"
        ),
        "javascript_code": (
            "async function postWithRetry(url, options, maxAttempts = 4) {\n"
            "  let response;\n"
            "  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {\n"
            "    response = await fetch(url, options);\n"
            "    if (response.status !== 429) return response;\n"
            "    const retryAfter = Number(response.headers.get(\"Retry-After\"));\n"
            "    const delayMs =\n"
            "      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 1000;\n"
            "    await new Promise((resolve) => setTimeout(resolve, Math.min(delayMs, 30000)));\n"
            "  }\n"
            "  return response;\n"
            "}\n"
        ),
    },
}


def _aware(value: datetime | None) -> datetime | None:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _last_verified(version: DocumentVersion) -> datetime | None:
    return _aware(version.indexed_at or version.last_changed_at)


def _product_for_url(url: str) -> str:
    parts = [part for part in urlparse(url).path.strip("/").split("/") if part]
    if len(parts) >= 3 and parts[0] == "api-reference":
        return parts[1]
    if len(parts) >= 4 and parts[0] == "api" and parts[1] == "api-guides-tutorials":
        return parts[2]
    if len(parts) >= 3 and parts[0] == "api" and parts[1] == "token-factory":
        return parts[2]
    return parts[1] if len(parts) >= 2 else (parts[0] if parts else "")


async def _current_rows(
    db: AsyncSession,
    *filters,
    limit: int | None = None,
    order_by: tuple | None = None,
) -> list[tuple[DocumentVersion, Document, Source]]:
    stmt = (
        select(DocumentVersion, Document, Source)
        .join(Document, Document.id == DocumentVersion.document_id)
        .join(Source, Source.id == Document.source_id)
        .where(Document.current_version_id == DocumentVersion.id, *filters)
    )
    if order_by is not None:
        stmt = stmt.order_by(*order_by)
    else:
        stmt = stmt.order_by(DocumentVersion.last_changed_at.desc())
    if limit:
        stmt = stmt.limit(limit)
    return list((await db.execute(stmt)).all())


# --- Stats ---


async def get_stats(db: AsyncSession) -> StatsOut:
    documents_total = (await db.execute(select(func.count()).select_from(Document))).scalar() or 0
    sources_total = (await db.execute(select(func.count()).select_from(Source))).scalar() or 0
    sources_active = (
        await db.execute(select(func.count()).select_from(Source).where(Source.is_active.is_(True)))
    ).scalar() or 0
    models_total = (await browse.list_models(db, 1, 1)).meta.total
    apis_total = (await browse.list_apis(db, 1, 1)).meta.total
    updates_total = (
        await db.execute(
            select(func.count())
            .select_from(Document)
            .join(DocumentVersion, DocumentVersion.id == Document.current_version_id)
            .where(Document.category != "website")
        )
    ).scalar() or 0
    changes_total = (
        await db.execute(
            select(func.count())
            .select_from(ChangeEvent)
            .join(Document, Document.id == ChangeEvent.document_id)
            .where(Document.category != "website")
        )
    ).scalar() or 0
    examples_total = len(await _cached_examples(db))
    pricing_entries = await _cached_pricing(db)
    pricing_total = sum(1 for entry in pricing_entries if entry.kind == "price")
    rate_limit_total = sum(1 for entry in pricing_entries if entry.kind == "rate_limit")
    limit_total = sum(1 for entry in pricing_entries if entry.kind == "limit")
    job_rows = (
        await db.execute(select(IngestionJob.status, func.count()).group_by(IngestionJob.status))
    ).all()
    return StatsOut(
        documents_total=documents_total,
        sources_total=sources_total,
        sources_active=sources_active,
        models_total=models_total,
        apis_total=apis_total,
        updates_total=updates_total,
        changes_total=changes_total,
        examples_total=examples_total,
        pricing_total=pricing_total,
        rate_limit_total=rate_limit_total,
        limit_total=limit_total,
        last_successful_sync_at=await last_successful_sync_at(db),
        ingestion_job_counts={str(status): count for status, count in job_rows},
        generated_at=datetime.now(timezone.utc),
    )


# --- Weekly digest ---


def parse_week(week: str | None) -> tuple[str, datetime, datetime]:
    """Return (label, start, end) for an ISO week (default: current UTC week)."""
    if not week or week == "current":
        today = datetime.now(timezone.utc).date()
        iso = today.isocalendar()
        year, week_number = iso[0], iso[1]
    else:
        match = _WEEK_RE.match(week.strip())
        if not match:
            raise ValueError("week must be formatted as YYYY-Www")
        year, week_number = int(match.group(1)), int(match.group(2))
    try:
        monday = date.fromisocalendar(year, week_number, 1)
    except ValueError as exc:
        raise ValueError("week is not a valid ISO week") from exc
    start = datetime(monday.year, monday.month, monday.day, tzinfo=timezone.utc)
    return f"{year}-W{week_number:02d}", start, start + timedelta(days=7)


async def get_digest(db: AsyncSession, week: str | None) -> DigestOut:
    label, start, end = parse_week(week)
    effective = func.coalesce(DocumentVersion.publication_date, DocumentVersion.last_changed_at)

    version_rows = (
        await db.execute(
            select(DocumentVersion, Document, Source)
            .join(Document, Document.id == DocumentVersion.document_id)
            .join(Source, Source.id == Document.source_id)
            .where(
                Document.current_version_id == DocumentVersion.id,
                Document.category != "website",
                effective >= start,
                effective < end,
            )
            .order_by(effective.desc())
        )
    ).all()

    change_rows = (
        await db.execute(
            select(ChangeEvent, Document, Source, DocumentVersion)
            .join(Document, Document.id == ChangeEvent.document_id)
            .join(Source, Source.id == Document.source_id)
            .join(DocumentVersion, DocumentVersion.id == ChangeEvent.new_version_id)
            .where(
                Document.category != "website",
                ChangeEvent.detected_at >= start,
                ChangeEvent.detected_at < end,
            )
            .order_by(ChangeEvent.detected_at.desc())
        )
    ).all()

    items: dict[str, DigestItem] = {}
    for event, document, source, new_version in change_rows:
        items[document.id] = DigestItem(
            id=f"c:{event.id}",
            kind="changed",
            title=document.title or document.canonical_url,
            category=document.category,
            source_title=source.title or source.domain,
            url=document.canonical_url,
            summary=event.change_summary,
            summary_kind=event.summary_kind,
            detected_at=_aware(event.detected_at) or datetime.now(timezone.utc),
            publication_date=_aware(new_version.publication_date),
        )
    for version, document, source in version_rows:
        if document.id in items:
            continue
        items[document.id] = DigestItem(
            id=f"v:{version.id}",
            kind="changed" if version.version_number > 1 else "new",
            title=document.title or version.summary or document.canonical_url,
            category=document.category,
            source_title=source.title or source.domain,
            url=document.canonical_url,
            summary=version.summary,
            summary_kind=version.summary_kind,
            detected_at=_aware(version.last_changed_at) or datetime.now(timezone.utc),
            publication_date=_aware(version.publication_date),
        )

    all_items = list(items.values())

    def rank(item: DigestItem) -> tuple[int, float]:
        timestamp = item.publication_date or item.detected_at
        return (-_CATEGORY_WEIGHT.get(item.category, 1), -timestamp.timestamp())

    ranked = sorted(all_items, key=rank)
    by_category = Counter(item.category for item in all_items)
    source_counts = Counter(item.source_title for item in all_items)
    return DigestOut(
        week=label,
        week_start=start,
        week_end=end,
        top_changes=ranked[:10],
        new_count=sum(1 for item in all_items if item.kind == "new"),
        changed_count=sum(1 for item in all_items if item.kind == "changed"),
        by_category=dict(by_category.most_common()),
        top_sources=[
            DigestSourceCount(source_title=title, count=count)
            for title, count in source_counts.most_common(5)
        ],
        share_path=f"/digest?week={label}",
        generated_at=datetime.now(timezone.utc),
    )


# --- Deprecation migration guides ---


async def _all_deprecations(db: AsyncSession) -> list[DeprecationGuide]:
    filters = [
        Document.category.in_(
            ("model_doc", "api_reference", "changelog", "documentation", "pricing", "blog")
        ),
        or_(*[DocumentVersion.content.ilike(pattern) for pattern in _DEPRECATION_SQL_PATTERNS]),
    ]
    rows = await _current_rows(db, *filters, limit=400)
    catalogue_ids = await browse.model_catalogue_ids(db)
    guides: list[DeprecationGuide] = []
    for version, document, source in rows:
        if _is_legal_like(document):
            continue
        extracted = extract_deprecations(
            version.content,
            title=document.title or document.canonical_url,
            url=document.canonical_url,
            category=document.category,
            model_ids=catalogue_ids,
        )
        for item in extracted:
            deprecated_item = clean_deprecated_item(item.deprecated_item)
            if not deprecated_item:
                continue
            summary = clean_card_text(item.summary)
            if is_legal_or_eula(summary):
                summary = ""
            replacement = clean_card_text(item.replacement) if item.replacement else None
            if replacement and is_legal_or_eula(replacement):
                replacement = None
            source_title = source.title or source.domain
            verified_at = _last_verified(version)
            guides.append(
                DeprecationGuide(
                    id=f"{document.id}:{len(guides)}",
                    deprecated_item=deprecated_item,
                    kind=item.kind,
                    deprecated_date=item.deprecated_date,
                    shutdown_date=item.shutdown_date,
                    replacement=replacement,
                    summary=summary,
                    code_changes=[
                        CodeChange(language=language, code=code)
                        for language, code in item.code_changes
                    ],
                    source_title=source_title,
                    url=document.canonical_url,
                    sources=[
                        DeprecationSource(
                            source_title=source_title,
                            url=document.canonical_url,
                            last_verified_at=verified_at,
                        )
                    ],
                    category=document.category,
                    document_id=document.id,
                    version_id=version.id,
                    last_verified_at=verified_at,
                )
            )
    # Prefer authoritative categories, then the freshest verification, and
    # collapse the same notice repeated across documents.
    guides.sort(
        key=lambda guide: (
            _AUTHORITY_ORDER.get(guide.category, 99),
            -(guide.last_verified_at.timestamp() if guide.last_verified_at else 0),
        )
    )
    deduped: list[DeprecationGuide] = []
    by_key: dict[str, DeprecationGuide] = {}
    for guide in guides:
        # One card per deprecated item: merge every migration notice for the
        # same model/API instead of repeating it across documents.
        key = _deprecation_key(guide.deprecated_item)
        existing = by_key.get(key)
        if existing is not None:
            if existing.deprecated_date is None and guide.deprecated_date is not None:
                existing.deprecated_date = guide.deprecated_date
            if existing.shutdown_date is None and guide.shutdown_date is not None:
                existing.shutdown_date = guide.shutdown_date
            if not existing.replacement and guide.replacement:
                existing.replacement = guide.replacement
            if guide.summary and len(guide.summary) > len(existing.summary):
                existing.summary = guide.summary
            if not existing.code_changes and guide.code_changes:
                existing.code_changes = guide.code_changes
            known_urls = {source.url for source in existing.sources}
            for source in guide.sources:
                if source.url not in known_urls:
                    existing.sources.append(source)
                    known_urls.add(source.url)
            continue
        by_key[key] = guide
        deduped.append(guide)
    for index, guide in enumerate(deduped):
        guide.id = f"{guide.document_id}:{index}"
    deduped.sort(
        key=lambda guide: (
            guide.shutdown_date is None,
            guide.shutdown_date or date.max,
            -(guide.last_verified_at.timestamp() if guide.last_verified_at else 0),
        )
    )
    return deduped


async def _cached_deprecations(db: AsyncSession) -> list[DeprecationGuide]:
    return await cached(
        "insights:deprecations:all",
        settings.browse_cache_ttl_seconds,
        lambda: _all_deprecations(db),
    )


async def list_deprecations(
    db: AsyncSession,
    page: int,
    per_page: int,
    q: str | None = None,
) -> DeprecationPage:
    guides = await _cached_deprecations(db)
    if q and q.strip():
        needle = q.strip().lower()
        guides = [
            guide
            for guide in guides
            if needle
            in f"{guide.deprecated_item} {guide.replacement or ''} {guide.summary} {guide.source_title}".lower()
        ]
    total = len(guides)
    start = (page - 1) * per_page
    return DeprecationPage(
        items=guides[start : start + per_page],
        meta=PageMeta(page=page, per_page=per_page, total=total),
    )


# --- Pricing and rate limits ---

_PRICING_KIND_ORDER = {"price": 0, "rate_limit": 1, "limit": 2}


def _pricing_entry_has_value(entry: PricingEntry) -> bool:
    if entry.kind == "rate_limit":
        return has_rate_limit_value(entry.value_text)
    if entry.kind == "limit":
        return has_limit_value(entry.value_text)
    return has_price_value(entry.value_text)


async def _all_pricing_entries(db: AsyncSession) -> list[PricingEntry]:
    filters = [
        Document.category.in_(_PRICING_CATEGORIES),
        or_(
            Document.category == "pricing",
            *[DocumentVersion.content.ilike(pattern) for pattern in _PRICING_SQL_PATTERNS],
        ),
    ]
    rows = await _current_rows(
        db,
        *filters,
        limit=1000,
        order_by=(Document.category, Document.canonical_url, Document.id),
    )
    entries: list[PricingEntry] = []
    for version, document, source in rows:
        if _is_legal_like(document):
            continue
        for index, item in enumerate(
            extract_pricing_entries(
                version.content, title=document.title or document.canonical_url
            )
        ):
            label = clean_card_text(item.label)
            value_text = clean_card_text(item.value_text)
            cells = [clean_card_text(cell) for cell in item.cells]
            cells = [cell for cell in cells if cell]
            group = clean_card_text(item.model) or label
            row_item = canonical_pricing_item(item.item or label)
            if not value_text or is_legal_or_eula(value_text) or is_legal_or_eula(label):
                continue
            if _GENERIC_PRICING_LABEL_RE.match(label.strip()):
                continue
            if len(value_text.split()) > 30:
                continue
            entry = PricingEntry(
                id=f"{document.id}:{index}",
                kind=item.kind,
                group=title_case_heading(group or label or source.title or source.domain),
                model=group,
                item=row_item,
                label=label,
                value_text=value_text,
                value_part=clean_card_text(item.value_part) or value_text,
                cells=cells,
                source_title=source.title or source.domain,
                url=document.canonical_url,
                category=document.category,
                document_id=document.id,
                version_id=version.id,
                last_verified_at=_last_verified(version),
            )
            if not _pricing_entry_has_value(entry):
                continue
            if item.kind == "rate_limit" and not entry.group:
                entry.group = "Rate Limits"
            if item.kind == "limit" and not entry.group:
                entry.group = "Input Limits"
            entries.append(entry)
    # Prefer the pricing page over a model/API page, then the latest verified
    # copy, and dedupe the same row repeated across documents.
    entries.sort(
        key=lambda entry: (
            _PRICING_CATEGORY_ORDER.get(entry.category, 99),
            -(entry.last_verified_at.timestamp() if entry.last_verified_at else 0),
            entry.group.lower(),
            entry.item.lower(),
            entry.value_text.lower(),
            entry.source_title.lower(),
            entry.url,
            entry.document_id,
        )
    )
    deduped: list[PricingEntry] = []
    seen: set[tuple[str, str, str]] = set()
    by_group_item: dict[tuple[str, str], PricingEntry] = {}
    for entry in entries:
        if is_legal_or_eula(entry.value_text) or is_legal_or_eula(entry.label):
            continue
        if not _pricing_entry_has_value(entry):
            continue
        if entry.value_part:
            value_part = entry.value_part
        elif len(entry.cells) >= 3:
            value_part = " · ".join(entry.cells[2:])
        elif len(entry.cells) == 2:
            value_part = entry.cells[1]
        else:
            value_part = entry.value_text
            stripped = re.sub(
                rf"^{re.escape(entry.model)}\s*[·:\-]?\s*",
                "",
                entry.value_text,
                flags=re.IGNORECASE,
            ).strip()
            if stripped:
                value_part = stripped
        key = (
            normalise_for_dedupe(entry.group or entry.model or entry.label),
            normalise_for_dedupe(entry.item or entry.label),
            normalise_for_dedupe(value_part),
        )
        if not all(key) or key in seen:
            continue
        seen.add(key)
        group_item_key = (key[0], key[1])
        existing = by_group_item.get(group_item_key)
        if existing is not None and entry.item.lower() == "input limits":
            # Merge Input limits / Max input length rows into one card.
            if normalise_for_dedupe(value_part) not in normalise_for_dedupe(
                existing.value_text
            ):
                existing.value_text = f"{existing.value_text} · {value_part}"[:400]
            for cell in entry.cells:
                if cell not in existing.cells:
                    existing.cells.append(cell)
            continue
        by_group_item[group_item_key] = entry
        deduped.append(entry)
    for index, entry in enumerate(deduped):
        entry.id = f"{entry.document_id}:{index}"
    deduped.sort(
        key=lambda entry: (
            _PRICING_KIND_ORDER.get(entry.kind, 99),
            entry.group.lower(),
            entry.item.lower(),
            entry.value_text.lower(),
            entry.source_title.lower(),
            entry.url,
            entry.document_id,
            entry.id,
        )
    )
    return deduped


async def _cached_pricing(db: AsyncSession) -> list[PricingEntry]:
    return await cached(
        "insights:pricing:v2:all",
        settings.browse_cache_ttl_seconds,
        lambda: _all_pricing_entries(db),
    )


async def list_pricing(
    db: AsyncSession,
    page: int,
    per_page: int,
    q: str | None = None,
    kind: str | None = None,
) -> PricingPage:
    all_entries = await _cached_pricing(db)
    entries = all_entries
    if kind and kind != "all":
        entries = [entry for entry in entries if entry.kind == kind]
    if q and q.strip():
        needle = q.strip().lower()
        entries = [
            entry
            for entry in entries
            if needle
            in f"{entry.group} {entry.label} {entry.item} {entry.value_text} {entry.source_title}".lower()
        ]
    total = len(entries)
    # Group by model/API and paginate by group so a group is never split.
    groups_map: dict[str, list[PricingEntry]] = {}
    for entry in entries:
        groups_map.setdefault(entry.group or entry.label or "Other", []).append(entry)
    group_labels = sorted(groups_map, key=lambda label: label.lower())
    total_groups = len(group_labels)
    start = (page - 1) * per_page
    page_labels = group_labels[start : start + per_page]
    groups = [PricingGroup(group=label, items=groups_map[label]) for label in page_labels]
    page_items = [entry for group in groups for entry in group.items]
    verified = [entry.last_verified_at for entry in entries if entry.last_verified_at]
    summary = PricingSummary(
        total_entries=len(all_entries),
        price_total=sum(1 for entry in all_entries if entry.kind == "price"),
        rate_limit_total=sum(1 for entry in all_entries if entry.kind == "rate_limit"),
        limit_total=sum(1 for entry in all_entries if entry.kind == "limit"),
        sources_count=len({entry.document_id for entry in entries}),
        last_verified_at=max(verified) if verified else None,
        last_successful_sync_at=await last_successful_sync_at(db),
    )
    return PricingPage(
        items=page_items,
        groups=groups,
        meta=PricingPageMeta(
            page=page, per_page=per_page, total=total, total_groups=total_groups
        ),
        summary=summary,
    )


# --- Error codes ---


async def _error_code_sources(db: AsyncSession) -> dict[int, list[ErrorSourceSnippet]]:
    filters = [
        Document.category != "website",
        or_(*[DocumentVersion.content.ilike(f"%{code}%") for code in _ERROR_CODE_DEFS]),
    ]
    rows = await _current_rows(db, *filters, limit=120)
    sources: dict[int, list[ErrorSourceSnippet]] = {code: [] for code in _ERROR_CODE_DEFS}
    seen: dict[int, set[str]] = {code: set() for code in _ERROR_CODE_DEFS}
    for version, document, source in rows:
        if _is_legal_like(document) or not _is_error_code_source(document):
            continue
        for code in _ERROR_CODE_DEFS:
            snippets = extract_error_code_snippets(version.content, code)
            for snippet in snippets:
                key = normalise_for_dedupe(snippet)
                if not key or key in seen[code]:
                    continue
                seen[code].add(key)
                sources[code].append(
                    ErrorSourceSnippet(
                        source_title=source.title or source.domain,
                        url=document.canonical_url,
                        snippet=snippet,
                        last_verified_at=_last_verified(version),
                    )
                )
                break
    for code, items in sources.items():
        # Prefer snippets that show the official api-subscription-key header so
        # older X-API-Key mentions do not contradict the curated guidance.
        items.sort(
            key=lambda item: (
                0 if "api-subscription-key" in item.snippet.lower() else 1,
                -(item.last_verified_at.timestamp() if item.last_verified_at else 0),
            )
        )
        sources[code] = items[:5]
    return sources


def _error_code_out(code: int, sources: list[ErrorSourceSnippet]) -> ErrorCodeOut:
    definition = _ERROR_CODE_DEFS[code]
    verified = [source.last_verified_at for source in sources if source.last_verified_at]
    return ErrorCodeOut(
        code=code,
        title=definition["title"],
        cause=definition["cause"],
        fix=definition["fix"],
        retryable=definition["retryable"],
        python_code=definition["python_code"],
        javascript_code=definition["javascript_code"],
        sources=sources,
        last_verified_at=max(verified) if verified else None,
    )


async def list_error_codes(db: AsyncSession) -> ErrorCodePage:
    sources = await _error_code_sources(db)
    codes = sorted(_ERROR_CODE_DEFS)
    return ErrorCodePage(
        items=[_error_code_out(code, sources.get(code, [])) for code in codes],
        codes=codes,
    )


async def get_error_code(db: AsyncSession, code: int) -> ErrorCodeOut | None:
    if code not in _ERROR_CODE_DEFS:
        return None
    sources = await _error_code_sources(db)
    return _error_code_out(code, sources.get(code, []))


# --- Cookbook / examples ---


async def _all_examples(db: AsyncSession) -> list[ExampleOut]:
    filters = [
        Document.category != "website",
        or_(
            Document.canonical_url.ilike("%/api-reference/%"),
            Document.canonical_url.ilike("%/api/api-guides-tutorials/%"),
            DocumentVersion.content.ilike("%```python%"),
            DocumentVersion.content.ilike("%```javascript%"),
            DocumentVersion.content.ilike("%```bash%"),
        ),
    ]
    rows = await _current_rows(db, *filters, limit=400)
    examples: list[ExampleOut] = []
    for version, document, source in rows:
        if _is_legal_like(document):
            continue
        doc_title = document.title or document.canonical_url
        product = canonical_product(document.canonical_url, doc_title, version.content)
        indexed_at = _last_verified(version)
        for index, item in enumerate(extract_examples(version.content)):
            heading = item.heading
            if item.model:
                if heading and item.model.lower() not in heading.lower():
                    heading = f"{heading} ({item.model})"
                elif not heading:
                    heading = item.model
            examples.append(
                ExampleOut(
                    id=f"{document.id}:{index}",
                    language=item.language,
                    code=item.code,
                    heading=heading,
                    model=item.model,
                    doc_title=doc_title,
                    url=document.canonical_url,
                    sources=[
                        ExampleSource(
                            doc_title=doc_title,
                            url=document.canonical_url,
                            indexed_at=indexed_at,
                        )
                    ],
                    product=product,
                    category=document.category,
                    document_id=document.id,
                    indexed_at=indexed_at,
                )
            )
    # Prefer API reference pages, then the freshest copy, and show the same
    # snippet once even when several pages repeat it, merging every source page.
    examples.sort(
        key=lambda example: (
            _EXAMPLE_CATEGORY_ORDER.get(example.category, 99),
            -(example.indexed_at.timestamp() if example.indexed_at else 0),
            example.doc_title.lower(),
            example.url,
        )
    )
    deduped: list[ExampleOut] = []
    by_key: dict[tuple[str, str, str], ExampleOut] = {}
    for example in examples:
        code_key = normalise_code(example.code)
        fingerprint = code_fingerprint(example.code)
        key = (example.language, fingerprint or code_key, (example.model or "").lower())
        if not key[1]:
            continue
        existing = by_key.get(key)
        if existing is not None:
            known_urls = {source.url for source in existing.sources}
            for source in example.sources:
                if source.url not in known_urls:
                    existing.sources.append(source)
                    known_urls.add(source.url)
            continue
        by_key[key] = example
        deduped.append(example)
    for index, example in enumerate(deduped):
        example.id = f"{example.document_id}:{index}"
    deduped.sort(
        key=lambda example: (
            -(example.indexed_at.timestamp() if example.indexed_at else 0),
            example.doc_title.lower(),
            example.url,
        )
    )
    return deduped


async def _cached_examples(db: AsyncSession) -> list[ExampleOut]:
    return await cached(
        "insights:examples:all",
        settings.browse_cache_ttl_seconds,
        lambda: _all_examples(db),
    )


async def list_examples(
    db: AsyncSession,
    page: int,
    per_page: int,
    q: str | None = None,
    language: str | None = None,
    product: str | None = None,
) -> ExamplePage:
    all_examples = await _cached_examples(db)
    languages = [
        value
        for value in ("python", "javascript", "bash")
        if any(example.language == value for example in all_examples)
    ]
    products = sorted({example.product for example in all_examples if example.product})
    language_counts = Counter(example.language for example in all_examples)
    product_counts = Counter(example.product for example in all_examples if example.product)
    facets = ExampleFacets(
        languages=languages,
        products=products,
        language_counts=dict(language_counts),
        product_counts=dict(product_counts),
    )

    items = all_examples
    if q and q.strip():
        needle = q.strip().lower()
        items = [
            example
            for example in items
            if needle
            in f"{example.code} {example.heading or ''} {example.doc_title} {example.product}".lower()
        ]
    if language and language != "all":
        items = [example for example in items if example.language == language]
    if product and product != "all":
        items = [example for example in items if example.product == product]
    total = len(items)
    source_urls: set[str] = set()
    for example in items:
        source_urls.add(example.url)
        for source in example.sources:
            source_urls.add(source.url)
    pages_count = len(source_urls)
    start = (page - 1) * per_page
    return ExamplePage(
        items=items[start : start + per_page],
        meta=PageMeta(page=page, per_page=per_page, total=total),
        facets=facets,
        pages_count=pages_count,
    )


# --- Model comparison ---


def _guide_matches_model(guide: DeprecationGuide, model_id: str, name: str) -> bool:
    """Only a model-level deprecation guide naming this model marks it deprecated."""
    return deprecation_matches_model(
        guide.deprecated_item, guide.summary, guide.kind, model_id, name
    )


async def compare_models(db: AsyncSession, ids: list[str]) -> ModelCompareOut:
    models_page = await browse.list_models(db, 1, 1000)
    models = {model.model_id.lower(): model for model in models_page.items}
    pricing = await _cached_pricing(db)
    deprecations = await _cached_deprecations(db)
    items: list[ModelCompareEntry] = []
    missing: list[str] = []
    for raw in ids:
        key = raw.strip().lower()
        model = models.get(key)
        if model is None:
            missing.append(raw)
            items.append(
                ModelCompareEntry(
                    model_id=raw,
                    name=raw,
                    found=False,
                    status="unknown",
                    status_note="No indexed model documentation found for this id.",
                )
            )
            continue
        needles = {model.model_id.lower(), model.name.lower()}

        def _lines(kind: str) -> list[str]:
            lines: list[str] = []
            for entry in pricing:
                if entry.kind != kind:
                    continue
                if not any(
                    needle in f"{entry.label} {entry.value_text}".lower() for needle in needles
                ):
                    continue
                raw = " · ".join(entry.cells) if entry.cells else entry.value_text
                cleaned = clean_card_text(raw)
                if not cleaned or is_legal_or_eula(cleaned):
                    continue
                if _GENERIC_PRICING_LABEL_RE.match(cleaned.strip()):
                    continue
                if len(cleaned.split()) > 40:
                    continue
                if len(cleaned) > 220:
                    cleaned = cleaned[:217].rstrip() + "…"
                lines.append(cleaned)
            return list(dict.fromkeys(lines))[:5]

        price_lines = _lines("price")
        rate_lines = _lines("rate_limit")
        is_deprecated = bool(model.is_deprecated)
        deprecation = next(
            (
                guide
                for guide in deprecations
                if _guide_matches_model(guide, model.model_id, model.name)
            ),
            None,
        )
        items.append(
            ModelCompareEntry(
                model_id=model.model_id,
                name=model.name,
                found=True,
                modalities=model.modalities,
                context_window=model.context_window,
                documented_languages=model.documented_languages,
                pricing=price_lines,
                rate_limits=rate_lines,
                status="deprecated" if is_deprecated else "active",
                is_deprecated=is_deprecated,
                status_note=deprecation.summary if deprecation else None,
                status_url=deprecation.url if deprecation else None,
                status_source_title=deprecation.source_title if deprecation else None,
                url=model.url,
                indexed_at=model.indexed_at,
                last_changed_at=model.last_changed_at,
            )
        )
    # A line that appears for two or more models is a generic page note, not a
    # model-specific fact: drop it from every column so the table stays clean.
    line_counts: Counter[str] = Counter()
    for item in items:
        for line in [*item.pricing, *item.rate_limits]:
            line_counts[_dedupe_text(line)] += 1
    for item in items:
        item.pricing = [line for line in item.pricing if line_counts[_dedupe_text(line)] == 1]
        item.rate_limits = [
            line for line in item.rate_limits if line_counts[_dedupe_text(line)] == 1
        ]
    return ModelCompareOut(items=items, missing_ids=missing)


# --- Shared answers ---


async def create_shared_answer(db: AsyncSession, payload: SharedAnswerCreate) -> SharedAnswer:
    row = SharedAnswer(
        question=payload.question.strip(),
        answer=payload.answer,
        response_language=payload.response_language,
        detected_language=payload.detected_language,
        citations=payload.citations,
        related_documents=payload.related_documents,
        retrieval_metadata=payload.retrieval_metadata,
        provider_used=payload.provider_used,
    )
    db.add(row)
    await db.flush()
    return row


async def get_shared_answer(db: AsyncSession, answer_id: str) -> SharedAnswer | None:
    return await db.get(SharedAnswer, answer_id)


# --- Feedback analytics ---


async def feedback_analytics(db: AsyncSession) -> FeedbackAnalytics:
    rows = (await db.execute(select(Feedback.feedback_type, Feedback.created_at))).all()
    by_type: dict[str, int] = {}
    daily: dict[str, dict[str, int]] = {}
    for feedback_type, created_at in rows:
        by_type[feedback_type] = by_type.get(feedback_type, 0) + 1
        day = _aware(created_at).date().isoformat() if created_at else "unknown"
        bucket = daily.setdefault(day, {"helpful": 0, "not_helpful": 0, "issue": 0})
        if feedback_type in bucket:
            bucket[feedback_type] += 1
    helpful = by_type.get("helpful", 0)
    not_helpful = by_type.get("not_helpful", 0)
    denominator = helpful + not_helpful
    issues = (
        await db.execute(
            select(Feedback)
            .where(Feedback.feedback_type == "issue")
            .order_by(Feedback.created_at.desc())
            .limit(20)
        )
    ).scalars().all()
    return FeedbackAnalytics(
        total=len(rows),
        by_type=by_type,
        helpful_rate=round(helpful / denominator, 3) if denominator else None,
        daily=[
            FeedbackDaily(date=day, **counts)
            for day, counts in sorted(daily.items())
        ],
        recent_issues=[
            FeedbackIssue(
                question=issue.question,
                message=issue.message,
                created_at=_aware(issue.created_at) or datetime.now(timezone.utc),
                answer_reference=issue.answer_reference,
            )
            for issue in issues
        ],
    )
