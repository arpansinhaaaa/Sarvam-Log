"""Browse queries: updates feed, model explorer, API explorer, change tracker,
source explorer. Every value is derived from persisted documents/versions/
change events — no hardcoded model or pricing claims (Rules §13 UI data rules).
"""

from __future__ import annotations

import re
from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.db.models import ChangeEvent, Document, DocumentVersion, Feedback, Source
from app.schemas.browse import (
    ApiEndpointDoc,
    ApiPage,
    ChangeDetail,
    ChangeOut,
    ChangePage,
    CodeExample,
    DocumentSummary,
    FeedbackType,
    ModelOut,
    ModelPage,
    PageMeta,
    SourceDetail,
    SourceOut,
    SourcePage,
    UpdateKind,
    UpdateOut,
    UpdatePage,
)
from app.schemas.common import SUPPORTED_LANGUAGES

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
}

# Model documentation pages (Model Explorer data source).
_MODEL_URL_PATTERNS = [
    re.compile(r"docs\.sarvam\.ai/api/token-factory/models/([a-z0-9.\-]+)$"),
    re.compile(r"docs\.sarvam\.ai/api/api-guides-tutorials/models/([a-z0-9.\-]+)$"),
]
# API documentation pages (API Explorer data source).
_API_URL_PATTERN = re.compile(r"docs\.sarvam\.ai/(api-reference|api/api-guides-tutorials)/.+")
_ENDPOINT_PATTERN = re.compile(r"`?(GET|POST|PUT|PATCH|DELETE)\s+(/[A-Za-z0-9_\-./{}]+)`?")
_CODE_FENCE = re.compile(r"```(\w+)?\n(.*?)```", re.DOTALL)
_LANGUAGES_RE = re.compile(r"\b(en|hi|bn|ta|pa|mr|gu|kn|ml|or|te|as)\b")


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

    items = [
        SourceOut(document_count=doc_count, **_source_kwargs(source))
        for source, doc_count, _total in rows
    ]
    return SourcePage(items=items, meta=PageMeta(page=page, per_page=per_page, total=total))


def _source_kwargs(source: Source) -> dict:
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
        **_source_kwargs(source),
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
        .order_by(DocumentVersion.last_changed_at.desc())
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


async def list_changes(db: AsyncSession, page: int, per_page: int) -> ChangePage:
    # One query: the page rows, both versions (aliased outer/inner joins) and
    # the total (window count). Previously three round trips per request.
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
        .order_by(ChangeEvent.detected_at.desc())
    )
    rows = (await db.execute(stmt.offset((page - 1) * per_page).limit(per_page))).all()
    total = rows[0].total if rows else 0
    if not rows and page > 1:
        total = (await db.execute(select(func.count()).select_from(ChangeEvent))).scalar() or 0

    items: list[ChangeOut] = []
    for event, document, source, old_v, new_v, _total in rows:
        added_headings, removed_headings = _heading_diff(
            old_v.content if old_v else "", new_v.content if new_v else ""
        )
        items.append(
            ChangeOut(
                id=event.id,
                document_id=document.id,
                document_title=document.title,
                url=document.canonical_url,
                category=document.category,
                old_version_id=event.old_version_id,
                new_version_id=event.new_version_id,
                old_version_number=old_v.version_number if old_v else None,
                new_version_number=new_v.version_number if new_v else 0,
                change_summary=event.change_summary,
                summary_kind=event.summary_kind,
                detected_at=event.detected_at,
                added_headings=added_headings,
                removed_headings=removed_headings,
                added_lines=_line_sample(new_v.content if new_v else ""),
                removed_lines=_line_sample(old_v.content if old_v else ""),
            )
        )
    return ChangePage(items=items, meta=PageMeta(page=page, per_page=per_page, total=total))


async def get_change(db: AsyncSession, change_id: str) -> ChangeDetail | None:
    event = await db.get(ChangeEvent, change_id)
    if event is None:
        return None
    document = await db.get(Document, event.document_id)
    old_version = await db.get(DocumentVersion, event.old_version_id) if event.old_version_id else None
    new_version = await db.get(DocumentVersion, event.new_version_id)
    added_headings, removed_headings = _heading_diff(
        old_version.content if old_version else "", new_version.content if new_version else ""
    )
    return ChangeDetail(
        id=event.id,
        document_id=document.id,
        document_title=document.title,
        url=document.canonical_url,
        category=document.category,
        old_version_id=event.old_version_id,
        new_version_id=event.new_version_id,
        old_version_number=old_version.version_number if old_version else None,
        new_version_number=new_version.version_number if new_version else 0,
        change_summary=event.change_summary,
        summary_kind=event.summary_kind,
        detected_at=event.detected_at,
        added_headings=added_headings,
        removed_headings=removed_headings,
        added_lines=_line_sample(new_version.content if new_version else ""),
        removed_lines=_line_sample(old_version.content if old_version else ""),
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


def _line_sample(content: str) -> list[str]:
    lines = [l.strip() for l in content.splitlines() if l.strip() and not l.startswith("#")]
    return lines[:3]


async def list_models(db: AsyncSession, page: int, per_page: int, q: str | None = None) -> ModelPage:
    """Model Explorer: derived exclusively from indexed model documentation pages."""
    dialect = db.bind.dialect.name if db.bind is not None else "sqlite"

    if dialect == "postgresql":
        # Filtering, counting and pagination in SQL: the corpus has thousands of
        # versions and shipping every content blob to Python per request was
        # the slow path. The URL regex equals the two Python patterns below.
        conditions = [
            Document.current_version_id == DocumentVersion.id,
            Document.canonical_url.op("~")(
                r"docs\.sarvam\.ai/api/(token-factory|api-guides-tutorials)/models/[a-z0-9.\-]+$"
            ),
        ]
        if q:
            like = f"%{q}%"
            conditions.append(
                or_(
                    Document.canonical_url.ilike(like),
                    Document.title.ilike(like),
                    DocumentVersion.content.ilike(like),
                )
            )
        joined = DocumentVersion.__table__.join(
            Document.__table__, Document.id == DocumentVersion.document_id
        )
        rows = (
            await db.execute(
                select(DocumentVersion, Document, func.count().over().label("total"))
                .join(Document, Document.id == DocumentVersion.document_id)
                .where(*conditions)
                .order_by(Document.updated_at.desc())
                .offset((page - 1) * per_page)
                .limit(per_page)
            )
        ).all()
        total = rows[0].total if rows else 0
        if not rows and page > 1:
            total = (
                await db.execute(select(func.count()).select_from(joined).where(*conditions))
            ).scalar() or 0
        items = []
        for version, document, _total in rows:
            model_id = None
            for pattern in _MODEL_URL_PATTERNS:
                match = pattern.search(document.canonical_url)
                if match:
                    model_id = match.group(1)
                    break
            if model_id is None:
                continue
            items.append(_version_to_model(model_id, version, document))
        return ModelPage(
            items=items, meta=PageMeta(page=page, per_page=per_page, total=total)
        )

    # SQLite test fallback: small corpora, filtering in Python keeps one path.
    stmt = (
        select(DocumentVersion, Document)
        .join(Document, Document.id == DocumentVersion.document_id)
        .where(Document.current_version_id == DocumentVersion.id)
        .order_by(Document.updated_at.desc())
    )
    rows = (await db.execute(stmt)).all()

    items: list[ModelOut] = []
    for version, document in rows:
        model_id = None
        for pattern in _MODEL_URL_PATTERNS:
            match = pattern.search(document.canonical_url)
            if match:
                model_id = match.group(1)
                break
        if model_id is None:
            continue
        if q and q.lower() not in f"{model_id} {document.title} {version.content}".lower():
            continue
        items.append(_version_to_model(model_id, version, document))

    total = len(items)
    start = (page - 1) * per_page
    return ModelPage(items=items[start : start + per_page], meta=PageMeta(page=page, per_page=per_page, total=total))


def _version_to_model(model_id: str, version: DocumentVersion, document: Document) -> ModelOut:
    capabilities = _section_headings(version.content)
    languages = _documented_languages(version.content)
    return ModelOut(
        model_id=model_id,
        name=document.title or model_id,
        description=_first_paragraph(version.content),
        category=document.category,
        capabilities=capabilities,
        documented_languages=languages,
        url=document.canonical_url,
        document_id=document.id,
        indexed_at=version.indexed_at,
        last_changed_at=version.last_changed_at,
    )


async def list_apis(db: AsyncSession, page: int, per_page: int, q: str | None = None) -> ApiPage:
    """API Explorer: derived exclusively from indexed API documentation pages."""
    dialect = db.bind.dialect.name if db.bind is not None else "sqlite"

    if dialect == "postgresql":
        # Same pushdown as list_models: only the requested page's content
        # leaves the database.
        conditions = [
            Document.current_version_id == DocumentVersion.id,
            Document.canonical_url.op("~")(r"docs\.sarvam\.ai/(api-reference|api/api-guides-tutorials)/.+"),
        ]
        if q:
            like = f"%{q}%"
            conditions.append(
                or_(
                    Document.canonical_url.ilike(like),
                    Document.title.ilike(like),
                    DocumentVersion.content.ilike(like),
                )
            )
        joined = DocumentVersion.__table__.join(
            Document.__table__, Document.id == DocumentVersion.document_id
        )
        rows = (
            await db.execute(
                select(DocumentVersion, Document, func.count().over().label("total"))
                .join(Document, Document.id == DocumentVersion.document_id)
                .where(*conditions)
                .order_by(Document.updated_at.desc())
                .offset((page - 1) * per_page)
                .limit(per_page)
            )
        ).all()
        total = rows[0].total if rows else 0
        if not rows and page > 1:
            total = (
                await db.execute(select(func.count()).select_from(joined).where(*conditions))
            ).scalar() or 0
        items: list[ApiEndpointDoc] = []
        for version, document, _total in rows:
            items.append(
                ApiEndpointDoc(
                    id=document.id,
                    title=document.title or document.canonical_url,
                    url=document.canonical_url,
                    category=document.category,
                    description=_first_paragraph(version.content),
                    endpoints=_endpoints_in(version.content),
                    examples=_code_examples(version.content),
                    indexed_at=version.indexed_at,
                )
            )
        return ApiPage(items=items, meta=PageMeta(page=page, per_page=per_page, total=total))

    # SQLite test fallback: small corpora, filtering in Python keeps one path.
    stmt = (
        select(DocumentVersion, Document)
        .join(Document, Document.id == DocumentVersion.document_id)
        .where(Document.current_version_id == DocumentVersion.id)
        .order_by(Document.updated_at.desc())
    )
    rows = (await db.execute(stmt)).all()

    items = []
    for version, document in rows:
        if not _API_URL_PATTERN.search(document.canonical_url):
            continue
        if q and q.lower() not in f"{document.title} {version.content}".lower():
            continue
        items.append(
            ApiEndpointDoc(
                id=document.id,
                title=document.title or document.canonical_url,
                url=document.canonical_url,
                category=document.category,
                description=_first_paragraph(version.content),
                endpoints=_endpoints_in(version.content),
                examples=_code_examples(version.content),
                indexed_at=version.indexed_at,
            )
        )
    total = len(items)
    start = (page - 1) * per_page
    return ApiPage(items=items[start : start + per_page], meta=PageMeta(page=page, per_page=per_page, total=total))


def _section_headings(content: str) -> list[str]:
    return re.findall(r"^#{2,4}\s+(.+)$", content, re.MULTILINE)[:10]


def _first_paragraph(content: str) -> str | None:
    for block in content.split("\n\n"):
        text = block.strip()
        if text and not text.startswith(("#", "|", "```", ">")):
            return text[:300] + ("…" if len(text) > 300 else "")
    return None


def _documented_languages(content: str) -> list[str]:
    found = {f"{m}-IN" for m in _LANGUAGES_RE.findall(content[:4000])}
    return [code for code in SUPPORTED_LANGUAGES if code in found]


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
