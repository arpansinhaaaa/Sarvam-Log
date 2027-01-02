/**
 * TypeScript mirrors of the backend Pydantic schemas.
 *
 * Source of truth:
 * - backend/app/schemas/common.py   (languages, page meta, health)
 * - backend/app/schemas/chat.py     (chat request/response, citations, retrieval metadata)
 * - backend/app/schemas/browse.py   (sources, updates, changes, models, apis, feedback)
 *
 * Field names and nullability must match the backend exactly. Never invent fields.
 */

// --- common.py ---

export const DEFAULT_LANGUAGE = "en-IN";

/** The six MVP languages supported for answers. Labels are used by the language selector. */
export const SUPPORTED_LANGUAGES: Record<string, string> = {
  "en-IN": "English",
  "hi-IN": "हिन्दी (Hindi)",
  "bn-IN": "বাংলা (Bengali)",
  "ta-IN": "தமிழ் (Tamil)",
  "pa-IN": "ਪੰਜਾਬੀ (Punjabi)",
  "mr-IN": "मराठी (Marathi)",
};

export const LANGUAGE_CODES = Object.keys(SUPPORTED_LANGUAGES);

export type ResponseLanguage = (typeof LANGUAGE_CODES)[number];

export interface PageMeta {
  page: number;
  per_page: number;
  total: number;
}

export interface Paged<T> {
  items: T[];
  meta: PageMeta;
}

export interface HealthResponse {
  status: string;
  environment: string;
  database: string;
  last_successful_sync_at: string | null;
  ingestion_job_counts: Record<string, number> | null;
  documents_total: number;
  sources_total: number;
  sources_active: number;
  sources_healthy?: number;
  sources_stale: number;
  sources_failed: number;
  sources_zero_documents?: number;
  last_job: {
    status: string;
    trigger: string;
    started_at: string | null;
    completed_at: string | null;
    pages_processed: number;
    pages_changed: number;
  } | null;
}

// --- Error bodies (app/core/errors.py) ---

export interface ApiErrorBody {
  error: { code: string; message: string };
  request_id?: string;
}

// --- chat.py ---

export interface ChatTurn {
  question: string;
  answer: string;
}

export interface ChatRequest {
  question: string;
  response_language: string;
  conversation_id?: string;
  history?: ChatTurn[];
}

export interface Citation {
  /** Marker used inline in the answer text, e.g. "E1" for "[E1]". */
  evidence_id: string;
  source_title: string;
  url: string;
  heading: string | null;
  document_id: string;
  version_id: string;
  version_number: number | null;
  publication_date: string | null;
  indexed_at: string | null;
  snippet: string | null;
}

export interface Confidence {
  level: "high" | "medium" | "low" | "none";
  score: number;
  reason: string;
}

export interface RetrievalMetadata {
  retrieval_method: string;
  detected_language: string | null;
  query_translated: boolean;
  translated_query: string | null;
  candidate_count: number;
  evidence_count: number;
  sufficient_evidence: boolean;
  vector_top_score: number | null;
  keyword_hit_count: number;
  confidence?: Confidence | null;
}

export interface RelatedDocument {
  document_id: string;
  title: string;
  url: string;
  category: string | null;
  last_changed_at: string | null;
}

export interface ChatResponse {
  answer: string;
  detected_language: string;
  response_language: string;
  citations: Citation[];
  related_documents: RelatedDocument[];
  retrieval_metadata: RetrievalMetadata;
  conversation_id: string | null;
  generated_at: string;
  /** False when the abstention path answered without calling the LLM. */
  provider_used: boolean;
  follow_up_questions?: string[];
}

// --- transcribe.py ---

export interface TranscribeResponse {
  transcript: string;
  language_code: string | null;
}

// --- tts.py ---

export interface TtsRequest {
  text: string;
  language_code: string;
}

// --- browse.py: sources ---

export interface Source {
  id: string;
  url: string;
  domain: string;
  title: string;
  category: string;
  source_type: string;
  reliability: string;
  is_active: boolean;
  check_interval_hours: number;
  last_checked_at: string | null;
  last_successful_sync_at: string | null;
  last_failure_at: string | null;
  document_count: number | null;
  is_stale?: boolean;
  is_failed?: boolean;
}

export interface DocumentSummary {
  id: string;
  title: string;
  canonical_url: string;
  category: string;
  language: string;
  current_version_id: string | null;
  is_indexed: boolean;
  created_at: string;
  updated_at: string;
}

export interface SourceDetail extends Source {
  documents: DocumentSummary[];
  last_job_status: string | null;
}

export interface SourceSummary {
  total_documents: number;
  total_sources: number;
  active_sources: number;
  healthy_sources?: number;
  zero_document_sources?: number;
  last_successful_sync_at: string | null;
  stale_sources: number;
  failed_sources: number;
  last_job_status: string | null;
  last_job_completed_at: string | null;
}

export interface SourcePage extends Paged<Source> {
  summary: SourceSummary | null;
}

// --- browse.py: updates (What's New) ---

export type UpdateKind = "new" | "changed";

export interface UpdateItem {
  /** "v:{version_id}" for new documents, "c:{change_event_id}" for changes. */
  id: string;
  kind: UpdateKind;
  title: string;
  category: string;
  source_title: string;
  url: string;
  document_id: string;
  version_id: string;
  publication_date: string | null;
  detected_at: string;
  summary: string | null;
  summary_kind: string | null;
  change_event_id: string | null;
}

/** Category filters accepted by GET /api/updates (backend UPDATE_FILTERS). */
export const UPDATE_CATEGORIES = [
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
] as const;

export type UpdateCategory = (typeof UPDATE_CATEGORIES)[number];

export const UPDATE_CATEGORY_LABELS: Record<UpdateCategory, string> = {
  all: "All",
  blog: "Blog",
  documentation: "Documentation",
  api_reference: "API reference",
  model_doc: "Model docs",
  pricing: "Pricing",
  legal: "Legal",
  github: "GitHub",
  github_release: "GitHub releases",
  changelog: "Changelog",
  website: "Website",
};

// --- browse.py: changes (Change Tracker) ---

export interface ChangeItem {
  id: string;
  document_id: string;
  document_title: string;
  url: string;
  category: string;
  source_title: string | null;
  old_version_id: string | null;
  new_version_id: string;
  old_version_number: number | null;
  new_version_number: number;
  change_summary: string | null;
  summary_kind: string | null;
  detected_at: string;
  added_headings: string[];
  removed_headings: string[];
  added_lines: string[];
  removed_lines: string[];
  added_count: number;
  removed_count: number;
}

export interface ChangeDetail extends ChangeItem {
  old_content_excerpt: string | null;
  new_content_excerpt: string | null;
}

// --- browse.py: Model Explorer ---

/** Canonical capability tags shared by the Models page and the Playground pickers. */
export type ModelCapabilityTag =
  | "chat"
  | "vision"
  | "tts"
  | "stt"
  | "translate"
  | "embeddings";

export const MODEL_CAPABILITY_TAGS: ModelCapabilityTag[] = [
  "chat",
  "vision",
  "tts",
  "stt",
  "translate",
  "embeddings",
];

export interface ModelItem {
  model_id: string;
  name: string;
  description: string | null;
  category: string;
  /** Heading sections of the indexed model page. */
  capabilities: string[];
  /** Language codes mentioned as supported, if any. */
  documented_languages: string[];
  modalities: string[];
  /** Canonical capability tags from the shared model catalogue. */
  capability_tags?: ModelCapabilityTag[];
  /** API model ids documented on the model page (e.g. bulbul:v4-flash, glm5.3-flash). */
  api_model_ids?: string[];
  /** True when the catalogue marks this model as deprecated. */
  is_deprecated?: boolean;
  context_window: number | null;
  url: string;
  document_id: string;
  indexed_at: string | null;
  last_changed_at: string | null;
}

export interface ModelFacets {
  modalities: string[];
  languages: string[];
}

export interface ModelPage extends Paged<ModelItem> {
  facets: ModelFacets;
}

// --- browse.py: API Explorer ---

export interface CodeExample {
  /** python | javascript | bash | text */
  language: string;
  code: string;
}

export interface ApiDocItem {
  id: string;
  title: string;
  url: string;
  category: string;
  product: string;
  description: string | null;
  /** e.g. "POST /v2/chat/completions" found in the page. */
  endpoints: string[];
  examples: CodeExample[];
  indexed_at: string | null;
}

export interface ApiFacets {
  products: string[];
  methods: string[];
}

export interface ApiPage extends Paged<ApiDocItem> {
  facets: ApiFacets;
}

// --- browse.py: feedback ---

export type FeedbackType = "helpful" | "not_helpful" | "issue";

export interface FeedbackRequest {
  question: string;
  answer_reference?: string;
  feedback_type: FeedbackType;
  message?: string;
}

export interface FeedbackResponse {
  status: string;
}

// --- insights.py: stats ---

export interface StatsResponse {
  documents_total: number;
  sources_total: number;
  sources_active: number;
  models_total: number;
  apis_total: number;
  updates_total: number;
  changes_total: number;
  examples_total?: number;
  /** Price-only entries (same as the Pricing tab count). */
  pricing_total?: number;
  /** Rate-limit entries (same as the Rate limits tab count). */
  rate_limit_total?: number;
  /** Input-limit entries (same as the Limits tab count). */
  limit_total?: number;
  last_successful_sync_at: string | null;
  ingestion_job_counts: Record<string, number>;
  generated_at: string;
}

// --- insights.py: weekly digest ---

export interface DigestItem {
  id: string;
  kind: "new" | "changed";
  title: string;
  category: string;
  source_title: string;
  url: string;
  summary: string | null;
  summary_kind: string | null;
  detected_at: string;
  publication_date: string | null;
}

export interface DigestSourceCount {
  source_title: string;
  count: number;
}

export interface DigestResponse {
  week: string;
  week_start: string;
  week_end: string;
  top_changes: DigestItem[];
  new_count: number;
  changed_count: number;
  by_category: Record<string, number>;
  top_sources: DigestSourceCount[];
  share_path: string;
  generated_at: string;
}

// --- insights.py: deprecations ---

export interface CodeChange {
  language: string;
  code: string;
}

export interface DeprecationSource {
  source_title: string;
  url: string;
  last_verified_at: string | null;
}

export interface DeprecationGuide {
  id: string;
  deprecated_item: string;
  kind: string;
  /** Date the item was deprecated, when documented. */
  deprecated_date?: string | null;
  shutdown_date: string | null;
  replacement: string | null;
  summary: string;
  code_changes: CodeChange[];
  source_title: string;
  url: string;
  /** All indexed sources that mention this deprecation, merged into one card. */
  sources?: DeprecationSource[];
  category: string;
  document_id: string;
  version_id: string;
  last_verified_at: string | null;
}

// --- insights.py: pricing ---

export interface PricingEntry {
  id: string;
  kind: "price" | "rate_limit" | "limit";
  /** Title Case model/API group heading. */
  label: string;
  group?: string;
  model?: string;
  item?: string;
  value_text: string;
  /** Value without the repeated model/item prefix. */
  value_part?: string;
  cells?: string[];
  source_title: string;
  url: string;
  category: string;
  document_id: string;
  version_id: string;
  last_verified_at: string | null;
}

export interface PricingGroup {
  group: string;
  items: PricingEntry[];
}

export interface PricingSummary {
  total_entries: number;
  price_total?: number;
  rate_limit_total?: number;
  limit_total?: number;
  sources_count: number;
  last_verified_at: string | null;
  last_successful_sync_at: string | null;
}

export interface PricingPageMeta extends PageMeta {
  total_groups?: number;
}

export interface PricingPage {
  items: PricingEntry[];
  groups?: PricingGroup[];
  meta: PricingPageMeta;
  summary: PricingSummary;
}

// --- insights.py: error codes ---

export interface ErrorSourceSnippet {
  source_title: string;
  url: string;
  snippet: string;
  last_verified_at: string | null;
}

export interface ErrorCodeItem {
  code: number;
  title: string;
  cause: string;
  fix: string;
  retryable: boolean;
  python_code: string;
  javascript_code: string;
  sources: ErrorSourceSnippet[];
  last_verified_at: string | null;
}

export interface ErrorCodePage {
  items: ErrorCodeItem[];
  codes: number[];
}

// --- insights.py: examples ---

export interface ExampleSource {
  doc_title: string;
  url: string;
  indexed_at: string | null;
}

export interface ExampleItem {
  id: string;
  language: string;
  code: string;
  heading: string | null;
  doc_title: string;
  url: string;
  /** Canonical Sarvam product or API bucket. */
  product: string;
  /** Model the snippet targets, when the snippet names one. */
  model?: string | null;
  /** Every indexed page where this snippet appears. */
  sources?: ExampleSource[];
  category: string;
  document_id?: string;
  indexed_at: string | null;
}

export interface ExampleFacets {
  languages: string[];
  products: string[];
  language_counts?: Record<string, number>;
  product_counts?: Record<string, number>;
}

export interface ExamplePage extends Paged<ExampleItem> {
  facets: ExampleFacets;
  pages_count?: number;
}

// --- insights.py: model comparison ---

export interface ModelCompareEntry {
  model_id: string;
  name: string;
  found: boolean;
  modalities: string[];
  context_window: number | null;
  documented_languages: string[];
  pricing: string[];
  rate_limits: string[];
  status: "active" | "deprecated" | "unknown";
  /** Same deprecation flag the Models page and Deprecations page use. */
  is_deprecated?: boolean;
  status_note: string | null;
  status_url?: string | null;
  status_source_title?: string | null;
  url: string | null;
  indexed_at: string | null;
  last_changed_at: string | null;
}

export interface ModelCompareResponse {
  items: ModelCompareEntry[];
  missing_ids: string[];
}

// --- insights.py: shared answers ---

export interface SharedAnswerCreate {
  question: string;
  answer: string;
  response_language: string;
  detected_language?: string | null;
  citations: Citation[];
  related_documents: RelatedDocument[];
  retrieval_metadata: RetrievalMetadata;
  provider_used: boolean;
}

export interface SharedAnswer {
  id: string;
  question: string;
  answer: string;
  response_language: string;
  detected_language: string | null;
  citations: Citation[];
  related_documents: RelatedDocument[];
  retrieval_metadata: RetrievalMetadata;
  provider_used: boolean;
  created_at: string;
  share_path: string;
}

// --- insights.py: feedback analytics ---

export interface FeedbackDaily {
  date: string;
  helpful: number;
  not_helpful: number;
  issue: number;
}

export interface FeedbackIssue {
  question: string;
  message: string | null;
  created_at: string;
  answer_reference: string | null;
}

export interface FeedbackAnalytics {
  total: number;
  by_type: Record<string, number>;
  helpful_rate: number | null;
  daily: FeedbackDaily[];
  recent_issues: FeedbackIssue[];
}
