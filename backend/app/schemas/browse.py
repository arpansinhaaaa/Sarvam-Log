"""Schemas for sources, updates, changes, models, APIs and feedback."""

from __future__ import annotations

from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field

from app.schemas.common import OrmModel, PageMeta


# --- Sources ---


class SourceOut(OrmModel):
    id: str
    url: str
    domain: str
    title: str
    category: str
    source_type: str
    reliability: str
    is_active: bool
    check_interval_hours: int
    last_checked_at: datetime | None = None
    last_successful_sync_at: datetime | None = None
    last_failure_at: datetime | None = None
    document_count: int | None = None
    is_stale: bool = False
    is_failed: bool = False


class SourceSummary(BaseModel):
    total_documents: int = 0
    total_sources: int = 0
    active_sources: int = 0
    healthy_sources: int = 0
    zero_document_sources: int = 0
    last_successful_sync_at: datetime | None = None
    stale_sources: int = 0
    failed_sources: int = 0
    last_job_status: str | None = None
    last_job_completed_at: datetime | None = None


class SourcePage(BaseModel):
    items: list[SourceOut]
    meta: PageMeta
    summary: SourceSummary | None = None


class DocumentSummary(OrmModel):
    id: str
    title: str
    canonical_url: str
    category: str
    language: str
    current_version_id: str | None = None
    is_indexed: bool
    created_at: datetime
    updated_at: datetime


class SourceDetail(SourceOut):
    documents: list[DocumentSummary] = []
    last_job_status: str | None = None


# --- Updates (What's New) ---


class UpdateKind(str, Enum):
    new = "new"
    changed = "changed"


class UpdateOut(BaseModel):
    id: str  # "v:{version_id}" or "c:{change_event_id}"
    kind: UpdateKind
    title: str
    category: str
    source_title: str
    url: str
    document_id: str
    version_id: str
    publication_date: datetime | None = None
    detected_at: datetime
    summary: str | None = None
    summary_kind: str | None = None  # excerpt | generated | diff
    change_event_id: str | None = None


class UpdatePage(BaseModel):
    items: list[UpdateOut]
    meta: PageMeta


# --- Changes (Change Tracker) ---


class ChangeOut(BaseModel):
    id: str
    document_id: str
    document_title: str
    url: str
    category: str
    source_title: str | None = None
    old_version_id: str | None = None
    new_version_id: str
    old_version_number: int | None = None
    new_version_number: int
    change_summary: str | None = None
    summary_kind: str | None = None
    detected_at: datetime
    added_headings: list[str] = []
    removed_headings: list[str] = []
    added_lines: list[str] = []
    removed_lines: list[str] = []
    added_count: int = 0
    removed_count: int = 0


class ChangeDetail(ChangeOut):
    old_content_excerpt: str | None = None
    new_content_excerpt: str | None = None


class ChangePage(BaseModel):
    items: list[ChangeOut]
    meta: PageMeta


# --- Model Explorer (grounded in indexed documents only) ---


class ModelOut(BaseModel):
    model_id: str
    name: str
    description: str | None = None
    category: str
    capabilities: list[str] = []  # heading sections of the indexed model page
    documented_languages: list[str] = []  # language codes mentioned as supported, if any
    modalities: list[str] = []  # text | tts | asr | translation | vision | embeddings
    capability_tags: list[str] = []  # chat | vision | tts | stt | translate | embeddings
    api_model_ids: list[str] = []  # documented API model ids (e.g. bulbul:v4-flash)
    is_deprecated: bool = False
    context_window: int | None = None  # documented token context window, if any
    url: str
    document_id: str
    indexed_at: datetime | None = None
    last_changed_at: datetime | None = None


class ModelFacets(BaseModel):
    modalities: list[str] = []
    languages: list[str] = []


class ModelPage(BaseModel):
    items: list[ModelOut]
    meta: PageMeta
    facets: ModelFacets = ModelFacets()


# --- API Explorer (grounded in indexed documents only) ---


class CodeExample(BaseModel):
    language: str  # python | javascript | bash | text
    code: str


class ApiEndpointDoc(BaseModel):
    id: str
    title: str
    url: str
    category: str
    product: str = ""
    description: str | None = None
    endpoints: list[str] = []  # e.g. "POST /v2/chat/completions" found in the page
    examples: list[CodeExample] = []
    indexed_at: datetime | None = None


class ApiFacets(BaseModel):
    products: list[str] = []
    methods: list[str] = []


class ApiPage(BaseModel):
    items: list[ApiEndpointDoc]
    meta: PageMeta
    facets: ApiFacets = ApiFacets()


# --- Feedback ---


class FeedbackType(str, Enum):
    helpful = "helpful"
    not_helpful = "not_helpful"
    issue = "issue"


class FeedbackRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    answer_reference: str | None = Field(default=None, max_length=512)
    feedback_type: FeedbackType
    message: str | None = Field(default=None, max_length=1000)


class FeedbackResponse(BaseModel):
    status: str = "recorded"
