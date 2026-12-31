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
}

// --- Error bodies (app/core/errors.py) ---

export interface ApiErrorBody {
  error: { code: string; message: string };
  request_id?: string;
}

// --- chat.py ---

export interface ChatRequest {
  question: string;
  response_language: string;
  conversation_id?: string;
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

export interface TtsResponse {
  audio_base64: string;
  mime_type: string;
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
] as const;

export type UpdateCategory = (typeof UPDATE_CATEGORIES)[number];

// --- browse.py: changes (Change Tracker) ---

export interface ChangeItem {
  id: string;
  document_id: string;
  document_title: string;
  url: string;
  category: string;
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
}

export interface ChangeDetail extends ChangeItem {
  old_content_excerpt: string | null;
  new_content_excerpt: string | null;
}

// --- browse.py: Model Explorer ---

export interface ModelItem {
  model_id: string;
  name: string;
  description: string | null;
  category: string;
  /** Heading sections of the indexed model page. */
  capabilities: string[];
  /** Language codes mentioned as supported, if any. */
  documented_languages: string[];
  url: string;
  document_id: string;
  indexed_at: string | null;
  last_changed_at: string | null;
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
  description: string | null;
  /** e.g. "POST /v2/chat/completions" found in the page. */
  endpoints: string[];
  examples: CodeExample[];
  indexed_at: string | null;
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
