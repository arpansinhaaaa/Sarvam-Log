import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { AskPage } from "./AskPage";
import type { ChatResponse } from "../types";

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

function chatResponse(overrides?: Partial<ChatResponse>): ChatResponse {
  return {
    answer:
      "Sarvam 105B is Sarvam AI's flagship large language model [E1]. It is served through the Sarvam API.",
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
        publication_date: null,
        indexed_at: "2026-12-20T11:04:00Z",
        snippet: "Sarvam 105B is a 105-billion-parameter model.",
      },
    ],
    related_documents: [
      {
        document_id: "doc-2",
        title: "Token Factory models overview",
        url: "https://docs.sarvam.ai/api/token-factory",
        category: "documentation",
        last_changed_at: null,
      },
    ],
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
    conversation_id: null,
    generated_at: "2026-12-22T11:04:00Z",
    provider_used: true,
    ...overrides,
  };
}

function stubChat(fetchMock: ReturnType<typeof vi.fn>, body: ChatResponse) {
  fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
    if (input === "/api/chat") {
      const sent = JSON.parse(init?.body as string) as { conversation_id?: string };
      // Mirror the backend: conversation_id is echoed back in the response.
      return jsonResponse({ ...body, conversation_id: sent.conversation_id ?? null });
    }
    return jsonResponse({ status: "recorded" });
  });
}

function stubChatError(fetchMock: ReturnType<typeof vi.fn>) {
  fetchMock.mockResolvedValue(
    jsonResponse(
      {
        error: {
          code: "provider_not_configured",
          message:
            "Answer generation is unavailable: SARVAM_API_KEY is not configured on this deployment.",
        },
      },
      { status: 503 },
    ),
  );
}

async function askQuestion(question: string) {
  fireEvent.change(screen.getByLabelText("Your question"), {
    target: { value: question },
  });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
}

const stopTrack = vi.fn();

class FakeMediaRecorder {
  static isTypeSupported = vi.fn(() => true);
  state = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(_stream: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "audio/webm";
  }

  start() {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio-bytes"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

function stubVoiceRecorder() {
  Object.defineProperty(navigator, "mediaDevices", {
    value: {
      getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }),
    },
    configurable: true,
  });
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
}

afterEach(() => {
  Object.defineProperty(navigator, "mediaDevices", {
    value: undefined,
    configurable: true,
  });
});

it("renders the empty state before any question is asked", () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );

  expect(screen.getByText("Ask a question to get started.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
});

it("asks the backend, renders the answer with citation chips, citations and related documents", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChat(fetchMock, chatResponse());

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");

  // Answer text rendered, with the [E1] marker turned into a citation chip.
  expect(await screen.findByText(/flagship large language model/i)).toBeInTheDocument();
  expect(screen.queryByText(/\[E1\]/)).not.toBeInTheDocument();
  const chip = screen.getByRole("link", { name: "E1" });
  expect(chip).toHaveAttribute("href", "#citation-E1");

  // Citation card: title, openable URL, heading, indexed timestamp.
  const citationLink = screen.getByRole("link", { name: "Sarvam AI documentation" });
  expect(citationLink).toHaveAttribute("href", "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b");
  expect(
    screen.getByText(
      (_, element) => element?.tagName === "P" && element.textContent === "Section: Sarvam 105B",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("2026-12-20 11:04 UTC")).toBeInTheDocument();

  // Related documents list from the response.
  expect(screen.getByRole("link", { name: "Token Factory models overview" })).toBeInTheDocument();

  // The chat request itself.
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/chat");
  expect(init.method).toBe("POST");
  const sent = JSON.parse(init.body as string);
  expect(sent.question).toBe("What is Sarvam 105B?");
  expect(sent.response_language).toBe("en-IN");
  expect(typeof sent.conversation_id).toBe("string");

  // The question is recorded in the session history.
  expect(await screen.findByText("Recent questions in this session")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "What is Sarvam 105B?" })).toBeInTheDocument();
});

it("submits feedback with the correct payload after an answer", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChat(fetchMock, chatResponse());

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");
  expect(await screen.findByRole("link", { name: "E1" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Helpful" }));

  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  expect(
    await screen.findByText("Thank you — your feedback was recorded."),
  ).toBeInTheDocument();

  const [url, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
  expect(url).toBe("/api/feedback");
  expect(init.method).toBe("POST");
  const chatSent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
  const payload = JSON.parse(init.body as string);
  expect(payload).toEqual({
    question: "What is Sarvam 105B?",
    answer_reference: chatSent.conversation_id,
    feedback_type: "helpful",
  });
});

it("reports an issue with an optional message", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChat(fetchMock, chatResponse());

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");
  expect(await screen.findByRole("link", { name: "E1" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Report an issue" }));
  fireEvent.change(screen.getByLabelText(/What went wrong/i), {
    target: { value: "The citation points to the wrong section." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));

  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  const [, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
  const payload = JSON.parse(init.body as string);
  expect(payload.feedback_type).toBe("issue");
  expect(payload.message).toBe("The citation points to the wrong section.");
  expect(
    await screen.findByText("Thank you — your feedback was recorded, and the issue will be reviewed."),
  ).toBeInTheDocument();
});

it("shows the backend error message when the chat request fails", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChatError(fetchMock);

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");

  expect(
    await screen.findByText(
      "Answer generation is unavailable: SARVAM_API_KEY is not configured on this deployment.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole("alert")).toBeInTheDocument();
});

it("shows the honest no-evidence state when the backend abstains", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChat(
    fetchMock,
    chatResponse({
      answer: "I could not find sufficient information about this in the indexed official sources.",
      citations: [],
      related_documents: [],
      provider_used: false,
      retrieval_metadata: {
        retrieval_method: "hybrid",
        detected_language: "en-IN",
        query_translated: false,
        translated_query: null,
        candidate_count: 0,
        evidence_count: 0,
        sufficient_evidence: false,
        vector_top_score: null,
        keyword_hit_count: 0,
      },
    }),
  );

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B's secret roadmap?");

  expect(
    await screen.findByText(/did not contain sufficient evidence for this question/),
  ).toBeInTheDocument();
  // No citations section is invented for an abstained answer.
  expect(screen.queryByRole("heading", { name: /Citations/ })).not.toBeInTheDocument();
});

it("fills the question box with a voice transcript for review without auto-submitting", async () => {
  stubVoiceRecorder();
  const fetchMock = vi.fn().mockImplementation(async (input: string) => {
    if (input === "/api/transcribe") {
      return jsonResponse({ transcript: "What is Sarvam 105B?", language_code: "en-IN" });
    }
    return jsonResponse({ status: "recorded" });
  });
  vi.stubGlobal("fetch", fetchMock);

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Ask by voice" }));
  const stopButton = await screen.findByRole("button", { name: "Stop recording" });
  fireEvent.click(stopButton);

  await waitFor(() =>
    expect(screen.getByLabelText("Your question")).toHaveValue("What is Sarvam 105B?"),
  );
  // The transcript is for review; the chat endpoint is not called automatically.
  expect(fetchMock.mock.calls.some(([url]) => url === "/api/chat")).toBe(false);
});
