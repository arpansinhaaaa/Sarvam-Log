import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

import { AdminFeedbackPage } from "./AdminFeedbackPage";
import { CaseStudyPage } from "./CaseStudyPage";
import { ChangesPage } from "./ChangesPage";
import { ComparePage } from "./ComparePage";
import { DeprecationsPage } from "./DeprecationsPage";
import { DigestPage } from "./DigestPage";
import { ErrorCodesPage } from "./ErrorCodesPage";
import { ExamplesPage } from "./ExamplesPage";
import { PlaygroundPage } from "./PlaygroundPage";
import { PricingPage } from "./PricingPage";
import { SourcesPage } from "./SourcesPage";
import { currentIsoWeek } from "../utils/week";
import type {
  DeprecationGuide,
  DigestResponse,
  ErrorCodePage,
  ExamplePage,
  FeedbackAnalytics,
  ModelCompareResponse,
  ModelPage,
  PricingPage as PricingPageData,
  Source,
  StatsResponse,
} from "../types";

function jsonResponse(body: unknown, init?: { status?: number }): Response {
  const status = init?.status ?? 200;
  return {
    ok: status < 400,
    status,
    headers: { get: () => null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function stubClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  return writeText;
}

afterEach(() => {
  window.sessionStorage.clear();
});

it("case study renders the build story and live metrics", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const stats: StatsResponse = {
    documents_total: 1515,
    sources_total: 12,
    sources_active: 12,
    models_total: 17,
    apis_total: 338,
    updates_total: 1200,
    changes_total: 42,
    examples_total: 715,
    pricing_total: 319,
    last_successful_sync_at: "2027-01-01T06:25:37Z",
    ingestion_job_counts: { completed: 2, completed_with_errors: 3 },
    generated_at: "2027-01-01T08:00:00Z",
  };
  fetchMock.mockResolvedValue(jsonResponse(stats));

  render(
    <MemoryRouter>
      <CaseStudyPage />
    </MemoryRouter>,
  );

  expect(screen.getByText("The problem was not a lack of documentation")).toBeInTheDocument();
  expect(screen.getByText("What I realised")).toBeInTheDocument();
  expect(screen.getByText("How it works")).toBeInTheDocument();
  expect(screen.getByText("Ingestion")).toBeInTheDocument();
  expect(screen.getByText("Citations")).toBeInTheDocument();
  expect(screen.getByText("Fixes that mattered")).toBeInTheDocument();
  expect(screen.getByText("Metrics")).toBeInTheDocument();
  expect(screen.getByText("References")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: /Sarvam Log, the developer intelligence/i })).toHaveAttribute(
    "src",
    "/og-image.webp",
  );
  expect(await screen.findByText("1515")).toBeInTheDocument();
  expect(screen.getByText("12 of 12")).toBeInTheDocument();
  expect(screen.getByText("17")).toBeInTheDocument();
  expect(screen.getByText("338")).toBeInTheDocument();
  expect(screen.getByText("Code examples (deduplicated)")).toBeInTheDocument();
  expect(screen.getByText("715")).toBeInTheDocument();
  expect(screen.getByText("Pricing entries")).toBeInTheDocument();
  expect(screen.getByText("319")).toBeInTheDocument();
  expect(screen.getByText("Sources enabled")).toBeInTheDocument();
});

it("deprecation guides render shutdown date, replacement and code changes", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const guide: DeprecationGuide = {
    id: "doc-1:0",
    deprecated_item: "GET /v1/old",
    kind: "api",
    deprecated_date: "2026-01-15",
    shutdown_date: "2026-06-30",
    replacement: "GET /v2/new",
    summary: "The GET /v1/old endpoint is deprecated and will be shut down on 2026-06-30.",
    code_changes: [{ language: "python", code: "client.get('/v2/new')" }],
    source_title: "Sarvam Changelog",
    url: "https://docs.sarvam.ai/changelog/2026/12/21",
    sources: [
      {
        source_title: "Sarvam Changelog",
        url: "https://docs.sarvam.ai/changelog/2026/12/21",
        last_verified_at: "2026-12-21T09:00:00Z",
      },
    ],
    category: "changelog",
    document_id: "doc-1",
    version_id: "ver-1",
    last_verified_at: "2026-12-21T09:00:00Z",
  };
  fetchMock.mockResolvedValue(
    jsonResponse({ items: [guide], meta: { page: 1, per_page: 20, total: 1 } }),
  );

  render(
    <MemoryRouter>
      <DeprecationsPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText("GET /v1/old")).toBeInTheDocument();
  expect(screen.getByText("2026-01-15")).toBeInTheDocument();
  expect(screen.getByText("2026-06-30")).toBeInTheDocument();
  expect(screen.getByText("GET /v2/new")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show python code change" }));
  expect(screen.getByText("client.get('/v2/new')")).toBeInTheDocument();
});

it("weekly digest renders top changes and updates the shareable week link", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const writeText = stubClipboard();
  const digest: DigestResponse = {
    week: "2026-W52",
    week_start: "2026-12-21T00:00:00Z",
    week_end: "2026-12-28T00:00:00Z",
    top_changes: [
      {
        id: "c:evt-1",
        kind: "changed",
        title: "Sarvam-105B",
        category: "model_doc",
        source_title: "Sarvam Docs",
        url: "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        summary: "2 line(s) changed.",
        summary_kind: "diff",
        detected_at: "2026-12-23T12:00:00Z",
        publication_date: "2026-12-21T10:00:00Z",
      },
    ],
    new_count: 2,
    changed_count: 1,
    by_category: { model_doc: 2, changelog: 1 },
    top_sources: [{ source_title: "Sarvam Docs", count: 3 }],
    share_path: "/digest?week=2026-W52",
    generated_at: "2027-01-01T08:00:00Z",
  };
  fetchMock.mockResolvedValue(jsonResponse(digest));

  render(
    <MemoryRouter initialEntries={["/digest?week=2026-W52"]}>
      <DigestPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Sarvam-105B")).toBeInTheDocument();
  expect(screen.getByText("2 line(s) changed.")).toBeInTheDocument();
  expect(screen.getByText("2026-W52")).toBeInTheDocument();
  expect(screen.getByText("21 December 2026 to 27 December 2026")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith("https://sarvamlog.mrsinhaaaa.in/digest?week=2026-W52"),
  );

  fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
  await waitFor(() => {
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("week=2026-W51"))).toBe(true);
  });
});

it("model comparison renders the side-by-side table and share link", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const writeText = stubClipboard();
  const models: ModelPage = {
    items: [
      {
        model_id: "sarvam-105b",
        name: "Sarvam-105B",
        description: null,
        category: "model_doc",
        capabilities: [],
        documented_languages: ["en-IN", "hi-IN"],
        modalities: ["text"],
        context_window: 128000,
        url: "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        document_id: "doc-1",
        indexed_at: "2026-12-23T12:00:00Z",
        last_changed_at: "2026-12-23T12:00:00Z",
      },
      {
        model_id: "sarvam-33b",
        name: "Sarvam-33B",
        description: null,
        category: "model_doc",
        capabilities: [],
        documented_languages: ["en-IN"],
        modalities: ["text"],
        context_window: 64000,
        url: "https://docs.sarvam.ai/api/token-factory/models/sarvam-33b",
        document_id: "doc-2",
        indexed_at: "2026-12-23T12:00:00Z",
        last_changed_at: "2026-12-23T12:00:00Z",
      },
    ],
    meta: { page: 1, per_page: 100, total: 2 },
    facets: { modalities: ["text"], languages: ["en-IN", "hi-IN"] },
  };
  const comparison: ModelCompareResponse = {
    items: [
      {
        model_id: "sarvam-105b",
        name: "Sarvam-105B",
        found: true,
        modalities: ["text"],
        context_window: 128000,
        documented_languages: ["en-IN", "hi-IN"],
        pricing: ["Sarvam-105B | Rs 10 per 1M tokens"],
        rate_limits: ["Sarvam-105B rate limit: 100 requests per minute"],
        status: "deprecated",
        status_note: "This model is deprecated.",
        status_url: "https://docs.sarvam.ai/changelog/2026/12/21",
        status_source_title: "Sarvam Changelog",
        url: "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        indexed_at: "2026-12-23T12:00:00Z",
        last_changed_at: "2026-12-23T12:00:00Z",
      },
      {
        model_id: "sarvam-33b",
        name: "Sarvam-33B",
        found: true,
        modalities: ["text"],
        context_window: 64000,
        documented_languages: ["en-IN"],
        pricing: [],
        rate_limits: [],
        status: "active",
        status_note: null,
        url: "https://docs.sarvam.ai/api/token-factory/models/sarvam-33b",
        indexed_at: "2026-12-23T12:00:00Z",
        last_changed_at: "2026-12-23T12:00:00Z",
      },
    ],
    missing_ids: [],
  };
  fetchMock.mockImplementation(async (input: string) => {
    if (input.includes("/api/models/compare")) return jsonResponse(comparison);
    return jsonResponse(models);
  });

  render(
    <MemoryRouter initialEntries={["/compare"]}>
      <ComparePage />
    </MemoryRouter>,
  );

  expect(await screen.findByText("128K tokens")).toBeInTheDocument();
  expect(screen.getByText("64K tokens")).toBeInTheDocument();
  expect(screen.getByText("Sarvam-105B | Rs 10 per 1M tokens")).toBeInTheDocument();
  expect(screen.getAllByText("not documented").length).toBeGreaterThan(0);
  expect(screen.getByText("This model is deprecated.")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Deprecation source: Sarvam Changelog" }),
  ).toHaveAttribute("href", "https://docs.sarvam.ai/changelog/2026/12/21");
  expect(screen.getByRole("region", { name: "Model comparison table" })).toBeInTheDocument();
  expect(screen.getByText(/Scroll sideways to compare all models/)).toBeInTheDocument();
  expect(screen.getAllByText("not documented")[0].className).toContain("text-muted");
  expect(screen.getByLabelText("Model 1").className).toContain("select-field");
  expect(screen.getByLabelText("Model 1").className).toContain("pr-11");

  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith(
      "https://sarvamlog.mrsinhaaaa.in/compare?models=sarvam-105b,sarvam-33b",
    ),
  );
});

it("pricing dashboard renders source-linked entries and filters by kind", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const page: PricingPageData = {
    items: [
      {
        id: "doc-1:0",
        kind: "price",
        label: "Sarvam-105B",
        value_text: "Sarvam-105B | Rs 10 per 1M tokens",
        source_title: "Sarvam API Pricing",
        url: "https://www.sarvam.ai/api-pricing",
        category: "pricing",
        document_id: "doc-1",
        version_id: "ver-1",
        last_verified_at: "2026-12-24T09:00:00Z",
      },
    ],
    meta: { page: 1, per_page: 20, total: 1 },
    summary: {
      total_entries: 1,
      sources_count: 1,
      last_verified_at: "2026-12-24T09:00:00Z",
      last_successful_sync_at: "2027-01-01T06:25:37Z",
    },
  };
  fetchMock.mockResolvedValue(jsonResponse(page));

  render(
    <MemoryRouter>
      <PricingPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Sarvam-105B | Rs 10 per 1M tokens")).toBeInTheDocument();
  expect(screen.getByText(/Sarvam API Pricing/)).toBeInTheDocument();
  expect(await screen.findByText("Last verified from source")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Rate limits" }));
  await waitFor(() => {
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("kind=rate_limit"))).toBe(true);
  });
});

it("error code lookup shows cause, fix, code tabs and source snippets", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const page: ErrorCodePage = {
    codes: [401, 403, 429],
    items: [
      {
        code: 401,
        title: "Unauthorized",
        cause: "Missing or invalid key.",
        fix: "Check the api-subscription-key header.",
        retryable: false,
        python_code: "print('401')",
        javascript_code: "console.log('401')",
        sources: [],
        last_verified_at: null,
      },
      {
        code: 429,
        title: "Too Many Requests",
        cause: "Rate limit exceeded.",
        fix: "Back off and retry.",
        retryable: true,
        python_code: "time.sleep(delay)",
        javascript_code: "await new Promise((r) => setTimeout(r, delay))",
        sources: [
          {
            source_title: "Authentication",
            url: "https://docs.sarvam.ai/api-reference/authentication",
            snippet: "Too many calls return 429 Too Many Requests.",
            last_verified_at: "2026-12-22T10:00:00Z",
          },
        ],
        last_verified_at: "2026-12-22T10:00:00Z",
      },
    ],
  };
  fetchMock.mockResolvedValue(jsonResponse(page));

  render(
    <MemoryRouter initialEntries={["/errors?code=429"]}>
      <ErrorCodesPage />
    </MemoryRouter>,
  );

  expect(await screen.findByRole("heading", { name: "429 Too Many Requests" })).toBeInTheDocument();
  expect(screen.getByText("Rate limit exceeded.")).toBeInTheDocument();
  expect(screen.getByText("time.sleep(delay)")).toBeInTheDocument();
  expect(screen.getByText("Too many calls return 429 Too Many Requests.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "JavaScript" }));
  expect(screen.getByText("await new Promise((r) => setTimeout(r, delay))")).toBeInTheDocument();
});

it("playground keeps the key in sessionStorage and calls api.sarvam.ai directly", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (input: string) => {
    if (input.startsWith("https://api.sarvam.ai")) {
      return jsonResponse({ choices: [{ message: { content: "Hello" } }] });
    }
    return jsonResponse({
      items: [],
      meta: { page: 1, per_page: 100, total: 0 },
      facets: { modalities: [], languages: [] },
    });
  });

  render(<PlaygroundPage />);

  fireEvent.change(screen.getByLabelText("Your Sarvam API key"), {
    target: { value: "sk-test-key" },
  });
  expect(window.sessionStorage.getItem("sarvam-log:playground-key")).toBe("sk-test-key");
  expect(window.localStorage.getItem("sarvam-log:playground-key")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Send request" }));

  expect(await screen.findByText("HTTP 200")).toBeInTheDocument();
  expect(screen.getByLabelText("Endpoint").className).toContain("select-field");
  const sarvamCall = fetchMock.mock.calls.find((call) =>
    String(call[0]).startsWith("https://api.sarvam.ai"),
  );
  expect(sarvamCall).toBeTruthy();
  const init = sarvamCall?.[1] as RequestInit;
  expect((init.headers as Record<string, string>)["api-subscription-key"]).toBe("sk-test-key");
  const apiCalls = fetchMock.mock.calls.filter((call) => String(call[0]).startsWith("/api/"));
  expect(apiCalls.every((call) => String(call[0]).startsWith("/api/models"))).toBe(true);
});

it("playground filters models by endpoint capability, sorts them and uses the catalogue for TTS", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const model = (model_id: string, modalities: string[], name = model_id) => ({
    model_id,
    name,
    description: null,
    category: "model_doc",
    capabilities: [],
    documented_languages: [],
    modalities,
    context_window: null,
    url: `https://docs.sarvam.ai/models/${model_id}`,
    document_id: model_id,
    indexed_at: null,
    last_changed_at: null,
  });
  fetchMock.mockImplementation(async (input: string) => {
    if (input.startsWith("https://api.sarvam.ai")) {
      return jsonResponse({ choices: [{ message: { content: "Hello" } }] });
    }
    return jsonResponse({
      items: [
        model("sarvam-105b", ["text"]),
        model("sarvam-105b-v2", ["text"]),
        model("embeddinggemma-2", ["embeddings"]),
        model("saaras:v3", ["asr"]),
        model("sarvam-vision", ["text", "vision"]),
        model("bulbul:v3", ["tts"]),
        model("bulbul:v4-flash", ["tts"]),
        model("sarvam-translate:v1", ["translation"]),
        model("sarvam-old", ["text"], "Sarvam Old (deprecated)"),
      ],
      meta: { page: 1, per_page: 100, total: 9 },
      facets: { modalities: [], languages: [] },
    });
  });

  render(<PlaygroundPage />);

  const modelSelect = (await screen.findByLabelText("Model")) as HTMLSelectElement;
  await waitFor(() => {
    expect(Array.from(modelSelect.options).map((option) => option.value)).toEqual([
      "sarvam-105b",
      "sarvam-105b-v2",
      "sarvam-old",
      "sarvam-vision",
    ]);
  });
  expect(
    Array.from(modelSelect.options).find((option) => option.value === "sarvam-old")?.textContent,
  ).toContain("DEPRECATED");

  fireEvent.change(screen.getByLabelText("Endpoint"), { target: { value: "tts" } });
  await waitFor(() => {
    expect(
      Array.from((screen.getByLabelText("Model") as HTMLSelectElement).options).map(
        (option) => option.value,
      ),
    ).toEqual(["bulbul:v3", "bulbul:v4-flash"]);
  });
  expect((screen.getByLabelText("Model") as HTMLSelectElement).value).toBe("bulbul:v3");
  expect((screen.getByLabelText("Request body (JSON)") as HTMLTextAreaElement).value).toContain(
    '"model": "bulbul:v3"',
  );
});

it("examples page renders code examples and filters by language", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const page: ExamplePage = {
    items: [
      {
        id: "doc-1:0",
        language: "python",
        code: "print('hello')",
        heading: "Chat",
        doc_title: "Chat completions",
        url: "https://docs.sarvam.ai/api-reference/chat",
        product: "chat",
        category: "api_reference",
        indexed_at: "2026-12-22T10:00:00Z",
      },
    ],
    meta: { page: 1, per_page: 20, total: 1 },
    facets: { languages: ["python", "bash"], products: ["chat"] },
    pages_count: 2,
  };
  fetchMock.mockResolvedValue(jsonResponse(page));

  render(
    <MemoryRouter>
      <ExamplesPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText("print('hello')")).toBeInTheDocument();
  expect(screen.getByText("Chat completions")).toBeInTheDocument();
  expect(await screen.findByText("1 example from 2 pages")).toBeInTheDocument();
  expect(screen.getByText(/Counts are deduplicated across pages/)).toBeInTheDocument();
  expect(screen.getByLabelText("Filter examples by product").className).toContain("select-field");

  fireEvent.click(await screen.findByRole("button", { name: "python" }));
  await waitFor(() => {
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("language=python"))).toBe(true);
  });
});

it("pricing renders parsed cells without raw markdown or pipes", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    jsonResponse({
      items: [
        {
          id: "doc-1:0",
          kind: "price",
          label: "Sarvam-105B",
          value_text: "Sarvam-105B · Rs 10 per 1M tokens",
          cells: ["Sarvam-105B", "Rs 10 per 1M tokens"],
          source_title: "Sarvam API Pricing",
          url: "https://www.sarvam.ai/api-pricing",
          category: "pricing",
          document_id: "doc-1",
          version_id: "ver-1",
          last_verified_at: "2026-12-24T09:00:00Z",
        },
      ],
      meta: { page: 1, per_page: 20, total: 1 },
      summary: {
        total_entries: 1,
        sources_count: 1,
        last_verified_at: "2026-12-24T09:00:00Z",
        last_successful_sync_at: "2027-01-01T06:25:37Z",
      },
    }),
  );

  render(
    <MemoryRouter>
      <PricingPage />
    </MemoryRouter>,
  );

  expect((await screen.findAllByText("Sarvam-105B")).length).toBeGreaterThan(0);
  expect(screen.getByText("Rs 10 per 1M tokens")).toBeInTheDocument();
  expect(screen.queryByText(/\|/)).not.toBeInTheDocument();
});

it("sources page explains health definitions and zero-document sources", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const source = (overrides: Partial<Source>): Source => ({
    id: "s1",
    url: "https://docs.sarvam.ai/",
    domain: "docs.sarvam.ai",
    title: "Sarvam Docs",
    category: "documentation",
    source_type: "index",
    reliability: "official",
    is_active: true,
    check_interval_hours: 6,
    last_checked_at: "2027-01-01T06:00:00Z",
    last_successful_sync_at: "2027-01-01T06:00:00Z",
    last_failure_at: null,
    document_count: 100,
    is_stale: false,
    is_failed: false,
    ...overrides,
  });
  fetchMock.mockResolvedValue(
    jsonResponse({
      items: [
        source({}),
        source({
          id: "s2",
          title: "Sarvam API Pricing",
          is_failed: true,
          last_failure_at: "2027-01-01T07:00:00Z",
        }),
        source({
          id: "s3",
          title: "Docs index",
          document_count: 0,
          is_stale: true,
          last_successful_sync_at: null,
        }),
      ],
      meta: { page: 1, per_page: 20, total: 3 },
      summary: {
        total_documents: 1515,
        total_sources: 12,
        active_sources: 12,
        healthy_sources: 4,
        zero_document_sources: 3,
        last_successful_sync_at: "2027-01-01T06:25:37Z",
        stale_sources: 8,
        failed_sources: 2,
        last_job_status: "completed",
        last_job_completed_at: "2027-01-01T06:25:37Z",
      },
    }),
  );

  render(
    <MemoryRouter>
      <SourcesPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Sources enabled")).toBeInTheDocument();
  expect(screen.getByText("Healthy")).toBeInTheDocument();
  expect(screen.getByText("Stale")).toBeInTheDocument();
  expect(screen.getByText("Failed")).toBeInTheDocument();
  expect(screen.getByText("Last successful run")).toBeInTheDocument();
  expect(screen.getByTestId("sources-health-definitions")).toHaveTextContent(
    /3 source\(s\) have 0 documents/,
  );
  expect(screen.getByText("0 docs · index/hub")).toBeInTheDocument();
  expect(screen.getAllByText("stale").length).toBeGreaterThan(0);
  expect(screen.getAllByText("failed").length).toBeGreaterThan(0);
});

it("changes page explains that first-time pages are baselines", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (input: string) => {
    if (input.startsWith("/api/sources")) {
      return jsonResponse({ items: [], meta: { page: 1, per_page: 100, total: 0 } });
    }
    return jsonResponse({ items: [], meta: { page: 1, per_page: 20, total: 0 } });
  });

  render(
    <MemoryRouter>
      <ChangesPage />
    </MemoryRouter>,
  );

  expect(
    await screen.findByText(/The first crawl of a page is a baseline/),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Filter changes by source").className).toContain("select-field");
});

it("admin feedback analytics sends the token header and renders totals", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const analytics: FeedbackAnalytics = {
    total: 3,
    by_type: { helpful: 1, not_helpful: 1, issue: 1 },
    helpful_rate: 0.5,
    daily: [{ date: "2027-01-01", helpful: 1, not_helpful: 1, issue: 1 }],
    recent_issues: [
      {
        question: "Why 429?",
        message: "Wrong citation",
        created_at: "2027-01-01T08:00:00Z",
        answer_reference: "conv-1",
      },
    ],
  };
  fetchMock.mockResolvedValue(jsonResponse(analytics));

  render(<AdminFeedbackPage />);

  fireEvent.change(screen.getByLabelText("Admin token"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Load analytics" }));

  expect(await screen.findByText("50%")).toBeInTheDocument();
  expect(screen.getByText("Wrong citation")).toBeInTheDocument();
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/admin/feedback/analytics");
  expect((init.headers as Record<string, string>)["X-Admin-Token"]).toBe("secret");
});

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function emptyDigest(week: string): DigestResponse {
  return {
    week,
    week_start: "2026-12-21T00:00:00Z",
    week_end: "2026-12-28T00:00:00Z",
    top_changes: [],
    new_count: 0,
    changed_count: 0,
    by_category: {},
    top_sources: [],
    share_path: `/digest?week=${week}`,
    generated_at: "2027-01-01T08:00:00Z",
  };
}

it("digest falls back to the current week for an invalid week link", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const current = currentIsoWeek();
  fetchMock.mockResolvedValue(jsonResponse(emptyDigest(current)));

  render(
    <MemoryRouter initialEntries={["/digest?week=not-a-week"]}>
      <DigestPage />
      <LocationProbe />
    </MemoryRouter>,
  );

  expect(await screen.findByText(/not a valid week link/)).toBeInTheDocument();
  await waitFor(() => {
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes(`week=${current}`))).toBe(true);
  });
  expect(screen.getByRole("button", { name: "Next week" })).toBeDisabled();
  expect(screen.getByTestId("location")).toHaveTextContent(`/digest?week=${current}`);
});

it("digest rejects a future week and disables Next at the current week", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const current = currentIsoWeek();
  fetchMock.mockResolvedValue(jsonResponse(emptyDigest(current)));

  render(
    <MemoryRouter initialEntries={["/digest?week=2099-W01"]}>
      <DigestPage />
      <LocationProbe />
    </MemoryRouter>,
  );

  expect(await screen.findByText(/in the future/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Next week" })).toBeDisabled();
  expect(screen.getByTestId("location")).toHaveTextContent(`/digest?week=${current}`);
});

it("error code pills and language tabs stay in sync with the URL", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const page: ErrorCodePage = {
    codes: [401, 403, 429],
    items: [
      {
        code: 401,
        title: "Unauthorized",
        cause: "Missing or invalid key.",
        fix: "Check the api-subscription-key header.",
        retryable: false,
        python_code: "print('401')",
        javascript_code: "console.log('401')",
        sources: [],
        last_verified_at: null,
      },
      {
        code: 429,
        title: "Too Many Requests",
        cause: "Rate limit exceeded.",
        fix: "Back off and retry.",
        retryable: true,
        python_code: "time.sleep(delay)",
        javascript_code: "await new Promise((r) => setTimeout(r, delay))",
        sources: [],
        last_verified_at: null,
      },
    ],
  };
  fetchMock.mockResolvedValue(jsonResponse(page));

  render(
    <MemoryRouter initialEntries={["/errors?code=429"]}>
      <ErrorCodesPage />
      <LocationProbe />
    </MemoryRouter>,
  );

  expect(await screen.findByRole("heading", { name: "429 Too Many Requests" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "401 Unauthorized" }));
  expect(await screen.findByRole("heading", { name: "401 Unauthorized" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "401 Unauthorized" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("button", { name: "429 Too Many Requests" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(screen.getByTestId("location")).toHaveTextContent("/errors?code=401");

  fireEvent.click(screen.getByRole("button", { name: "JavaScript" }));
  expect(screen.getByRole("button", { name: "401 Unauthorized" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("button", { name: "JavaScript" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  fireEvent.click(screen.getByRole("button", { name: "429 Too Many Requests" }));
  expect(await screen.findByRole("heading", { name: "429 Too Many Requests" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "429 Too Many Requests" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByTestId("location")).toHaveTextContent("/errors?code=429");
  expect(screen.getByText(/Sarvam's API expects the/)).toBeInTheDocument();
});

it("playground Clear key clears the input and sessionStorage", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    jsonResponse({
      items: [],
      meta: { page: 1, per_page: 100, total: 0 },
      facets: { modalities: [], languages: [] },
    }),
  );

  render(<PlaygroundPage />);
  const input = screen.getByLabelText("Your Sarvam API key") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "sk-test-key" } });
  expect(input.value).toBe("sk-test-key");
  expect(window.sessionStorage.getItem("sarvam-log:playground-key")).toBe("sk-test-key");

  fireEvent.click(screen.getByRole("button", { name: "Clear key" }));
  expect(input.value).toBe("");
  expect(window.sessionStorage.getItem("sarvam-log:playground-key")).toBeNull();
});

it("pricing filters sync with the URL and show active chips", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    jsonResponse({
      items: [],
      meta: { page: 1, per_page: 20, total: 0 },
      summary: {
        total_entries: 0,
        sources_count: 0,
        last_verified_at: null,
        last_successful_sync_at: null,
      },
    }),
  );

  render(
    <MemoryRouter initialEntries={["/pricing?kind=rate_limit"]}>
      <PricingPage />
      <LocationProbe />
    </MemoryRouter>,
  );

  await waitFor(() => {
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("kind=rate_limit"))).toBe(true);
  });
  expect(screen.getByRole("button", { name: /Kind: Rate limits/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "All" }));
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/pricing"));
  expect(screen.queryByRole("button", { name: /Kind: Rate limits/ })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Rate limits" }));
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent("/pricing?kind=rate_limit"),
  );
});

it("examples filters sync with the URL", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    jsonResponse({
      items: [],
      meta: { page: 1, per_page: 20, total: 0 },
      facets: { languages: ["python", "bash"], products: ["chat"] },
    }),
  );

  render(
    <MemoryRouter initialEntries={["/examples?language=python"]}>
      <ExamplesPage />
      <LocationProbe />
    </MemoryRouter>,
  );

  await waitFor(() => {
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("language=python"))).toBe(true);
  });
  expect(await screen.findByRole("button", { name: /Language: python/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "All languages" }));
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/examples"));
});

it("compare prevents selecting the same model twice", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const model = (id: string, name: string, index: number) => ({
    model_id: id,
    name,
    description: null,
    category: "model_doc",
    capabilities: [],
    documented_languages: ["en-IN"],
    modalities: ["text"],
    context_window: 128000,
    url: `https://docs.sarvam.ai/api/token-factory/models/${id}`,
    document_id: `doc-${index}`,
    indexed_at: "2026-12-23T12:00:00Z",
    last_changed_at: "2026-12-23T12:00:00Z",
  });
  const models = {
    items: [
      model("sarvam-105b", "Sarvam-105B", 1),
      model("sarvam-33b", "Sarvam-33B", 2),
      model("sarvam-7b", "Sarvam-7B", 3),
    ],
    meta: { page: 1, per_page: 100, total: 3 },
    facets: { modalities: ["text"], languages: ["en-IN"] },
  };
  const comparison: ModelCompareResponse = { items: [], missing_ids: [] };
  fetchMock.mockImplementation(async (input: string) => {
    if (input.includes("/api/models/compare")) return jsonResponse(comparison);
    return jsonResponse(models);
  });

  render(
    <MemoryRouter initialEntries={["/compare?models=sarvam-105b,sarvam-33b"]}>
      <ComparePage />
    </MemoryRouter>,
  );

  const model2 = (await screen.findByLabelText("Model 2")) as HTMLSelectElement;
  await waitFor(() => {
    const option105 = within(model2).getByRole("option", { name: /Sarvam-105B/ }) as HTMLOptionElement;
    expect(option105.disabled).toBe(true);
  });
  const option7 = within(model2).getByRole("option", { name: /Sarvam-7B/ }) as HTMLOptionElement;
  expect(option7.disabled).toBe(false);

  // Picking the model already in slot 1 is ignored, so no duplicate is sent.
  fireEvent.change(model2, { target: { value: "sarvam-105b" } });
  expect(model2.value).toBe("sarvam-33b");

  fireEvent.change(model2, { target: { value: "sarvam-7b" } });
  await waitFor(() => {
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(
      urls.some(
        (url) =>
          url.includes("ids=sarvam-105b%2Csarvam-7b") || url.includes("ids=sarvam-105b,sarvam-7b"),
      ),
    ).toBe(true);
  });
});

it("error code pills match the selected code on first load", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const item = (code: number, title: string) => ({
    code,
    title,
    cause: `Cause ${code}.`,
    fix: `Fix ${code}.`,
    retryable: code === 429,
    python_code: `print(${code})`,
    javascript_code: `console.log(${code})`,
    sources: [],
    last_verified_at: null,
  });
  const page: ErrorCodePage = {
    codes: [401, 403, 429],
    items: [item(401, "Unauthorized"), item(403, "Forbidden"), item(429, "Too Many Requests")],
  };
  fetchMock.mockResolvedValue(jsonResponse(page));

  render(
    <MemoryRouter initialEntries={["/errors"]}>
      <ErrorCodesPage />
    </MemoryRouter>,
  );

  expect(await screen.findByRole("heading", { name: "401 Unauthorized" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "401 Unauthorized" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("button", { name: "403 Forbidden" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

it("error code pills and content stay in sync across sequential clicks", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const item = (code: number, title: string) => ({
    code,
    title,
    cause: `Cause ${code}.`,
    fix: `Fix ${code}.`,
    retryable: code === 429,
    python_code: `print(${code})`,
    javascript_code: `console.log(${code})`,
    sources: [],
    last_verified_at: null,
  });
  const page: ErrorCodePage = {
    codes: [401, 403, 429],
    items: [item(401, "Unauthorized"), item(403, "Forbidden"), item(429, "Too Many Requests")],
  };
  fetchMock.mockResolvedValue(jsonResponse(page));

  render(
    <MemoryRouter initialEntries={["/errors"]}>
      <ErrorCodesPage />
    </MemoryRouter>,
  );

  expect(await screen.findByRole("heading", { name: "401 Unauthorized" })).toBeInTheDocument();
  for (const [code, title] of [
    [403, "Forbidden"],
    [429, "Too Many Requests"],
    [401, "Unauthorized"],
  ] as const) {
    fireEvent.click(screen.getByRole("button", { name: `${code} ${title}` }));
    expect(await screen.findByRole("heading", { name: `${code} ${title}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${code} ${title}` })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    for (const other of [401, 403, 429].filter((value) => value !== code)) {
      const otherTitle = page.items.find((entry) => entry.code === other)?.title ?? "";
      expect(screen.getByRole("button", { name: `${other} ${otherTitle}` })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    }
  }
});

it("shows a loading state immediately while a search is being applied", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const page: PricingPageData = {
    items: [
      {
        id: "doc-1:0",
        kind: "price",
        label: "Sarvam-105B",
        value_text: "Sarvam-105B | Rs 10 per 1M tokens",
        source_title: "Sarvam API Pricing",
        url: "https://www.sarvam.ai/api-pricing",
        category: "pricing",
        document_id: "doc-1",
        version_id: "ver-1",
        last_verified_at: "2026-12-24T09:00:00Z",
      },
    ],
    meta: { page: 1, per_page: 20, total: 1 },
    summary: {
      total_entries: 1,
      sources_count: 1,
      last_verified_at: "2026-12-24T09:00:00Z",
      last_successful_sync_at: "2027-01-01T06:25:37Z",
    },
  };
  fetchMock.mockResolvedValue(jsonResponse(page));

  render(
    <MemoryRouter>
      <PricingPage />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Sarvam-105B | Rs 10 per 1M tokens")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Search pricing and rate limits"), {
    target: { value: "sarvam" },
  });
  // The previous results are replaced by the skeleton immediately, before the
  // debounce fires, so stale results are never shown as current.
  expect(screen.getByTestId("list-skeleton")).toBeInTheDocument();
  expect(screen.queryByText("Sarvam-105B | Rs 10 per 1M tokens")).not.toBeInTheDocument();
});
