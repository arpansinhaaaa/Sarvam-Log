"""Browse queries: updates feed, model explorer, API explorer, change tracker,
source explorer. Every value is derived from persisted documents/versions/
change events — no hardcoded model or pricing claims (Rules §13 UI data rules).
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from urllib.parse import urlparse

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.db.models import ChangeEvent, Document, DocumentVersion, Feedback, Source
from app.ingestion.diffing import diff_lines, non_empty_lines
from app.schemas.browse import (
    ApiEndpointDoc,
    ApiFacets,
    ApiPage,
    ChangeDetail,
    ChangeOut,
    ChangePage,
    CodeExample,
    DocumentSummary,
    FeedbackType,
    ModelFacets,
    ModelOut,
    ModelPage,
    PageMeta,
    SourceDetail,
    SourceOut,
    SourcePage,
    SourceSummary,
    UpdateKind,
    UpdateOut,
    UpdatePage,
)
from app.services.freshness import index_health, last_successful_sync_at, source_health
from app.services.insights import capability_tags_for, deprecation_matches_model, documented_model_ids

# --- Update categories (What's New filters, PRD §7.2) ---
UPDATE_FILTERS = {
    "all",
    "blog",
    "documentation",
    "api_reference",
    "model_doc",
    "pricing",
    "legal",
    "github",
    "github_release",
    "changelog",
    "website",
}

# Model documentation pages (Model Explorer data source).
_MODEL_URL_PATTERNS = [
    re.compile(r"docs\.sarvam\.ai/(?:.*/)?models/([a-z0-9.\-]+)$"),
]
# API documentation pages (API Explorer data source).
_API_URL_PATTERN = re.compile(r"docs\.sarvam\.ai/(api-reference|api/api-guides-tutorials)/.+")
_ENDPOINT_PATTERN = re.compile(r"`?(GET|POST|PUT|PATCH|DELETE)\s+(/[A-Za-z0-9_\-./{}]+)`?")
_CODE_FENCE = re.compile(r"```(\w+)?\n(.*?)```", re.DOTALL)
_LANGUAGE_CODE_RE = re.compile(r"\b([a-z]{2,3})-IN\b", re.IGNORECASE)
_LANGUAGE_SECTION_RE = re.compile(
    r"^#{1,4}\s+.*(?:language|supported languages|language support).*$",
    re.IGNORECASE | re.MULTILINE,
)
_KNOWN_LANGUAGE_PREFIXES = {
    "en", "hi", "bn", "ta", "pa", "mr", "gu", "kn", "ml", "or", "od",
    "te", "as", "ur", "ne", "kok", "ks", "sd", "sa", "sat", "mni",
    "brx", "mai", "doi",
}
_LANGUAGE_ORDER = [
    "en", "hi", "bn", "gu", "kn", "ml", "mr", "od", "or", "pa", "ta",
    "te", "as", "ur", "ne", "kok", "ks", "sd", "sa", "sat", "mni",
    "brx", "mai", "doi",
]
_CONTEXT_TOKEN_RE = re.compile(r"(\d[\d,]*)\s*(?:-|\s)?(?:token|tokens)\b", re.IGNORECASE)
_CONTEXT_SHORT_RE = re.compile(
    r"(\d+(?:\.\d+)?)\s*([kKmM])\s*(?:-|\s)?(?:token|tokens|context)",
    re.IGNORECASE,
)
_CONTEXT_WINDOW_RE = re.compile(
    r"(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?\s*(?:-|\s)?(?:token|tokens)?\s*context(?:\s+window)?",
    re.IGNORECASE,
)
_CONTEXT_BEFORE_RE = re.compile(
    r"context(?:\s+window)?[^.\n]{0,40}?(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?\s*(?:token|tokens)?",
    re.IGNORECASE,
)
_PRICING_LINE_RE = re.compile(
    r"(₹|\$|€|\bRs\.?\b|\bINR\b|\bUSD\b|\bprice\b|\bpricing\b|\bcost\b|"
    r"\bper\s+1[KkMm]\b|\bper\s+1,?000\b|\bper\s+token\b|\bper\s+character\b|\bcredits?\b)",
    re.IGNORECASE,
)
_MODALITY_ORDER = ["text", "tts", "asr", "translation", "vision", "embeddings"]


async def _page_meta(db: AsyncSession, table, page: int, per_page: int, count: int) -> PageMeta:
    return PageMeta(page=page, per_page=per_page, total=count)


async def list_sources(db: AsyncSession, page: int, per_page: int, q: str | None = None) -> SourcePage:
    # One query: the page rows, each source's document count (grouped
    # subquery) and the filtered total (window count). Previously three
    # round trips per request.
    doc_counts = (
        select(Document.source_id, func.count().label("doc_count"))
        .group_by(Document.source_id)
        .subquery()
    )
    stmt = (
        select(
            Source,
            func.coalesce(doc_counts.c.doc_count, 0).label("doc_count"),
            func.count().over().label("total"),
        )
        .outerjoin(doc_counts, doc_counts.c.source_id == Source.id)
        .order_by(Source.category, Source.url)
    )
    if q:
        stmt = stmt.where(or_(Source.title.ilike(f"%{q}%"), Source.url.ilike(f"%{q}%")))
    rows = (await db.execute(stmt.offset((page - 1) * per_page).limit(per_page))).all()
    total = rows[0].total if rows else 0
    if not rows and page > 1:
        count_stmt = select(func.count()).select_from(Source)
        if q:
            count_stmt = count_stmt.where(or_(Source.title.ilike(f"%{q}%"), Source.url.ilike(f"%{q}%")))
        total = (await db.execute(count_stmt)).scalar() or 0

    items = []
    now = datetime.now(timezone.utc)
    for source, doc_count, _total in rows:
        is_stale, is_failed = source_health(source, now)
        items.append(
            SourceOut(
                document_count=doc_count,
                **_source_kwargs(source, is_stale=is_stale, is_failed=is_failed),
            )
        )
    total_documents = (await db.execute(select(func.count()).select_from(Document))).scalar() or 0
    total_sources = (await db.execute(select(func.count()).select_from(Source))).scalar() or 0
    active_sources = (
        await db.execute(select(func.count()).select_from(Source).where(Source.is_active.is_(True)))
    ).scalar() or 0
    health = await index_health(db)
    summary = SourceSummary(
        total_documents=total_documents,
        total_sources=total_sources,
        active_sources=active_sources,
        healthy_sources=health.get("sources_healthy", 0),
        zero_document_sources=health.get("sources_zero_documents", 0),
        last_successful_sync_at=await last_successful_sync_at(db),
        stale_sources=health.get("sources_stale", 0),
        failed_sources=health.get("sources_failed", 0),
        last_job_status=health.get("last_job_status"),
        last_job_completed_at=health.get("last_job_completed_at"),
    )
    return SourcePage(
        items=items,
        meta=PageMeta(page=page, per_page=per_page, total=total),
        summary=summary,
    )


def _source_kwargs(source: Source, *, is_stale: bool = False, is_failed: bool = False) -> dict:
    return dict(
        id=source.id,
        url=source.url,
        domain=source.domain,
        title=source.title,
        category=source.category,
        source_type=source.source_type,
        reliability=source.reliability,
        is_active=source.is_active,
        check_interval_hours=source.check_interval_hours,
        last_checked_at=source.last_checked_at,
        last_successful_sync_at=source.last_successful_sync_at,
        last_failure_at=source.last_failure_at,
        is_stale=is_stale,
        is_failed=is_failed,
    )


async def get_source(db: AsyncSession, source_id: str) -> SourceDetail | None:
    source = await db.get(Source, source_id)
    if source is None:
        return None
    docs = (
        await db.execute(
            select(Document)
            .where(Document.source_id == source.id)
            .order_by(Document.updated_at.desc())
            .limit(50)
        )
    ).scalars().all()
    is_stale, is_failed = source_health(source)
    return SourceDetail(
        documents=[
            DocumentSummary(
                id=d.id,
                title=d.title,
                canonical_url=d.canonical_url,
                category=d.category,
                language=d.language,
                current_version_id=d.current_version_id,
                is_indexed=d.is_indexed,
                created_at=d.created_at,
                updated_at=d.updated_at,
            )
            for d in docs
        ],
        **_source_kwargs(source, is_stale=is_stale, is_failed=is_failed),
    )


async def list_updates(
    db: AsyncSession,
    page: int,
    per_page: int,
    category: str | None,
    q: str | None = None,
) -> UpdatePage:
    """Feed of newly published documents and detected changes (PRD §7.2)."""
    filters = []
    if category and category != "all":
        filters.append(Document.category == category)
    else:
        # Website/SEO landing pages are excluded by default so real docs,
        # changelog and blog updates surface first; the Website filter opts in.
        filters.append(Document.category != "website")
    if q and q.strip():
        term = q.strip()
        like = f"%{term}%"
        # Category values are snake_case and sometimes singular ("model_doc")
        # while people search the plural label ("model docs").
        category_term = term[:-1] if term.endswith("s") and len(term) > 3 else term
        category_like = f"%{category_term}%"
        filters.append(
            or_(
                Document.title.ilike(like),
                DocumentVersion.summary.ilike(like),
                Document.category.ilike(like),
                func.replace(Document.category, "_", " ").ilike(category_like),
                Source.title.ilike(like),
            )
        )

    base = (
        select(DocumentVersion, Document, Source, func.count().over().label("total"))
        .join(Document, Document.id == DocumentVersion.document_id)
        .join(Source, Source.id == Document.source_id)
        .where(Document.current_version_id == DocumentVersion.id, *filters)
        .order_by(
            func.coalesce(
                DocumentVersion.publication_date, DocumentVersion.last_changed_at
            ).desc()
        )
    )

    rows = (
        await db.execute(base.offset((page - 1) * per_page).limit(per_page))
    ).all()
    total = rows[0].total if rows else 0
    if not rows and page > 1:
        # One current version per document and one source per document, so the
        # joins cannot duplicate rows and the count matches the feed query.
        count_stmt = (
            select(func.count())
            .select_from(Document)
            .join(DocumentVersion, DocumentVersion.id == Document.current_version_id)
            .join(Source, Source.id == Document.source_id)
            .where(*filters)
        )
        total = (await db.execute(count_stmt)).scalar() or 0

    # Change events for the same documents, newest first, to mark kind=changed.
    change_map: dict[str, ChangeEvent] = {}
    for version, document, source, _total in rows:
        change_map[document.id] = None  # type: ignore[assignment]
    if rows:
        doc_ids = [document.id for _v, document, _s, _t in rows]
        events = (
            await db.execute(
                select(ChangeEvent)
                .where(ChangeEvent.document_id.in_(doc_ids))
                .order_by(ChangeEvent.detected_at.desc())
            )
        ).scalars().all()
        seen: set[str] = set()
        for event in events:
            if event.document_id not in seen:
                change_map[event.document_id] = event
                seen.add(event.document_id)

    items: list[UpdateOut] = []
    for version, document, source, _total in rows:
        event = change_map.get(document.id)
        is_changed = event is not None and event.new_version_id == version.id and version.version_number > 1
        items.append(
            UpdateOut(
                id=(f"c:{event.id}" if is_changed and event else f"v:{version.id}"),
                kind=UpdateKind.changed if is_changed else UpdateKind.new,
                title=document.title or version.summary or document.canonical_url,
                category=document.category,
                source_title=source.title or source.domain,
                url=document.canonical_url,
                document_id=document.id,
                version_id=version.id,
                publication_date=version.publication_date,
                detected_at=version.last_changed_at,
                summary=version.summary,
                summary_kind=version.summary_kind,
                change_event_id=event.id if is_changed and event else None,
            )
        )
    return UpdatePage(items=items, meta=PageMeta(page=page, per_page=per_page, total=total))


async def get_update(db: AsyncSession, update_id: str) -> UpdateOut | None:
    kind, _, ref_id = update_id.partition(":")
    if kind not in ("v", "c") or not ref_id:
        return None
    if kind == "v":
        version = await db.get(DocumentVersion, ref_id)
        if version is None:
            return None
        document = await db.get(Document, version.document_id)
        source = await db.get(Source, document.source_id)
        return UpdateOut(
            id=f"v:{version.id}",
            kind=UpdateKind.new,
            title=document.title,
            category=document.category,
            source_title=source.title,
            url=document.canonical_url,
            document_id=document.id,
            version_id=version.id,
            publication_date=version.publication_date,
            detected_at=version.last_changed_at,
            summary=version.summary,
            summary_kind=version.summary_kind,
        )
    event = await db.get(ChangeEvent, ref_id)
    if event is None:
        return None
    document = await db.get(Document, event.document_id)
    source = await db.get(Source, document.source_id)
    version = await db.get(DocumentVersion, event.new_version_id)
    return UpdateOut(
        id=f"c:{event.id}",
        kind=UpdateKind.changed,
        title=document.title,
        category=document.category,
        source_title=source.title,
        url=document.canonical_url,
        document_id=document.id,
        version_id=event.new_version_id,
        publication_date=version.publication_date if version else None,
        detected_at=event.detected_at,
        summary=event.change_summary,
        summary_kind=event.summary_kind,
        change_event_id=event.id,
    )


async def list_changes(
    db: AsyncSession,
    page: int,
    per_page: int,
    category: str | None = None,
    q: str | None = None,
    source: str | None = None,
) -> ChangePage:
    # One query: the page rows, both versions (aliased outer/inner joins) and
    # the total (window count). Previously three round trips per request.
    filters = []
    if category and category != "all":
        filters.append(Document.category == category)
    else:
        filters.append(Document.category != "website")
    if q and q.strip():
        like = f"%{q.strip()}%"
        filters.append(
            or_(
                Document.title.ilike(like),
                ChangeEvent.change_summary.ilike(like),
                Source.title.ilike(like),
            )
        )
    if source and source != "all":
        filters.append(or_(Source.id == source, Source.title == source))

    old_version = aliased(DocumentVersion)
    new_version = aliased(DocumentVersion)
    stmt = (
        select(
            ChangeEvent,
            Document,
            Source,
            old_version,
            new_version,
            func.count().over().label("total"),
        )
        .join(Document, Document.id == ChangeEvent.document_id)
        .join(Source, Source.id == Document.source_id)
        .outerjoin(old_version, old_version.id == ChangeEvent.old_version_id)
        .join(new_version, new_version.id == ChangeEvent.new_version_id)
        .where(*filters)
        .order_by(ChangeEvent.detected_at.desc())
    )
    rows = (await db.execute(stmt.offset((page - 1) * per_page).limit(per_page))).all()
    total = rows[0].total if rows else 0
    if not rows and page > 1:
        count_stmt = (
            select(func.count())
            .select_from(ChangeEvent)
            .join(Document, Document.id == ChangeEvent.document_id)
            .join(Source, Source.id == Document.source_id)
            .where(*filters)
        )
        total = (await db.execute(count_stmt)).scalar() or 0

    items: list[ChangeOut] = []
    for event, document, source, old_v, new_v, _total in rows:
        old_content = old_v.content if old_v else ""
        new_content = new_v.content if new_v else ""
        added_headings, removed_headings = _heading_diff(old_content, new_content)
        added_all, removed_all = diff_lines(old_content, new_content)
        items.append(
            ChangeOut(
                id=event.id,
                document_id=document.id,
                document_title=document.title,
                url=document.canonical_url,
                category=document.category,
                source_title=source.title or source.domain,
                old_version_id=event.old_version_id,
                new_version_id=event.new_version_id,
                old_version_number=old_v.version_number if old_v else None,
                new_version_number=new_v.version_number if new_v else 0,
                change_summary=event.change_summary,
                summary_kind=event.summary_kind,
                detected_at=event.detected_at,
                added_headings=added_headings,
                removed_headings=removed_headings,
                added_lines=non_empty_lines(added_all)[:5],
                removed_lines=non_empty_lines(removed_all)[:5],
                added_count=len(added_all),
                removed_count=len(removed_all),
            )
        )
    return ChangePage(items=items, meta=PageMeta(page=page, per_page=per_page, total=total))


async def get_change(db: AsyncSession, change_id: str) -> ChangeDetail | None:
    event = await db.get(ChangeEvent, change_id)
    if event is None:
        return None
    document = await db.get(Document, event.document_id)
    source = await db.get(Source, document.source_id)
    old_version = await db.get(DocumentVersion, event.old_version_id) if event.old_version_id else None
    new_version = await db.get(DocumentVersion, event.new_version_id)
    old_content = old_version.content if old_version else ""
    new_content = new_version.content if new_version else ""
    added_headings, removed_headings = _heading_diff(old_content, new_content)
    added_all, removed_all = diff_lines(old_content, new_content)
    return ChangeDetail(
        id=event.id,
        document_id=document.id,
        document_title=document.title,
        url=document.canonical_url,
        category=document.category,
        source_title=source.title or source.domain,
        old_version_id=event.old_version_id,
        new_version_id=event.new_version_id,
        old_version_number=old_version.version_number if old_version else None,
        new_version_number=new_version.version_number if new_version else 0,
        change_summary=event.change_summary,
        summary_kind=event.summary_kind,
        detected_at=event.detected_at,
        added_headings=added_headings,
        removed_headings=removed_headings,
        added_lines=non_empty_lines(added_all)[:5],
        removed_lines=non_empty_lines(removed_all)[:5],
        added_count=len(added_all),
        removed_count=len(removed_all),
        old_content_excerpt=(old_version.content[:800] if old_version else None),
        new_content_excerpt=(new_version.content[:800] if new_version else None),
    )


def _heading_diff(old: str, new: str) -> tuple[list[str], list[str]]:
    def headings(text: str) -> list[str]:
        return re.findall(r"^#{1,4}\s+(.+)$", text, re.MULTILINE)

    old_h, new_h = headings(old), headings(new)
    added = [h for h in new_h if h not in old_h][:8]
    removed = [h for h in old_h if h not in new_h][:8]
    return added, removed


def _model_id_for_url(url: str) -> str | None:
    for pattern in _MODEL_URL_PATTERNS:
        match = pattern.search(url)
        if match:
            return match.group(1)
    return None


async def model_catalogue_ids(db: AsyncSession) -> set[str]:
    """Every model id and name documented in the indexed model catalogue."""
    stmt = select(Document.canonical_url, Document.title).where(
        Document.canonical_url.ilike("%/models/%")
    )
    rows = (await db.execute(stmt)).all()
    ids: set[str] = set()
    for url, title in rows:
        model_id = _model_id_for_url(url or "")
        if model_id:
            ids.add(model_id)
        if title:
            ids.add(title)
    return ids


async def list_models(
    db: AsyncSession,
    page: int,
    per_page: int,
    q: str | None = None,
    modality: str | None = None,
    language: str | None = None,
    min_context: int | None = None,
    sort: str | None = None,
) -> ModelPage:
    """Model Explorer: derived exclusively from indexed model documentation pages."""
    stmt = (
        select(DocumentVersion, Document)
        .join(Document, Document.id == DocumentVersion.document_id)
        .where(
            Document.current_version_id == DocumentVersion.id,
            Document.canonical_url.ilike("%/models/%"),
        )
        .order_by(Document.updated_at.desc())
    )
    rows = (await db.execute(stmt)).all()

    all_rows: list[tuple[ModelOut, str]] = []
    for version, document in rows:
        model_id = _model_id_for_url(document.canonical_url)
        if model_id is None:
            continue
        all_rows.append((_version_to_model(model_id, version, document), version.content))

    # Same deprecation flag as /api/deprecations and Compare.
    from app.db.repositories import insights as insights_repo

    deprecations = await insights_repo._cached_deprecations(db)
    for item, _content in all_rows:
        item.is_deprecated = any(
            deprecation_matches_model(
                guide.deprecated_item,
                guide.summary,
                guide.kind,
                item.model_id,
                item.name,
            )
            for guide in deprecations
        )

    facets = ModelFacets(
        modalities=[
            value
            for value in _MODALITY_ORDER
            if any(value in item.modalities for item, _content in all_rows)
        ],
        languages=_sorted_languages(
            {code for item, _content in all_rows for code in item.documented_languages}
        ),
    )

    items: list[ModelOut] = []
    for item, content in all_rows:
        if q and q.lower() not in f"{item.model_id} {item.name} {item.description or ''} {content}".lower():
            continue
        if modality and modality != "all" and modality not in item.modalities:
            continue
        if language and language != "all" and language not in item.documented_languages:
            continue
        if min_context and (item.context_window is None or item.context_window < min_context):
            continue
        items.append(item)

    sort_key = sort or "recent"
    if sort_key == "name":
        items.sort(key=lambda item: item.name.lower())
    elif sort_key == "languages":
        items.sort(key=lambda item: (-len(item.documented_languages), item.name.lower()))
    elif sort_key == "context":
        items.sort(key=lambda item: (-(item.context_window or 0), item.name.lower()))
    else:
        items.sort(
            key=lambda item: (
                item.last_changed_at is None,
                -(item.last_changed_at.timestamp() if item.last_changed_at else 0),
                item.name.lower(),
            )
        )

    total = len(items)
    start = (page - 1) * per_page
    return ModelPage(
        items=items[start : start + per_page],
        meta=PageMeta(page=page, per_page=per_page, total=total),
        facets=facets,
    )


def _version_to_model(model_id: str, version: DocumentVersion, document: Document) -> ModelOut:
    capabilities = _section_headings(version.content)
    languages = _documented_languages(version.content)
    name = document.title or model_id
    modalities = _modalities(model_id, name, version.content)
    return ModelOut(
        model_id=model_id,
        name=name,
        description=_first_paragraph(version.content),
        category=document.category,
        capabilities=capabilities,
        documented_languages=languages,
        modalities=modalities,
        capability_tags=capability_tags_for(modalities, model_id, name),
        api_model_ids=documented_model_ids(model_id, name, version.content),
        context_window=_context_window(version.content),
        url=document.canonical_url,
        document_id=document.id,
        indexed_at=version.indexed_at,
        last_changed_at=version.last_changed_at,
    )


async def list_apis(
    db: AsyncSession,
    page: int,
    per_page: int,
    q: str | None = None,
    product: str | None = None,
    method: str | None = None,
) -> ApiPage:
    """API Explorer: derived exclusively from indexed API documentation pages."""
    stmt = (
        select(DocumentVersion, Document)
        .join(Document, Document.id == DocumentVersion.document_id)
        .where(
            Document.current_version_id == DocumentVersion.id,
            or_(
                Document.canonical_url.ilike("%/api-reference/%"),
                Document.canonical_url.ilike("%/api/api-guides-tutorials/%"),
            ),
        )
        .order_by(Document.updated_at.desc())
    )
    rows = (await db.execute(stmt)).all()

    all_items: list[ApiEndpointDoc] = []
    for version, document in rows:
        if not _API_URL_PATTERN.search(document.canonical_url):
            continue
        all_items.append(_api_doc(document, version))

    facets = ApiFacets(
        products=sorted({item.product for item in all_items if item.product}),
        methods=sorted({m for item in all_items for m in _methods_in(item.endpoints)}),
    )

    items: list[ApiEndpointDoc] = []
    for item in all_items:
        if q and q.lower() not in (
            f"{item.title} {item.description or ''} {' '.join(item.endpoints)} {item.product}"
        ).lower():
            continue
        if product and product != "all" and item.product != product:
            continue
        if method and method != "all" and method not in _methods_in(item.endpoints):
            continue
        items.append(item)

    total = len(items)
    start = (page - 1) * per_page
    return ApiPage(
        items=items[start : start + per_page],
        meta=PageMeta(page=page, per_page=per_page, total=total),
        facets=facets,
    )


def _api_doc(document: Document, version: DocumentVersion) -> ApiEndpointDoc:
    return ApiEndpointDoc(
        id=document.id,
        title=document.title or document.canonical_url,
        url=document.canonical_url,
        category=document.category,
        product=_product_for_url(document.canonical_url),
        description=_first_paragraph(version.content),
        endpoints=_endpoints_in(version.content),
        examples=_code_examples(version.content),
        indexed_at=version.indexed_at,
    )


def _product_for_url(url: str) -> str:
    parts = [part for part in urlparse(url).path.strip("/").split("/") if part]
    if len(parts) >= 3 and parts[0] == "api-reference":
        return parts[1]
    if len(parts) >= 4 and parts[0] == "api" and parts[1] == "api-guides-tutorials":
        return parts[2]
    if len(parts) >= 3 and parts[0] == "api" and parts[1] == "token-factory":
        return parts[2]
    return parts[1] if len(parts) >= 2 else (parts[0] if parts else "")


def _methods_in(endpoints: list[str]) -> list[str]:
    methods: list[str] = []
    for endpoint in endpoints:
        method = endpoint.split(" ", 1)[0].upper()
        if method and method not in methods:
            methods.append(method)
    return methods


def _section_headings(content: str) -> list[str]:
    return re.findall(r"^#{2,4}\s+(.+)$", content, re.MULTILINE)[:10]


def _first_paragraph(content: str) -> str | None:
    for block in content.split("\n\n"):
        text = block.strip()
        if text and not text.startswith(("#", "|", "```", ">")):
            return text[:400] + ("…" if len(text) > 400 else "")
    return None


def _documented_languages(content: str) -> list[str]:
    section = _language_section(content)
    codes = _language_codes(section)
    if not codes:
        codes = _language_codes(content)
    return _sorted_languages(codes)


def _language_section(content: str) -> str:
    match = _LANGUAGE_SECTION_RE.search(content)
    if not match:
        return content
    rest = content[match.end() :]
    next_heading = re.search(r"\n#{1,4}\s+", rest)
    return rest[: next_heading.start()] if next_heading else rest


def _language_codes(text: str) -> set[str]:
    found: set[str] = set()
    for prefix in _LANGUAGE_CODE_RE.findall(text):
        lower = prefix.lower()
        if lower in _KNOWN_LANGUAGE_PREFIXES:
            found.add(f"{lower}-IN")
    return found


def _sorted_languages(codes: set[str]) -> list[str]:
    def key(code: str) -> tuple[int, str]:
        prefix = code.split("-")[0]
        try:
            return (_LANGUAGE_ORDER.index(prefix), code)
        except ValueError:
            return (len(_LANGUAGE_ORDER), code)

    return sorted(codes, key=key)


def _modalities(model_id: str, name: str, content: str) -> list[str]:
    haystack = f"{model_id} {name} {content[:6000]}".lower()
    found: set[str] = set()
    if any(token in haystack for token in ("text-to-speech", "tts", "bulbul")):
        found.add("tts")
    if any(token in haystack for token in ("speech-to-text", "asr", "saaras", "transcribe")):
        found.add("asr")
    if any(token in haystack for token in ("translation", "translate", "mayura")):
        found.add("translation")
    if any(token in haystack for token in ("vision", "document understanding", "vlm", "image")):
        found.add("vision")
    if "embedding" in haystack:
        found.add("embeddings")
    if any(
        token in haystack
        for token in ("chat", "llm", "language model", "reasoning", "context window", "text generation")
    ):
        found.add("text")
    if not found:
        found.add("text")
    return [value for value in _MODALITY_ORDER if value in found]


def _token_value(number: str, unit: str | None) -> int | None:
    try:
        value = float(number.replace(",", ""))
    except ValueError:
        return None
    if unit:
        value *= 1_000_000 if unit.lower() == "m" else 1000
    result = int(value)
    return result if result >= 1000 else None


def _context_window(content: str) -> int | None:
    """Documented context window, preferring context-specific mentions.

    Pricing lines such as "Rs 10 per 1M tokens" are ignored so a per-token
    price never beats a real "128K context window" statement.
    """
    context_values: list[int] = []
    generic_values: list[int] = []
    for line in content.split("\n"):
        if _PRICING_LINE_RE.search(line):
            continue
        for match in _CONTEXT_WINDOW_RE.finditer(line):
            value = _token_value(match.group(1), match.group(2))
            if value:
                context_values.append(value)
        for match in _CONTEXT_BEFORE_RE.finditer(line):
            value = _token_value(match.group(1), match.group(2))
            if value:
                context_values.append(value)
        for match in _CONTEXT_TOKEN_RE.finditer(line):
            value = _token_value(match.group(1), None)
            if value:
                generic_values.append(value)
        for match in _CONTEXT_SHORT_RE.finditer(line):
            value = _token_value(match.group(1), match.group(2))
            if value:
                generic_values.append(value)
    if context_values:
        return max(context_values)
    return max(generic_values) if generic_values else None


def _endpoints_in(content: str) -> list[str]:
    seen: list[str] = []
    for method, path in _ENDPOINT_PATTERN.findall(content):
        entry = f"{method} {path}"
        if entry not in seen:
            seen.append(entry)
    return seen[:12]


def _code_examples(content: str) -> list[CodeExample]:
    examples: list[CodeExample] = []
    for language, code in _CODE_FENCE.findall(content):
        language = (language or "text").lower()
        if language in ("python", "javascript", "js", "bash", "curl", "shell"):
            examples.append(
                CodeExample(language="javascript" if language == "js" else language, code=code.strip()[:2000])
            )
        if len(examples) >= 6:
            break
    return examples


async def create_feedback(
    db: AsyncSession,
    *,
    question: str,
    answer_reference: str | None,
    feedback_type: FeedbackType,
    message: str | None,
) -> Feedback:
    feedback = Feedback(
        question=question,
        answer_reference=answer_reference,
        feedback_type=feedback_type.value,
        message=message,
    )
    db.add(feedback)
    await db.flush()
    return feedback


async def feedback_counts(db: AsyncSession) -> dict[str, int]:
    rows = (
        await db.execute(select(Feedback.feedback_type, func.count()).group_by(Feedback.feedback_type))
    ).all()
    return {str(k): v for k, v in rows}
