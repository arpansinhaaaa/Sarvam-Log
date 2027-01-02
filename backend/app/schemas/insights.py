"""Schemas for the insight features: stats, digest, deprecations, pricing,
error codes, examples, model comparison, shared answers and feedback analytics.
"""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, Field

from app.schemas.common import PageMeta


# --- Stats (case study metrics) ---


class StatsOut(BaseModel):
    documents_total: int = 0
    sources_total: int = 0
    sources_active: int = 0
    models_total: int = 0
    apis_total: int = 0
    updates_total: int = 0
    changes_total: int = 0
    examples_total: int = 0
    pricing_total: int = 0
    rate_limit_total: int = 0
    limit_total: int = 0
    last_successful_sync_at: datetime | None = None
    ingestion_job_counts: dict[str, int] = {}
    generated_at: datetime


# --- Weekly digest ---


class DigestItem(BaseModel):
    id: str
    kind: str  # new | changed
    title: str
    category: str
    source_title: str
    url: str
    summary: str | None = None
    summary_kind: str | None = None
    detected_at: datetime
    publication_date: datetime | None = None


class DigestSourceCount(BaseModel):
    source_title: str
    count: int


class DigestOut(BaseModel):
    week: str
    week_start: datetime
    week_end: datetime
    top_changes: list[DigestItem] = []
    new_count: int = 0
    changed_count: int = 0
    by_category: dict[str, int] = {}
    top_sources: list[DigestSourceCount] = []
    share_path: str
    generated_at: datetime


# --- Deprecation migration guides ---


class CodeChange(BaseModel):
    language: str
    code: str


class DeprecationSource(BaseModel):
    source_title: str
    url: str
    last_verified_at: datetime | None = None


class DeprecationGuide(BaseModel):
    id: str
    deprecated_item: str
    kind: str  # model | api | other
    deprecated_date: date | None = None
    shutdown_date: date | None = None
    replacement: str | None = None
    summary: str
    code_changes: list[CodeChange] = []
    source_title: str
    url: str
    sources: list[DeprecationSource] = []
    category: str
    document_id: str
    version_id: str
    last_verified_at: datetime | None = None


class DeprecationPage(BaseModel):
    items: list[DeprecationGuide]
    meta: PageMeta


# --- Pricing and rate limits ---


class PricingEntry(BaseModel):
    id: str
    kind: str  # price | rate_limit | limit
    group: str = ""
    model: str = ""
    item: str = ""
    label: str
    value_text: str
    value_part: str = ""
    cells: list[str] = []
    source_title: str
    url: str
    category: str
    document_id: str
    version_id: str
    last_verified_at: datetime | None = None


class PricingGroup(BaseModel):
    group: str
    items: list[PricingEntry]


class PricingSummary(BaseModel):
    total_entries: int = 0
    price_total: int = 0
    rate_limit_total: int = 0
    limit_total: int = 0
    sources_count: int = 0
    last_verified_at: datetime | None = None
    last_successful_sync_at: datetime | None = None


class PricingPageMeta(PageMeta):
    total_groups: int = 0


class PricingPage(BaseModel):
    items: list[PricingEntry]
    groups: list[PricingGroup] = []
    meta: PricingPageMeta
    summary: PricingSummary


# --- Error code lookup ---


class ErrorSourceSnippet(BaseModel):
    source_title: str
    url: str
    snippet: str
    last_verified_at: datetime | None = None


class ErrorCodeOut(BaseModel):
    code: int
    title: str
    cause: str
    fix: str
    retryable: bool
    python_code: str
    javascript_code: str
    sources: list[ErrorSourceSnippet] = []
    last_verified_at: datetime | None = None


class ErrorCodePage(BaseModel):
    items: list[ErrorCodeOut]
    codes: list[int] = []


# --- Cookbook / examples ---


class ExampleSource(BaseModel):
    doc_title: str
    url: str
    indexed_at: datetime | None = None


class ExampleOut(BaseModel):
    id: str
    language: str
    code: str
    heading: str | None = None
    model: str | None = None
    doc_title: str
    url: str
    sources: list[ExampleSource] = []
    product: str = ""
    category: str
    document_id: str = ""
    indexed_at: datetime | None = None


class ExampleFacets(BaseModel):
    languages: list[str] = []
    products: list[str] = []
    language_counts: dict[str, int] = {}
    product_counts: dict[str, int] = {}


class ExamplePage(BaseModel):
    items: list[ExampleOut]
    meta: PageMeta
    facets: ExampleFacets = ExampleFacets()
    pages_count: int = 0


# --- Model comparison ---


class ModelCompareEntry(BaseModel):
    model_id: str
    name: str
    found: bool = True
    modalities: list[str] = []
    context_window: int | None = None
    documented_languages: list[str] = []
    pricing: list[str] = []
    rate_limits: list[str] = []
    status: str = "unknown"  # active | deprecated | unknown
    is_deprecated: bool = False
    status_note: str | None = None
    status_url: str | None = None
    status_source_title: str | None = None
    url: str | None = None
    indexed_at: datetime | None = None
    last_changed_at: datetime | None = None


class ModelCompareOut(BaseModel):
    items: list[ModelCompareEntry]
    missing_ids: list[str] = []


# --- Shared answers ---


class SharedAnswerCreate(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    answer: str = Field(min_length=1, max_length=20000)
    response_language: str = Field(default="en-IN", max_length=16)
    detected_language: str | None = Field(default=None, max_length=16)
    citations: list[dict] = Field(default_factory=list, max_length=20)
    related_documents: list[dict] = Field(default_factory=list, max_length=10)
    retrieval_metadata: dict = Field(default_factory=dict)
    provider_used: bool = True


class SharedAnswerOut(BaseModel):
    id: str
    question: str
    answer: str
    response_language: str
    detected_language: str | None = None
    citations: list[dict] = []
    related_documents: list[dict] = []
    retrieval_metadata: dict = {}
    provider_used: bool = True
    created_at: datetime
    share_path: str


# --- Feedback analytics ---


class FeedbackDaily(BaseModel):
    date: str
    helpful: int = 0
    not_helpful: int = 0
    issue: int = 0


class FeedbackIssue(BaseModel):
    question: str
    message: str | None = None
    created_at: datetime
    answer_reference: str | None = None


class FeedbackAnalytics(BaseModel):
    total: int = 0
    by_type: dict[str, int] = {}
    helpful_rate: float | None = None
    daily: list[FeedbackDaily] = []
    recent_issues: list[FeedbackIssue] = []
