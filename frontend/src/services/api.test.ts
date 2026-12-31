import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, generateSpeech, getUpdates, sendChat } from "./api";
import type { ChatResponse, Paged, UpdateItem } from "../types";

/**
 * A minimal Response stand-in. The api module only uses ok, status, headers.get
 * and json(), so this covers the surface it touches without depending on the
 * host's fetch implementation details.
 */
function jsonResponse(
  body: unknown,
  init?: { status?: number; headers?: Record<string, string> },
): Response {
  const status = init?.status ?? 200;
  const headers = init?.headers ?? {};
  return {
    ok: status < 400,
    status,
    headers: { get: (name: string) => headers[name] ?? null },
    json: async () => body,
  } as unknown as Response;
}

function blobResponse(blob: Blob): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    blob: async () => blob,
    json: async () => ({}),
  } as unknown as Response;
}

const CHAT_RESPONSE: ChatResponse = {
  answer: "Sarvam 105B is Sarvam AI's flagship large language model [E1].",
  detected_language: "en-IN",
  response_language: "en-IN",
  citations: [
    {
      evidence_id: "E1",
      source_title: "Sarvam AI documentation",
      url: "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
      heading: "Sarvam 105B",
      document_id: "doc-1",
      version_id: "ver-1",
      version_number: 3,
      publication_date: "2026-01-15T09:30:00Z",
      indexed_at: "2026-12-20T11:04:00Z",
      snippet: "Sarvam 105B is a 105-billion-parameter model.",
    },
  ],
  related_documents: [],
  retrieval_metadata: {
    retrieval_method: "hybrid",
    detected_language: "en-IN",
    query_translated: false,
    translated_query: null,
    candidate_count: 12,
    evidence_count: 1,
    sufficient_evidence: true,
    vector_top_score: 0.44,
    keyword_hit_count: 5,
  },
  conversation_id: "conv-1",
  generated_at: "2026-12-22T11:04:00Z",
  provider_used: true,
};

const UPDATES_PAGE: Paged<UpdateItem> = {
  items: [
    {
      id: "v:ver-2",
      kind: "new",
      title: "Sarvam 105B documentation",
      category: "model_doc",
      source_title: "Sarvam AI docs",
      url: "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
      document_id: "doc-1",
      version_id: "ver-2",
      publication_date: null,
      detected_at: "2026-12-21T08:00:00Z",
      summary: "A new model documentation page was indexed.",
      summary_kind: "generated",
      change_event_id: null,
    },
  ],
  meta: { page: 2, per_page: 20, total: 21 },
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

describe("sendChat", () => {
  it("builds a POST /api/chat request with the JSON payload and returns the parsed response", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(CHAT_RESPONSE));

    const result = await sendChat({
      question: "What is Sarvam 105B?",
      response_language: "hi-IN",
      conversation_id: "conv-1",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/chat");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual({
      question: "What is Sarvam 105B?",
      response_language: "hi-IN",
      conversation_id: "conv-1",
    });
    expect(result).toEqual(CHAT_RESPONSE);
  });

  it("maps backend provider errors to ApiError with code, message and request id", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "provider_not_configured",
            message:
              "Answer generation is unavailable: SARVAM_API_KEY is not configured on this deployment.",
          },
          request_id: "req-42",
        },
        { status: 503 },
      ),
    );

    let caught: unknown;
    try {
      await sendChat({ question: "What is Sarvam 105B?", response_language: "en-IN" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(503);
    expect(apiError.code).toBe("provider_not_configured");
    expect(apiError.message).toBe(
      "Answer generation is unavailable: SARVAM_API_KEY is not configured on this deployment.",
    );
    expect(apiError.requestId).toBe("req-42");
  });

  it("maps 429 responses to ApiError with the Retry-After header", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        { error: { code: "rate_limited", message: "Too many requests; please retry shortly." } },
        { status: 429, headers: { "Retry-After": "30" } },
      ),
    );

    let caught: unknown;
    try {
      await sendChat({ question: "What is Sarvam 105B?", response_language: "en-IN" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(429);
    expect(apiError.code).toBe("rate_limited");
    expect(apiError.retryAfterSeconds).toBe(30);
  });

  it("maps network failures to a friendly network_error", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("fetch failed"));

    let caught: unknown;
    try {
      await sendChat({ question: "What is Sarvam 105B?", response_language: "en-IN" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(0);
    expect(apiError.code).toBe("network_error");
    expect(apiError.message).toContain("Could not reach the Sarvam Log server");
  });
});

describe("generateSpeech", () => {
  it("posts the text and language and returns the audio Blob", async () => {
    const fetchMock = vi.mocked(fetch);
    const blob = new Blob(["RIFF"], { type: "audio/wav" });
    fetchMock.mockResolvedValue(blobResponse(blob));

    const result = await generateSpeech("Sarvam 105B is a model.", "hi-IN");

    expect(result).toBe(blob);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/tts");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual({
      text: "Sarvam 105B is a model.",
      language_code: "hi-IN",
    });
  });

  it("maps TTS error responses to ApiError", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        { error: { code: "provider_not_configured", message: "Text-to-speech is not configured." } },
        { status: 503 },
      ),
    );

    let caught: unknown;
    try {
      await generateSpeech("Hello", "en-IN");
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(503);
    expect((caught as ApiError).message).toBe("Text-to-speech is not configured.");
  });
});

describe("getUpdates", () => {
  it("builds the list query string and returns the parsed page", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(UPDATES_PAGE));

    const result = await getUpdates({ page: 2, perPage: 20, category: "blog" });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/updates?page=2&per_page=20&category=blog");
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(result).toEqual(UPDATES_PAGE);
  });

  it("omits unset query parameters", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(jsonResponse(UPDATES_PAGE));

    await getUpdates();

    const [url] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/updates");
  });

  it("maps error bodies for list endpoints too", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ error: { code: "httpexception", message: "Update not found" } }, { status: 404 }),
    );

    let caught: unknown;
    try {
      await getUpdates({ page: 99 });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(404);
    expect((caught as ApiError).message).toBe("Update not found");
  });
});
