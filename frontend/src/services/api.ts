/**
 * The single place where the frontend talks to the backend.
 *
 * Every backend call lives here; components never fetch directly.
 * Endpoints mirror backend/app/api/routes/*.py and the Pydantic schemas in
 * backend/app/schemas/. Calls are same-origin under /api by default (the Vite
 * dev server proxies /api to the FastAPI backend); a split deployment sets
 * VITE_API_BASE_URL at build time (see docs/DEPLOYMENT.md) and the backend's
 * CORS must list the frontend origin.
 */

import type {
  ApiErrorBody,
  ApiPage,
  ChangeDetail,
  ChangeItem,
  ChatRequest,
  ChatResponse,
  DeprecationGuide,
  DigestResponse,
  ErrorCodeItem,
  ErrorCodePage,
  ExamplePage,
  FeedbackAnalytics,
  FeedbackRequest,
  FeedbackResponse,
  HealthResponse,
  ModelCompareResponse,
  ModelPage,
  Paged,
  PricingPage,
  SharedAnswer,
  SharedAnswerCreate,
  SourceDetail,
  SourcePage,
  StatsResponse,
  TranscribeResponse,
  TtsRequest,
  UpdateItem,
} from "../types";

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api").replace(/\/+$/, "");

/** Error surfaced to the UI. Carries the backend error code and message as returned. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  /** Present on 429 responses that carry a Retry-After header (seconds). */
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId?: string,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

type QueryValue = string | number | undefined | null;

interface RequestOptions {
  method?: "GET" | "POST";
  query?: Record<string, QueryValue>;
  body?: unknown;
  /** Multipart body (e.g. an audio upload); sent as-is without a JSON header. */
  formData?: FormData;
  /** Extra request headers (e.g. X-Admin-Token for the admin analytics page). */
  headers?: Record<string, string>;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = `${API_BASE}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function toApiError(response: Response): Promise<ApiError> {
  let code = `http_${response.status}`;
  let message = `The server returned an error (HTTP ${response.status}).`;
  let requestId: string | undefined;

  try {
    const body = (await response.json()) as ApiErrorBody | null;
    if (body && typeof body.error?.code === "string") code = body.error.code;
    if (body && typeof body.error?.message === "string") message = body.error.message;
    if (typeof body?.request_id === "string") requestId = body.request_id;
  } catch {
    // Non-JSON error body: keep the generic HTTP message.
  }

  const retryAfter = response.headers?.get("Retry-After");
  const retryAfterSeconds =
    retryAfter !== null && /^\d+$/.test(retryAfter) ? Number(retryAfter) : undefined;

  return new ApiError(response.status, code, message, requestId, retryAfterSeconds);
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const hasJsonBody = options.body !== undefined;
  const hasFormData = options.formData !== undefined;
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? "GET",
      headers: {
        ...(hasJsonBody ? { "Content-Type": "application/json" } : {}),
        ...(options.headers ?? {}),
      },
      body: hasFormData
        ? options.formData
        : hasJsonBody
          ? JSON.stringify(options.body)
          : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "Could not reach the Sarvam Log server. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as T;
}

/** Common pagination parameters for list endpoints. */
export interface ListParams {
  page?: number;
  perPage?: number;
}

// --- GET /api/health ---

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/health");
}

// --- POST /api/chat ---

export function sendChat(payload: ChatRequest): Promise<ChatResponse> {
  return request<ChatResponse>("/chat", { method: "POST", body: payload });
}

// --- POST /api/transcribe ---

function audioFilename(blob: Blob): string {
  const type = blob.type.split(";")[0].trim().toLowerCase();
  if (type === "audio/mp4" || type === "audio/m4a" || type === "audio/x-m4a") return "question.m4a";
  if (type === "audio/ogg") return "question.ogg";
  if (type === "audio/wav" || type === "audio/x-wav") return "question.wav";
  if (type === "audio/mpeg") return "question.mp3";
  return "question.webm";
}

/** Send a short voice clip to the backend for Sarvam speech-to-text. */
export function transcribeAudio(blob: Blob, languageCode = "unknown"): Promise<TranscribeResponse> {
  const formData = new FormData();
  formData.append("file", blob, audioFilename(blob));
  formData.append("language_code", languageCode);
  return request<TranscribeResponse>("/transcribe", { method: "POST", formData });
}

// --- POST /api/tts ---

/** Synthesize an answer with Sarvam text-to-speech; returns WAV audio as a Blob. */
export async function generateSpeech(text: string, languageCode: string): Promise<Blob> {
  const body: TtsRequest = { text, language_code: languageCode };
  let response: Response;
  try {
    response = await fetch(buildUrl("/tts"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "Could not reach the Sarvam Log server. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw await toApiError(response);
  }
  return response.blob();
}

// --- GET /api/updates ---

export interface UpdatesParams extends ListParams {
  category?: string;
  q?: string;
}

export function getUpdates(params: UpdatesParams = {}): Promise<Paged<UpdateItem>> {
  return request<Paged<UpdateItem>>("/updates", {
    query: { page: params.page, per_page: params.perPage, category: params.category, q: params.q },
  });
}

export function getUpdate(id: string): Promise<UpdateItem> {
  return request<UpdateItem>(`/updates/${encodeURIComponent(id)}`);
}

// --- GET /api/models ---

export interface SearchParams extends ListParams {
  q?: string;
}

export interface ModelsParams extends SearchParams {
  modality?: string;
  language?: string;
  minContext?: number;
  sort?: string;
}

export function getModels(params: ModelsParams = {}): Promise<ModelPage> {
  return request<ModelPage>("/models", {
    query: {
      q: params.q,
      modality: params.modality,
      language: params.language,
      min_context: params.minContext,
      sort: params.sort,
      page: params.page,
      per_page: params.perPage,
    },
  });
}

// --- GET /api/apis ---

export interface ApisParams extends SearchParams {
  product?: string;
  method?: string;
}

export function getApis(params: ApisParams = {}): Promise<ApiPage> {
  return request<ApiPage>("/apis", {
    query: {
      q: params.q,
      product: params.product,
      method: params.method,
      page: params.page,
      per_page: params.perPage,
    },
  });
}

// --- GET /api/changes ---

export interface ChangesParams extends ListParams {
  category?: string;
  q?: string;
  source?: string;
}

export function getChanges(params: ChangesParams = {}): Promise<Paged<ChangeItem>> {
  return request<Paged<ChangeItem>>("/changes", {
    query: {
      page: params.page,
      per_page: params.perPage,
      category: params.category,
      q: params.q,
      source: params.source,
    },
  });
}

export function getChange(id: string): Promise<ChangeDetail> {
  return request<ChangeDetail>(`/changes/${encodeURIComponent(id)}`);
}

// --- GET /api/sources ---

export function getSources(params: SearchParams = {}): Promise<SourcePage> {
  return request<SourcePage>("/sources", {
    query: { q: params.q, page: params.page, per_page: params.perPage },
  });
}

export function getSource(id: string): Promise<SourceDetail> {
  return request<SourceDetail>(`/sources/${encodeURIComponent(id)}`);
}

// --- POST /api/feedback ---

export function submitFeedback(payload: FeedbackRequest): Promise<FeedbackResponse> {
  return request<FeedbackResponse>("/feedback", { method: "POST", body: payload });
}

// --- RSS / Atom / JSON feed URLs (pull-only; no email) ---

/** Root-level feed paths served by the backend before the SPA fallback. */
export const FEED_PATHS = {
  rss: "/feed.xml",
  atom: "/atom.xml",
  json: "/feed.json",
} as const;

function feedUrl(path: string, category?: string): string {
  const params = new URLSearchParams();
  if (category && category !== "all") params.set("category", category);
  const qs = params.toString();
  return `${path}${qs ? `?${qs}` : ""}`;
}

/** URL for the What's New RSS feed, carrying the category filter. */
export function rssUpdatesUrl(category?: string): string {
  return feedUrl(FEED_PATHS.rss, category);
}

/** URL for the What's New Atom feed, carrying the category filter. */
export function atomUpdatesUrl(category?: string): string {
  return feedUrl(FEED_PATHS.atom, category);
}

/** URL for the What's New JSON Feed, carrying the category filter. */
export function jsonFeedUrl(category?: string): string {
  return feedUrl(FEED_PATHS.json, category);
}

/** URL for the Change Tracker RSS feed, carrying category and source filters. */
export function rssChangesUrl(category?: string, source?: string): string {
  const params = new URLSearchParams();
  if (category && category !== "all") params.set("category", category);
  if (source && source !== "all") params.set("source", source);
  const qs = params.toString();
  return `${API_BASE}/rss/changes.xml${qs ? `?${qs}` : ""}`;
}

// --- GET /api/stats ---

export function getStats(): Promise<StatsResponse> {
  return request<StatsResponse>("/stats");
}

// --- GET /api/digest ---

export function getDigest(week?: string): Promise<DigestResponse> {
  return request<DigestResponse>("/digest", { query: { week } });
}

// --- GET /api/deprecations ---

export interface DeprecationsParams extends ListParams {
  q?: string;
}

export function getDeprecations(params: DeprecationsParams = {}): Promise<Paged<DeprecationGuide>> {
  return request<Paged<DeprecationGuide>>("/deprecations", {
    query: { page: params.page, per_page: params.perPage, q: params.q },
  });
}

// --- GET /api/pricing ---

export interface PricingParams extends ListParams {
  q?: string;
  kind?: string;
}

export function getPricing(params: PricingParams = {}): Promise<PricingPage> {
  return request<PricingPage>("/pricing", {
    query: {
      page: params.page,
      per_page: params.perPage,
      q: params.q,
      kind: params.kind,
    },
  });
}

// --- GET /api/error-codes ---

export function getErrorCodes(): Promise<ErrorCodePage> {
  return request<ErrorCodePage>("/error-codes");
}

export function getErrorCode(code: number): Promise<ErrorCodeItem> {
  return request<ErrorCodeItem>(`/error-codes/${code}`);
}

// --- GET /api/examples ---

export interface ExamplesParams extends ListParams {
  q?: string;
  language?: string;
  product?: string;
}

export function getExamples(params: ExamplesParams = {}): Promise<ExamplePage> {
  return request<ExamplePage>("/examples", {
    query: {
      page: params.page,
      per_page: params.perPage,
      q: params.q,
      language: params.language,
      product: params.product,
    },
  });
}

// --- GET /api/models/compare ---

export function compareModels(ids: string[]): Promise<ModelCompareResponse> {
  return request<ModelCompareResponse>("/models/compare", {
    query: { ids: ids.join(",") },
  });
}

// --- POST /api/answers + GET /api/answers/{id} ---

export function shareAnswer(payload: SharedAnswerCreate): Promise<SharedAnswer> {
  return request<SharedAnswer>("/answers", { method: "POST", body: payload });
}

export function getSharedAnswer(id: string): Promise<SharedAnswer> {
  return request<SharedAnswer>(`/answers/${encodeURIComponent(id)}`);
}

// --- GET /api/admin/feedback/analytics ---

export function getFeedbackAnalytics(token: string): Promise<FeedbackAnalytics> {
  return request<FeedbackAnalytics>("/admin/feedback/analytics", {
    headers: { "X-Admin-Token": token },
  });
}
