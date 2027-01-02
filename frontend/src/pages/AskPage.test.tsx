import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

function blobResponse(blob: Blob): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    blob: async () => blob,
    json: async () => ({}),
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

function callsTo(fetchMock: ReturnType<typeof vi.fn>, url: string) {
  return fetchMock.mock.calls.filter(([input]) => input === url);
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

  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading).toHaveTextContent("ask anything about sarvam.ai");
  const siteLink = within(heading).getByRole("link", { name: "sarvam.ai" });
  expect(siteLink).toHaveAttribute("href", "https://www.sarvam.ai/");
  expect(siteLink).toHaveAttribute("target", "_blank");
  expect(siteLink).toHaveAttribute("rel", "noopener noreferrer");
  expect(heading.className).toContain("text-[clamp(2.5rem,6vw,5rem)]");
  expect(heading.className).toContain("text-center");
  expect(heading.className).toContain("xl:whitespace-nowrap");
  expect(heading.className).toContain("xl:w-max");
  expect(heading.className).toContain("xl:relative");
  expect(heading.className).toContain("xl:left-1/2");
  expect(heading.className).toContain("xl:-translate-x-1/2");
  expect(screen.getByText("Ask a question to get started.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
});

it("uses the wordmark font for the homepage explore subheadings and leaves body text as written", () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );

  for (const title of ["model explorer", "api explorer", "what's new"]) {
    const heading = screen.getByText(title);
    expect(heading.className).toContain("font-display");
    expect(heading.className).toContain("font-[460]");
    expect(heading.className).toContain("text-[0.9375rem]");
  }
  const description = screen.getByText("Browse the public model catalogue.");
  expect(description.className).not.toContain("lowercase");
  expect(description.className).not.toContain("uppercase");
});

it("re-runs a question from a shareable permalink", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChat(fetchMock, chatResponse({ response_language: "hi-IN" }));

  render(
    <MemoryRouter initialEntries={["/?q=What%20is%20Sarvam%20105B%3F&lang=hi-IN"]}>
      <AskPage />
    </MemoryRouter>,
  );

  expect(await screen.findByRole("link", { name: "E1" }, { timeout: 3000 })).toBeInTheDocument();
  const chatCalls = callsTo(fetchMock, "/api/chat");
  expect(chatCalls).toHaveLength(1);
  const [url, init] = chatCalls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/chat");
  const sent = JSON.parse(init.body as string);
  expect(sent.question).toBe("What is Sarvam 105B?");
  expect(sent.response_language).toBe("hi-IN");
});

it("sends previous turns as history for follow-up questions", async () => {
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

  await askQuestion("What about its context window?");
  await waitFor(() => expect(callsTo(fetchMock, "/api/chat")).toHaveLength(2));

  const [, init] = callsTo(fetchMock, "/api/chat")[1] as unknown as [string, RequestInit];
  const sent = JSON.parse(init.body as string);
  expect(sent.question).toBe("What about its context window?");
  expect(sent.history).toHaveLength(1);
  expect(sent.history[0].question).toBe("What is Sarvam 105B?");
  expect(sent.history[0].answer).toContain("flagship large language model");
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
  // Sources start collapsed; expand them from the header.
  const sourcesToggle = screen.getByRole("button", { name: "Sources (1)" });
  expect(sourcesToggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("link", { name: "Sarvam AI documentation" })).not.toBeInTheDocument();
  fireEvent.click(sourcesToggle);
  expect(sourcesToggle).toHaveAttribute("aria-expanded", "true");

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
  const chatCalls = callsTo(fetchMock, "/api/chat");
  expect(chatCalls).toHaveLength(1);
  const [url, init] = chatCalls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/chat");
  expect(init.method).toBe("POST");
  const sent = JSON.parse(init.body as string);
  expect(sent.question).toBe("What is Sarvam 105B?");
  expect(sent.response_language).toBe("en-IN");
  expect(typeof sent.conversation_id).toBe("string");

  // The question is recorded in the session history.
  expect(await screen.findByText("Recent questions in this session")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "What is Sarvam 105B?" })).toBeInTheDocument();
  expect(window.sessionStorage.getItem("sarvam-intelligence:session-history")).toContain(
    "What is Sarvam 105B?",
  );
  expect(window.localStorage.getItem("sarvam-intelligence:session-history")).toBeNull();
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
    expect(callsTo(fetchMock, "/api/feedback")).toHaveLength(1);
  });
  expect(
    await screen.findByText("Thank you — your feedback was recorded."),
  ).toBeInTheDocument();

  const [url, init] = callsTo(fetchMock, "/api/feedback")[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/feedback");
  expect(init.method).toBe("POST");
  const chatSent = JSON.parse((callsTo(fetchMock, "/api/chat")[0] as unknown as [string, RequestInit])[1].body as string);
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
    expect(callsTo(fetchMock, "/api/feedback")).toHaveLength(1);
  });

  const [, init] = callsTo(fetchMock, "/api/feedback")[0] as unknown as [string, RequestInit];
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

it("collapses sources by default and expands them when an inline citation is clicked", async () => {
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

  const toggle = screen.getByRole("button", { name: "Sources (1)" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveAttribute("aria-controls", "sources-panel");
  expect(screen.queryByRole("link", { name: "Sarvam AI documentation" })).not.toBeInTheDocument();

  // Clicking the inline [E1] marker expands the sources panel.
  fireEvent.click(screen.getByRole("link", { name: "E1" }));
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("link", { name: "Sarvam AI documentation" })).toBeInTheDocument();

  // Clicking the header again collapses it.
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("link", { name: "Sarvam AI documentation" })).not.toBeInTheDocument();
});

class FakeAudio {
  static instances: FakeAudio[] = [];
  paused = true;
  playbackRate = 1;
  currentTime = 0;
  duration = 10;
  onloadedmetadata: (() => void) | null = null;
  ontimeupdate: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onplay: (() => void) | null = null;
  onpause: (() => void) | null = null;
  play = vi.fn(async () => {
    this.paused = false;
    this.onplay?.();
  });
  pause = vi.fn(() => {
    this.paused = true;
    this.onpause?.();
  });

  constructor(public src: string) {
    FakeAudio.instances.push(this);
  }
}

it("generates answer audio only when Listen is clicked", async () => {
  FakeAudio.instances = [];
  vi.stubGlobal("Audio", FakeAudio);
  const createObjectURL = vi.fn(() => "blob:answer-audio");
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true, writable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true, writable: true });

  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChat(fetchMock, chatResponse());
  const chatImpl = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
    if (input === "/api/tts") {
      return blobResponse(new Blob(["RIFF"], { type: "audio/wav" }));
    }
    return chatImpl(input, init);
  });

  try {
    render(
      <MemoryRouter>
        <AskPage />
      </MemoryRouter>,
    );
    await askQuestion("What is Sarvam 105B?");
    expect(await screen.findByRole("link", { name: "E1" })).toBeInTheDocument();

    // No audio is requested or played until the user presses Listen.
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/tts")).toBe(false);
    expect(FakeAudio.instances).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await waitFor(() => expect(FakeAudio.instances).toHaveLength(1));
    await waitFor(() => expect(FakeAudio.instances[0].play).toHaveBeenCalled());

    const ttsCall = fetchMock.mock.calls.find(([url]) => url === "/api/tts") as unknown as [string, RequestInit];
    expect(JSON.parse(ttsCall[1].body as string)).toEqual({
      text: chatResponse().answer,
      language_code: "en-IN",
    });
  } finally {
    // @ts-expect-error -- jsdom does not define these by default
    delete URL.createObjectURL;
    // @ts-expect-error -- jsdom does not define these by default
    delete URL.revokeObjectURL;
  }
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

it("shares an answer by storing it and copying the share link", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
    if (input === "/api/chat") {
      return jsonResponse(chatResponse());
    }
    if (input === "/api/answers") {
      const sent = JSON.parse(init?.body as string) as { question: string; answer: string };
      return jsonResponse({
        id: "abc123",
        question: sent.question,
        answer: sent.answer,
        response_language: "en-IN",
        detected_language: "en-IN",
        citations: [],
        related_documents: [],
        retrieval_metadata: {},
        provider_used: true,
        created_at: "2027-01-01T08:00:00Z",
        share_path: "/?a=abc123",
      });
    }
    return jsonResponse({ status: "recorded" });
  });

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");
  expect(await screen.findByRole("link", { name: "E1" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Share answer" }));
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith("https://sarvamlog.mrsinhaaaa.in/?a=abc123"),
  );
  const shareCall = fetchMock.mock.calls.find(([url]) => url === "/api/answers") as unknown as [
    string,
    RequestInit,
  ];
  const sent = JSON.parse(shareCall[1].body as string);
  expect(sent.question).toBe("What is Sarvam 105B?");
  expect(sent.answer).toContain("Sarvam 105B");
});

it("loads a stored shared answer from ?a= without re-running the question", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    jsonResponse({
      id: "abc123",
      question: "What is Sarvam 105B?",
      answer: "Sarvam 105B is a 105B-parameter model [E1].",
      response_language: "en-IN",
      detected_language: "en-IN",
      citations: chatResponse().citations,
      related_documents: [],
      retrieval_metadata: chatResponse().retrieval_metadata,
      provider_used: true,
      created_at: "2027-01-01T08:00:00Z",
      share_path: "/?a=abc123",
    }),
  );

  render(
    <MemoryRouter initialEntries={["/?a=abc123"]}>
      <AskPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Shared answer")).toBeInTheDocument();
  expect(screen.getByText("What is Sarvam 105B?")).toBeInTheDocument();
  expect(
    screen.getByText(
      "This is a saved answer someone shared. Ask a follow-up below, or ask your own question.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Your question")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ask your own question" })).toBeInTheDocument();
  expect(callsTo(fetchMock, "/api/answers/abc123")).toHaveLength(1);
  expect(fetchMock.mock.calls.some(([url]) => url === "/api/chat")).toBe(false);
});

it("renders follow-up suggestions and asks one when clicked", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChat(
    fetchMock,
    chatResponse({ follow_up_questions: ["What is Token Factory overview?"] }),
  );

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");
  expect(await screen.findByRole("link", { name: "E1" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "What is Token Factory overview?" }));
  await waitFor(() => {
    const chatCalls = fetchMock.mock.calls.filter(([url]) => url === "/api/chat");
    expect(chatCalls.length).toBe(2);
    const second = JSON.parse((chatCalls[1][1] as RequestInit).body as string);
    expect(second.question).toBe("What is Token Factory overview?");
    expect(second.history).toHaveLength(1);
  });
});

it("renders the evidence count with readable spacing", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const base = chatResponse();
  stubChat(fetchMock, {
    ...base,
    retrieval_metadata: { ...base.retrieval_metadata, candidate_count: 111, evidence_count: 6 },
  });

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");

  expect(await screen.findByText("6 of 111 candidates")).toBeInTheDocument();
});

it("keeps the composer and sends the shared answer as history for a follow-up", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const shared = {
    id: "abc123",
    question: "What is Sarvam 105B?",
    answer: "Sarvam 105B is a 105B-parameter model [E1].",
    response_language: "en-IN",
    detected_language: "en-IN",
    citations: chatResponse().citations,
    related_documents: [],
    retrieval_metadata: chatResponse().retrieval_metadata,
    provider_used: true,
    created_at: "2027-01-01T08:00:00Z",
    share_path: "/?a=abc123",
  };
  fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
    if (input === "/api/answers/abc123") return jsonResponse(shared);
    if (input === "/api/chat") {
      const sent = JSON.parse(init?.body as string) as { conversation_id?: string };
      return jsonResponse({ ...chatResponse(), conversation_id: sent.conversation_id ?? null });
    }
    return jsonResponse({ status: "recorded" });
  });

  render(
    <MemoryRouter initialEntries={["/?a=abc123"]}>
      <AskPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Shared answer")).toBeInTheDocument();
  await askQuestion("What is its context window?");

  await waitFor(() => {
    const chatCall = fetchMock.mock.calls.find(([url]) => url === "/api/chat");
    expect(chatCall).toBeTruthy();
    const sent = JSON.parse((chatCall as unknown as [string, RequestInit])[1].body as string);
    expect(sent.history).toEqual([{ question: shared.question, answer: shared.answer }]);
  });
});

it("shows the confidence level and reason with the answer metadata", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const base = chatResponse();
  stubChat(
    fetchMock,
    chatResponse({
      retrieval_metadata: {
        ...base.retrieval_metadata,
        confidence: {
          level: "high",
          score: 0.86,
          reason: "1 cited source(s), top semantic match 0.80, 4 keyword hit(s).",
        },
      },
    }),
  );

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");
  expect(await screen.findByRole("link", { name: "E1" })).toBeInTheDocument();
  const badge = screen.getByText("high confidence");
  expect(badge).toBeInTheDocument();
  expect(
    screen.getByText("1 cited source(s), top semantic match 0.80, 4 keyword hit(s)."),
  ).toBeInTheDocument();
  // Confidence sits above the answer body, not buried in the metadata footer.
  const answerHeading = screen.getByRole("heading", { name: "Answer" });
  expect(
    badge.compareDocumentPosition(answerHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it("keeps the language pill visual state in sync with aria-pressed", () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );

  const english = screen.getByRole("button", { name: "English" });
  const hindi = screen.getByRole("button", { name: "हिन्दी" });
  expect(english).toHaveAttribute("aria-pressed", "true");
  expect(english.className).toContain("bg-[#ffb48c]");
  expect(hindi).toHaveAttribute("aria-pressed", "false");
  expect(hindi.className).not.toContain("bg-[#ffb48c]");

  fireEvent.click(hindi);
  expect(hindi).toHaveAttribute("aria-pressed", "true");
  expect(hindi.className).toContain("bg-[#ffb48c]");
  expect(english).toHaveAttribute("aria-pressed", "false");
  expect(english.className).not.toContain("bg-[#ffb48c]");
});

it("keeps the answer actions in the answer bar and announces copy feedback", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  stubChat(fetchMock, chatResponse());
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );
  await askQuestion("What is Sarvam 105B?");
  expect(await screen.findByRole("link", { name: "E1" })).toBeInTheDocument();

  const copyButton = screen.getByRole("button", { name: "Copy link" });
  const actionsBar = copyButton.closest("div.rounded-xl");
  expect(actionsBar).not.toBeNull();
  expect(actionsBar?.className).toContain("bg-paper");
  expect(actionsBar?.className).not.toContain("sticky");
  expect(copyButton.closest("div.sticky")).toBeNull();
  expect(screen.getByRole("button", { name: "Share answer" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "New conversation" })).toBeInTheDocument();

  fireEvent.click(copyButton);
  expect(
    await screen.findByText("Link copied to clipboard."),
  ).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Link copied to clipboard.");
});

it("shows the three first-viewport paths, live stats and demo question chips", async () => {
  const fetchMock = vi.fn().mockImplementation(async (input: string) => {
    if (input === "/api/stats") {
      return jsonResponse({
        documents_total: 1515,
        sources_total: 12,
        sources_active: 12,
        models_total: 9,
        apis_total: 42,
        updates_total: 120,
        changes_total: 30,
        examples_total: 715,
        last_successful_sync_at: "2027-01-01T06:00:00Z",
        ingestion_job_counts: { completed: 5 },
        generated_at: "2027-01-01T06:05:00Z",
      });
    }
    if (input === "/api/chat") {
      return jsonResponse(chatResponse());
    }
    return jsonResponse({ status: "recorded" });
  });
  vi.stubGlobal("fetch", fetchMock);

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );

  const start = screen.getByRole("region", { name: "Start here" });
  expect(within(start).getByRole("button", { name: /Ask with citations/ })).toBeInTheDocument();
  expect(within(start).getByRole("link", { name: /Track changes/ })).toHaveAttribute(
    "href",
    "/updates",
  );
  expect(within(start).getByRole("link", { name: /Compare models/ })).toHaveAttribute(
    "href",
    "/compare",
  );

  const statsStrip = await within(start).findByLabelText("Knowledge base stats");
  expect(statsStrip).toHaveTextContent("1515 documents indexed");
  expect(statsStrip).toHaveTextContent("9 models");
  expect(statsStrip).toHaveTextContent("42 APIs");
  expect(statsStrip).toHaveTextContent("12 sources enabled");
  expect(statsStrip).toHaveTextContent("Last sync: 2027-01-01 06:00 UTC");

  // Demo questions are a single row of chips; clicking one asks it.
  const chip = within(start).getByRole("button", {
    name: "What is Sarvam-105B's context window?",
  });
  expect(chip.className).toContain("rounded-full");
  fireEvent.click(chip);
  await waitFor(() => expect(callsTo(fetchMock, "/api/chat")).toHaveLength(1));
});

it("focuses the composer from the Ask with citations path", () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  render(
    <MemoryRouter>
      <AskPage />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole("button", { name: /Ask with citations/ }));
  expect(screen.getByLabelText("Your question")).toHaveFocus();
});

it("keeps Ask a follow-up in the answer bar and returns to the composer", async () => {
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

  const followUp = screen.getByRole("button", { name: "Ask a follow-up" });
  const actionsBar = followUp.closest("div.rounded-xl");
  expect(actionsBar).not.toBeNull();
  expect(actionsBar?.className).toContain("bg-paper");
  expect(actionsBar?.className).not.toContain("sticky");
  expect(followUp.closest("div.sticky")).toBeNull();
  // No fixed bottom bar overlays the answer text.
  expect(document.querySelector("div.fixed")).toBeNull();

  fireEvent.click(followUp);
  expect(screen.getByLabelText("Your question")).toHaveFocus();
});
