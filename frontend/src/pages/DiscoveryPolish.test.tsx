// @ts-expect-error Node builtin is available in the Vitest runtime.
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { Badge } from "../components/Badge";
import { ListingToolbar } from "../components/ListingToolbar";
import { PageHeader } from "../components/PageHeader";
import { Pagination } from "../components/Pagination";
import { CaseStudyPage } from "./CaseStudyPage";
import { ComparePage } from "./ComparePage";
import { DeprecationsPage } from "./DeprecationsPage";
import { ErrorCodesPage } from "./ErrorCodesPage";
import { ExamplesPage } from "./ExamplesPage";
import { ModelsPage } from "./ModelsPage";
import { PlaygroundPage } from "./PlaygroundPage";
import { PricingPage } from "./PricingPage";
import type {
  DeprecationGuide,
  ErrorCodePage,
  ExampleItem,
  ExamplePage,
  ModelCompareResponse,
  ModelItem,
  ModelPage,
  PricingEntry,
  PricingPage as PricingPageData,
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

const SUMMARY = {
  total_entries: 1,
  price_total: 1,
  rate_limit_total: 0,
  limit_total: 0,
  sources_count: 1,
  last_verified_at: "2026-12-24T09:00:00Z",
  last_successful_sync_at: "2027-01-01T06:25:37Z",
};

function pricingEntry(overrides: Partial<PricingEntry> = {}): PricingEntry {
  return {
    id: "doc-1:0",
    kind: "price",
    label: "Sarvam-105B",
    group: "Sarvam-105B",
    item: "Input",
    value_text: "Sarvam-105B · Input · Rs 10 per 1M tokens",
    value_part: "Rs 10 per 1M tokens",
    cells: [],
    source_title: "Sarvam API Pricing",
    url: "https://www.sarvam.ai/api-pricing",
    category: "pricing",
    document_id: "doc-1",
    version_id: "ver-1",
    last_verified_at: "2026-12-24T09:00:00Z",
    ...overrides,
  };
}

function pricingPage(
  items: PricingEntry[],
  total = items.length,
  page = 1,
  overrides: Partial<PricingPageData> = {},
): PricingPageData {
  const groupsMap = new Map<string, PricingEntry[]>();
  for (const item of items) {
    const label = item.group || item.label;
    const existing = groupsMap.get(label);
    if (existing) existing.push(item);
    else groupsMap.set(label, [item]);
  }
  const groups = Array.from(groupsMap, ([group, groupItems]) => ({ group, items: groupItems }));
  return {
    items,
    groups,
    meta: { page, per_page: 20, total, total_groups: groups.length },
    summary: { ...SUMMARY, total_entries: total },
    ...overrides,
  };
}

function modelItem(overrides: Partial<ModelItem> = {}): ModelItem {
  return {
    model_id: "sarvam-105b",
    name: "Sarvam-105B",
    description: null,
    category: "model_doc",
    capabilities: [],
    documented_languages: ["en-IN"],
    modalities: ["text"],
    capability_tags: ["chat"],
    is_deprecated: false,
    context_window: 128000,
    url: "https://docs.sarvam.ai/models/sarvam-105b",
    document_id: "doc-1",
    indexed_at: "2026-12-23T12:00:00Z",
    last_changed_at: "2026-12-23T12:00:00Z",
    ...overrides,
  };
}

function modelPage(items: ModelItem[]): ModelPage {
  return {
    items,
    meta: { page: 1, per_page: 100, total: items.length },
    facets: { modalities: ["text"], languages: ["en-IN"] },
  };
}

function exampleItem(overrides: Partial<ExampleItem> = {}): ExampleItem {
  return {
    id: "doc-1:0",
    language: "python",
    code: "client = SarvamAI(api_subscription_key=key)",
    heading: "Chat",
    doc_title: "Chat completions",
    url: "https://docs.sarvam.ai/api-reference/chat",
    product: "Chat",
    category: "api_reference",
    indexed_at: "2026-12-22T10:00:00Z",
    ...overrides,
  };
}

function examplePage(
  items: ExampleItem[],
  overrides: Partial<ExamplePage> = {},
): ExamplePage {
  return {
    items,
    meta: { page: 1, per_page: 20, total: items.length },
    facets: { languages: ["python"], products: ["Chat"] },
    pages_count: 1,
    ...overrides,
  };
}

function deprecationGuide(overrides: Partial<DeprecationGuide> = {}): DeprecationGuide {
  return {
    id: "doc-1:0",
    deprecated_item: "Sarvam-M",
    kind: "model",
    deprecated_date: "2026-03-01",
    shutdown_date: "2026-06-30",
    replacement: "sarvam-105b",
    summary: "Sarvam-M is deprecated; migrate to sarvam-105b.",
    code_changes: [],
    source_title: "Sarvam Changelog",
    url: "https://docs.sarvam.ai/changelog/1",
    sources: [
      {
        source_title: "Sarvam Changelog",
        url: "https://docs.sarvam.ai/changelog/1",
        last_verified_at: "2026-12-21T09:00:00Z",
      },
    ],
    category: "changelog",
    document_id: "doc-1",
    version_id: "ver-1",
    last_verified_at: "2026-12-21T09:00:00Z",
    ...overrides,
  };
}

function errorPage(): ErrorCodePage {
  const item = (code: number, title: string, sources: ErrorCodePage["items"][number]["sources"]) => ({
    code,
    title,
    cause: `Cause ${code}.`,
    fix: `Fix ${code}.`,
    retryable: code === 429,
    python_code: `print(${code})`,
    javascript_code: `console.log(${code})`,
    sources,
    last_verified_at: null,
  });
  return {
    codes: [401, 403, 429],
    items: [
      item(401, "Unauthorized", []),
      item(403, "Forbidden", []),
      item(429, "Too Many Requests", [
        {
          source_title: "Authentication",
          url: "https://docs.sarvam.ai/api-reference/authentication",
          snippet: "Too many calls return 429 Too Many Requests.",
          last_verified_at: "2026-12-22T10:00:00Z",
        },
        {
          source_title: "npm registry",
          url: "https://www.npmjs.com/package/sarvam",
          snippet: "npm package mentions 429.",
          last_verified_at: "2026-12-22T10:00:00Z",
        },
      ]),
    ],
  };
}

const DIGIT_LETTER_JOINS = [
  /Showing\d/,
  /Page\d+of/,
  /\dof\b/,
  /\dShowing/,
  /\dPage/,
  /of\d/,
  /\d(entries|examples|models|sources|updates|changes|guides|found|indexed)\b/i,
  /(entries|examples|models|sources|updates|changes|guides|found|indexed)\d/i,
];

function directText(element: Element): string {
  let text = "";
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
  }
  return text;
}

function assertNoDigitLetterJoins(container: HTMLElement) {
  const elements = [container, ...Array.from(container.querySelectorAll("*"))];
  for (const element of elements) {
    const text = directText(element);
    for (const pattern of DIGIT_LETTER_JOINS) {
      expect(text, `rendered text matched ${pattern}: ${text}`).not.toMatch(pattern);
    }
  }
}

afterEach(() => {
  window.sessionStorage.clear();
});

describe("pricing dashboard", () => {
  it("renders grouped numeric prices with one heading per group and group pagination", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const items = [
      pricingEntry({
        id: "p-1",
        group: "Sarvam-105B",
        label: "Sarvam-105B",
        item: "Input",
        value_part: "Rs 10 per 1M tokens",
        value_text: "Sarvam-105B · Input · Rs 10 per 1M tokens",
      }),
      pricingEntry({
        id: "p-2",
        group: "Sarvam-105B",
        label: "Sarvam-105B",
        item: "Output",
        value_part: "Rs 20 per 1M tokens",
        value_text: "Sarvam-105B · Output · Rs 20 per 1M tokens",
      }),
      pricingEntry({
        id: "p-3",
        group: "Sarvam-Translate",
        label: "Sarvam-Translate",
        item: "Input",
        value_part: "Rs 5 per 1M tokens",
        value_text: "Sarvam-Translate · Input · Rs 5 per 1M tokens",
      }),
    ];
    fetchMock.mockResolvedValue(
      jsonResponse(
        pricingPage(items, 3, 1, {
          summary: {
            ...SUMMARY,
            total_entries: 3,
            price_total: 3,
            rate_limit_total: 0,
            limit_total: 0,
          },
        }),
      ),
    );

    const { container } = render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Showing 1–2 of 2 groups")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
    // The filter bar is not sticky.
    expect(document.querySelector(".sticky")).toBeNull();
    expect(screen.getAllByRole("heading", { name: "Sarvam-105B" })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { name: "Sarvam-Translate" })).toHaveLength(1);

    const cards = screen.getAllByRole("listitem");
    expect(cards).toHaveLength(3);
    // The group heading already shows the model, so the card body does not repeat it.
    expect(within(cards[0]).queryByRole("heading")).not.toBeInTheDocument();
    expect(within(cards[0]).queryByText("Sarvam-105B")).not.toBeInTheDocument();
    expect(within(cards[0]).getByText("Input")).toBeInTheDocument();
    expect(within(cards[0]).getByText("Rs 10 per 1M tokens")).toBeInTheDocument();
    for (const card of cards) {
      expect(card.textContent ?? "").toMatch(/(₹|Rs\.?|INR|USD|\$)\s*\d/);
    }
    // No error-code, setup, language or MB prose on the Pricing page.
    expect(container.textContent ?? "").not.toMatch(
      /401|429|Step 1|pip install|11 languages|5 MB|per request|credits|Free tier/i,
    );
    // Tabs show the summary counts.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "All" }).textContent).toContain("3");
    });
    expect(screen.getByRole("button", { name: "Pricing" }).textContent).toContain("3");
    expect(screen.getByRole("button", { name: "Rate limits" }).textContent).toContain("0");
    expect(screen.getByRole("button", { name: "Limits" }).textContent).toContain("0");
    assertNoDigitLetterJoins(container);
  });

  it("puts rate limits and input limits in their own tabs and requests the matching kind", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const summary = {
      ...SUMMARY,
      total_entries: 3,
      price_total: 1,
      rate_limit_total: 1,
      limit_total: 1,
    };
    fetchMock.mockImplementation(async (input: string) => {
      if (input.includes("kind=rate_limit")) {
        return jsonResponse(
          pricingPage(
            [
              pricingEntry({
                id: "rate-1",
                kind: "rate_limit",
                group: "Sarvam-105B",
                label: "Sarvam-105B",
                item: "Requests",
                value_part: "100 requests per minute",
                value_text: "Rate limit: 100 requests per minute",
              }),
            ],
            1,
            1,
            { summary },
          ),
        );
      }
      if (input.includes("kind=limit")) {
        return jsonResponse(
          pricingPage(
            [
              pricingEntry({
                id: "limit-1",
                kind: "limit",
                group: "Sarvam-105B",
                label: "Sarvam-105B",
                item: "Input limits",
                value_part: "4096 tokens",
                value_text: "Sarvam-105B · Input limits · 4096 tokens",
              }),
            ],
            1,
            1,
            { summary },
          ),
        );
      }
      return jsonResponse(pricingPage([pricingEntry({ id: "p-1" })], 1, 1, { summary }));
    });

    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Sarvam-105B" })).toBeInTheDocument();
    expect(screen.getByText("Price")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "All" }).textContent).toContain("3");
    });
    expect(screen.getByRole("button", { name: "Pricing" }).textContent).toContain("1");
    expect(screen.getByRole("button", { name: "Rate limits" }).textContent).toContain("1");
    expect(screen.getByRole("button", { name: "Limits" }).textContent).toContain("1");

    fireEvent.click(screen.getByRole("button", { name: "Rate limits" }));
    expect(await screen.findByText("Rate limit")).toBeInTheDocument();
    expect(screen.getByText("100 requests per minute")).toBeInTheDocument();
    expect(screen.queryByText("Price")).not.toBeInTheDocument();
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(urls.some((url) => url.includes("kind=rate_limit"))).toBe(true);
    });

    fireEvent.click(screen.getByRole("button", { name: "Limits" }));
    expect(await screen.findByText("Limit")).toBeInTheDocument();
    expect(screen.getByText("4096 tokens")).toBeInTheDocument();
    expect(screen.queryByText("Rate limit")).not.toBeInTheDocument();
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(urls.some((url) => url.includes("kind=limit"))).toBe(true);
    });

    fireEvent.click(screen.getByRole("button", { name: "Pricing" }));
    expect(await screen.findByText("Price")).toBeInTheDocument();
    expect(screen.getByText("Rs 10 per 1M tokens")).toBeInTheDocument();
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(urls.some((url) => url.includes("kind=price"))).toBe(true);
    });
  });

  it("renders the API total without client-side dedupe drift", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const first = pricingEntry({ id: "dup-1" });
    const second = pricingEntry({ id: "dup-2" });
    fetchMock.mockResolvedValue(jsonResponse(pricingPage([first, second], 2)));

    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>,
    );

    expect(await screen.findAllByText("Rs 10 per 1M tokens")).toHaveLength(2);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("2 entries")).toBeInTheDocument();
    expect(screen.getByText("Showing 1–1 of 1 groups")).toBeInTheDocument();
  });

  it("paginates by model group so a group is never split across pages", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const page1 = pricingPage(
      [
        pricingEntry({
          id: "m1-a",
          group: "Model-1",
          label: "Model-1",
          value_part: "Rs 1 per 1M tokens",
          value_text: "Model-1 · Input · Rs 1 per 1M tokens",
        }),
        pricingEntry({
          id: "m1-b",
          group: "Model-1",
          label: "Model-1",
          item: "Output",
          value_part: "Rs 2 per 1M tokens",
          value_text: "Model-1 · Output · Rs 2 per 1M tokens",
        }),
        pricingEntry({
          id: "m2-a",
          group: "Model-2",
          label: "Model-2",
          value_part: "Rs 3 per 1M tokens",
          value_text: "Model-2 · Input · Rs 3 per 1M tokens",
        }),
      ],
      10,
      1,
      { meta: { page: 1, per_page: 2, total: 10, total_groups: 5 } },
    );
    const page2 = pricingPage(
      [
        pricingEntry({
          id: "m3-a",
          group: "Model-3",
          label: "Model-3",
          value_part: "Rs 4 per 1M tokens",
          value_text: "Model-3 · Input · Rs 4 per 1M tokens",
        }),
      ],
      10,
      2,
      { meta: { page: 2, per_page: 2, total: 10, total_groups: 5 } },
    );
    fetchMock.mockImplementation(async (input: string) => {
      const page = new URL(input, "http://localhost").searchParams.get("page");
      return page === "2" ? jsonResponse(page2) : jsonResponse(page1);
    });

    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Showing 1–2 of 5 groups")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "Model-1" })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { name: "Model-2" })).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: "Model-3" })).toBeInTheDocument();
    expect(screen.getByText("Showing 3–4 of 5 groups")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
  });

  it("uses pill-shaped 44px filter chips", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(jsonResponse(pricingPage([pricingEntry()], 1)));

    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>,
    );

    const rateLimits = await screen.findByRole("button", { name: "Rate limits" });
    expect(rateLimits.className).toContain("min-h-11");
    expect(rateLimits.className).toContain("rounded-full");
    expect(rateLimits.className).toContain("pill");
  });
});

describe("deprecation guides", () => {
  it("renders one card per item with merged sources, date, replacement and note", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const first = deprecationGuide({
      id: "doc-1:0",
      deprecated_item: "Sarvam-M",
      replacement: null,
      sources: [
        {
          source_title: "Sarvam Changelog",
          url: "https://docs.sarvam.ai/changelog/1",
          last_verified_at: "2026-12-21T09:00:00Z",
        },
      ],
    });
    const second = deprecationGuide({
      id: "doc-2:0",
      deprecated_item: "Sarvam-M (deprecated)",
      replacement: "sarvam-105b",
      summary: "Sarvam-M is deprecated; migrate to sarvam-105b for new integrations.",
      sources: [
        {
          source_title: "Sarvam Model Docs",
          url: "https://docs.sarvam.ai/models/sarvam-m",
          last_verified_at: "2026-12-22T09:00:00Z",
        },
      ],
    });
    fetchMock.mockResolvedValue(
      jsonResponse({
        items: [first, second],
        meta: { page: 1, per_page: 20, total: 2 },
      }),
    );

    render(
      <MemoryRouter>
        <DeprecationsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Sarvam-M")).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings).toHaveLength(1);
    const card = headings[0].closest("li") as HTMLElement;
    expect(within(card).getAllByRole("heading")).toHaveLength(1);
    expect(within(card).getByText("2026-03-01")).toBeInTheDocument();
    expect(within(card).getByText("sarvam-105b")).toBeInTheDocument();
    expect(
      within(card).getByText("Sarvam-M is deprecated; migrate to sarvam-105b for new integrations."),
    ).toBeInTheDocument();
    expect(within(card).getAllByRole("link", { name: /View original source/ })).toHaveLength(2);
    expect(screen.getByText("Showing 1–1 of 1")).toBeInTheDocument();
  });

  it("shows not documented when replacement is unknown and hides an unknown date", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      jsonResponse({
        items: [
          deprecationGuide({
            deprecated_item: "Model IDs/saaras:v4",
            deprecated_date: null,
            shutdown_date: null,
            replacement: null,
            summary: "Model IDs/saaras:v4 is deprecated.",
          }),
        ],
        meta: { page: 1, per_page: 20, total: 1 },
      }),
    );

    render(
      <MemoryRouter>
        <DeprecationsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Model IDs/saaras:v4")).toBeInTheDocument();
    expect(screen.queryByText("Deprecated date")).not.toBeInTheDocument();
    expect(screen.getAllByText("not documented").length).toBeGreaterThanOrEqual(2);
  });

  it("renders the exact migration fixtures with their replacements", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const guides = [
      deprecationGuide({ id: "g1", deprecated_item: "Sarvam-M", replacement: "sarvam-105b" }),
      deprecationGuide({
        id: "g2",
        deprecated_item: "Model IDs/saaras:v4",
        replacement: "saaras:v4",
      }),
      deprecationGuide({ id: "g3", deprecated_item: "bulbul:v2", replacement: "bulbul:v3" }),
      deprecationGuide({ id: "g4", deprecated_item: "saarika", replacement: "saaras:v4" }),
    ];
    fetchMock.mockResolvedValue(
      jsonResponse({ items: guides, meta: { page: 1, per_page: 20, total: guides.length } }),
    );

    render(
      <MemoryRouter>
        <DeprecationsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Sarvam-M")).toBeInTheDocument();
    expect(screen.getByText("Model IDs/saaras:v4")).toBeInTheDocument();
    expect(screen.getByText("bulbul:v2")).toBeInTheDocument();
    expect(screen.getByText("saarika")).toBeInTheDocument();
    expect(screen.getAllByText("bulbul:v3").length).toBeGreaterThan(0);
    expect(screen.getAllByText("saaras:v4").length).toBeGreaterThan(0);
  });
});

describe("examples cookbook", () => {
  it("collapses duplicate snippets to one card with all source pages", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const first = exampleItem({
      id: "ex-1",
      doc_title: "Chat completions",
      url: "https://docs.sarvam.ai/api-reference/chat",
      sources: [
        {
          doc_title: "Chat completions",
          url: "https://docs.sarvam.ai/api-reference/chat",
          indexed_at: "2026-12-22T10:00:00Z",
        },
      ],
    });
    const second = exampleItem({
      id: "ex-2",
      doc_title: "Quickstart",
      url: "https://docs.sarvam.ai/quickstart",
      sources: [
        {
          doc_title: "Quickstart",
          url: "https://docs.sarvam.ai/quickstart",
          indexed_at: "2026-12-22T11:00:00Z",
        },
      ],
    });
    fetchMock.mockResolvedValue(
      jsonResponse(
        examplePage([first, second], {
          meta: { page: 1, per_page: 20, total: 2 },
          pages_count: 2,
        }),
      ),
    );

    const { container } = render(
      <MemoryRouter>
        <ExamplesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("client = SarvamAI(api_subscription_key=key)")).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings).toHaveLength(1);
    const card = headings[0].closest("li") as HTMLElement;
    expect(within(card).getAllByRole("heading")).toHaveLength(1);
    expect(within(card).getAllByRole("link", { name: /Source page:/ })).toHaveLength(2);
    expect(await screen.findByText("1 example from 2 pages")).toBeInTheDocument();
    assertNoDigitLetterJoins(container);
  });

  it("keeps model-name variants distinct and labels the model in the title", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const code = 'client = SarvamAI(model="sarvam-105b")';
    const first = exampleItem({
      id: "ex-1",
      code,
      model: "sarvam-105b",
      doc_title: "Chat completions",
      url: "https://docs.sarvam.ai/chat",
    });
    const second = exampleItem({
      id: "ex-2",
      code,
      model: "sarvam-33b",
      doc_title: "Chat completions",
      url: "https://docs.sarvam.ai/chat",
    });
    fetchMock.mockResolvedValue(
      jsonResponse(
        examplePage([first, second], {
          meta: { page: 1, per_page: 20, total: 2 },
          pages_count: 1,
        }),
      ),
    );

    render(
      <MemoryRouter>
        <ExamplesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Chat completions · sarvam-105b")).toBeInTheDocument();
    expect(screen.getByText("Chat completions · sarvam-33b")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    expect(await screen.findByText("2 examples from 1 page")).toBeInTheDocument();
  });

  it("searches 'client = SarvamAI' without showing identical cards", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const item = exampleItem({ id: "ex-1" });
    fetchMock.mockResolvedValue(jsonResponse(examplePage([item], { pages_count: 1 })));

    render(
      <MemoryRouter>
        <ExamplesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("client = SarvamAI(api_subscription_key=key)")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search code examples"), {
      target: { value: "client = SarvamAI" },
    });
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(urls.some((url) => url.includes("q=client"))).toBe(true);
    });
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
    expect(screen.getByText("1 example from 1 page")).toBeInTheDocument();
  });

  it("offers a searchable product filter when the product list is long", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const products = [
      "Chat",
      "Translate",
      "Text to Speech",
      "Speech to Text",
      "Vision",
      "Embeddings",
      "Document Intelligence",
      "Voice Agents",
      "Batch",
      "Fine-tuning",
      "SDK",
      "internal",
    ];
    fetchMock.mockResolvedValue(
      jsonResponse(
        examplePage([exampleItem()], {
          facets: {
            languages: ["python"],
            products,
            language_counts: { python: 1 },
            product_counts: Object.fromEntries(products.map((value) => [value, 1])),
          },
        }),
      ),
    );

    render(
      <MemoryRouter>
        <ExamplesPage />
      </MemoryRouter>,
    );

    const search = await screen.findByLabelText("Search products");
    const select = screen.getByLabelText("Filter examples by product") as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.value)).not.toContain("internal");
    fireEvent.change(search, { target: { value: "speech" } });
    expect(Array.from(select.options).map((option) => option.value)).toEqual([
      "all",
      "Text to Speech",
      "Speech to Text",
    ]);
  });
});

describe("playground model pickers", () => {
  const catalogue = [
    modelItem({
      model_id: "sarvam-105b",
      capability_tags: ["chat"],
      api_model_ids: ["sarvam-105b", "sarvam-105b-conversations"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "glm-5-3-flash",
      name: "GLM-5.3 Flash",
      capability_tags: ["chat"],
      api_model_ids: ["glm5.3-flash"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "gemma-4-31b",
      name: "Gemma 4 31B",
      capability_tags: ["chat", "vision"],
      modalities: ["text", "vision"],
      api_model_ids: ["gemma4"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "sarvam-vision",
      capability_tags: ["chat", "vision"],
      modalities: ["text", "vision"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "sarvam-old",
      capability_tags: ["chat"],
      is_deprecated: true,
    }),
    modelItem({
      model_id: "bulbul",
      name: "Bulbul",
      capability_tags: ["tts"],
      modalities: ["tts"],
      api_model_ids: ["bulbul:v4-flash", "bulbul:v3"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "saaras",
      name: "Saaras",
      capability_tags: ["stt"],
      modalities: ["asr"],
      api_model_ids: ["saaras:v4"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "saarika",
      capability_tags: ["translate", "stt"],
      modalities: ["asr"],
      api_model_ids: ["saarika:v2"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "mayura",
      name: "Mayura",
      capability_tags: ["translate"],
      modalities: ["translation"],
      api_model_ids: ["mayura:v1"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "sarvam-translate",
      name: "Sarvam Translate",
      capability_tags: ["translate"],
      modalities: ["translation"],
      api_model_ids: ["sarvam-translate:v1"],
      is_deprecated: false,
    }),
    modelItem({
      model_id: "embeddinggemma-2",
      capability_tags: ["embeddings"],
      modalities: ["embeddings"],
      is_deprecated: false,
    }),
  ];

  function optionValues(): string[] {
    return Array.from((screen.getByLabelText("Model") as HTMLSelectElement).options).map(
      (option) => option.value,
    );
  }

  it("lists only capability-matched catalogue models per endpoint in stable order", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(jsonResponse(modelPage(catalogue)));

    render(<PlaygroundPage />);

    await waitFor(() => {
      expect(optionValues()).toEqual([
        "gemma4",
        "glm5.3-flash",
        "sarvam-105b",
        "sarvam-old",
        "sarvam-vision",
      ]);
    });
    // Chat keeps one option per catalogue model: the primary documented API id.
    expect(optionValues()).not.toContain("sarvam-105b-conversations");
    const chatOptions = optionValues();
    for (const id of chatOptions) {
      const model = catalogue.find(
        (item) => item.model_id === id || item.api_model_ids?.includes(id),
      );
      expect(model?.capability_tags?.some((tag) => tag === "chat" || tag === "vision")).toBe(true);
    }
    expect(
      Array.from((screen.getByLabelText("Model") as HTMLSelectElement).options).find(
        (option) => option.value === "sarvam-old",
      )?.textContent,
    ).toContain("DEPRECATED");

    fireEvent.change(screen.getByLabelText("Endpoint"), { target: { value: "tts" } });
    await waitFor(() => {
      expect(optionValues()).toEqual(["bulbul:v3", "bulbul:v4-flash"]);
    });
    for (const id of optionValues()) {
      const model = catalogue.find((item) => item.api_model_ids?.includes(id));
      expect(model?.capability_tags).toContain("tts");
    }

    fireEvent.change(screen.getByLabelText("Endpoint"), { target: { value: "translate" } });
    await waitFor(() => {
      expect(optionValues()).toEqual(["mayura:v1", "sarvam-translate:v1"]);
    });
    for (const id of optionValues()) {
      expect(id).not.toMatch(/^(saaras|saarika)/i);
      expect(id).not.toContain("vision");
      const model = catalogue.find((item) => item.api_model_ids?.includes(id));
      expect(model?.capability_tags).toContain("translate");
    }
  });

  it("shows an inline image input only for vision chat models and builds image_url parts", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(jsonResponse(modelPage(catalogue)));

    render(<PlaygroundPage />);

    await waitFor(() => {
      expect(optionValues()).toContain("gemma4");
    });
    const bodyField = () =>
      (screen.getByLabelText("Request body (JSON)") as HTMLTextAreaElement).value;

    // Text-only chat model: no image input.
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "sarvam-105b" } });
    expect(screen.queryByText("Image input (vision model)")).not.toBeInTheDocument();

    // Vision chat model: image input appears.
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "gemma4" } });
    expect(screen.getByText("Image input (vision model)")).toBeInTheDocument();

    // Remote URLs are rejected with a clear error and leave the body unchanged.
    fireEvent.change(screen.getByLabelText("Or paste an inline image data URL"), {
      target: { value: "https://example.com/cat.png" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Use image" }));
    expect(screen.getByRole("alert").textContent).toContain("inline base64 image data URL");
    expect(bodyField()).not.toContain("image_url");

    // Inline base64 data URL adds an OpenAI-compatible image_url content part.
    fireEvent.change(screen.getByLabelText("Or paste an inline image data URL"), {
      target: { value: "data:image/png;base64,AAAA" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Use image" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByAltText("Selected image preview")).toHaveAttribute(
      "src",
      "data:image/png;base64,AAAA",
    );
    const parsed = JSON.parse(bodyField()) as {
      model: string;
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(parsed.model).toBe("gemma4");
    expect(parsed.messages[0].content).toEqual([
      { type: "text", text: "Hello" },
      { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
    ]);

    // Removing the image reverts to plain string content.
    fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
    expect(screen.queryByAltText("Selected image preview")).not.toBeInTheDocument();
    expect(JSON.parse(bodyField()).messages[0].content).toBe("Hello");

    // Switching to a text-only model clears the image and hides the input.
    fireEvent.change(screen.getByLabelText("Or paste an inline image data URL"), {
      target: { value: "data:image/png;base64,AAAA" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Use image" }));
    expect(bodyField()).toContain("image_url");
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "sarvam-105b" } });
    expect(screen.queryByText("Image input (vision model)")).not.toBeInTheDocument();
    expect(bodyField()).not.toContain("image_url");
    expect(JSON.parse(bodyField()).messages[0].content).toBe("Hello");
  });

  it("uses only catalogue models and never hardcodes model ids", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      jsonResponse(
        modelPage([
          modelItem({
            model_id: "custom-chat:v1",
            name: "Custom Chat",
            capability_tags: ["chat"],
            modalities: ["text"],
          }),
        ]),
      ),
    );

    render(<PlaygroundPage />);

    await waitFor(() => {
      expect(optionValues()).toEqual(["custom-chat:v1"]);
      expect(
        (screen.getByLabelText("Request body (JSON)") as HTMLTextAreaElement).value,
      ).toContain('"model": "custom-chat:v1"');
    });
    const body = (screen.getByLabelText("Request body (JSON)") as HTMLTextAreaElement).value;
    expect(body).not.toContain("sarvam-105b");
    expect(body).not.toContain("bulbul");
  });

  it("shows no hardcoded model id when the catalogue is empty", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(jsonResponse(modelPage([])));

    render(<PlaygroundPage />);

    await waitFor(() => {
      const options = Array.from((screen.getByLabelText("Model") as HTMLSelectElement).options);
      expect(options.map((option) => option.value)).toEqual([""]);
    });
    const body = (screen.getByLabelText("Request body (JSON)") as HTMLTextAreaElement).value;
    expect(body).not.toContain("sarvam-105b");
    expect(body).not.toContain("bulbul");
  });
});

describe("error code lookup", () => {
  it("updates the pill highlight and content in the same render", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(jsonResponse(errorPage()));

    render(
      <MemoryRouter initialEntries={["/errors?code=429"]}>
        <ErrorCodesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "429 Too Many Requests" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "401 Unauthorized" }));
    // No await: the pill and the content must change in the same render.
    expect(screen.getByRole("button", { name: "401 Unauthorized" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "429 Too Many Requests" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("heading", { name: "401 Unauthorized" })).toBeInTheDocument();
    expect(screen.getByText("Cause 401.")).toBeInTheDocument();
  });

  it("excludes npm and registry sources while keeping Sarvam API docs", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(jsonResponse(errorPage()));

    render(
      <MemoryRouter initialEntries={["/errors?code=429"]}>
        <ErrorCodesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Too many calls return 429 Too Many Requests.")).toBeInTheDocument();
    expect(screen.queryByText("npm package mentions 429.")).not.toBeInTheDocument();
    expect(screen.getByText("Authentication")).toBeInTheDocument();
  });

  it("uses pill-shaped 44px error code pills", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(jsonResponse(errorPage()));

    render(
      <MemoryRouter initialEntries={["/errors?code=429"]}>
        <ErrorCodesPage />
      </MemoryRouter>,
    );

    const pill = await screen.findByRole("button", { name: "429 Too Many Requests" });
    expect(pill.className).toContain("min-h-11");
    expect(pill.className).toContain("rounded-full");
    expect(pill.className).toContain("pill");
  });
});

describe("models and compare deprecation flags", () => {
  it("marks deprecated models from the catalogue flag on the Models page", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      jsonResponse(
        modelPage([
          modelItem({ model_id: "sarvam-105b", name: "Sarvam-105B", is_deprecated: false }),
          modelItem({
            model_id: "sarvam-old",
            name: "Sarvam Old",
            is_deprecated: true,
            document_id: "doc-old",
          }),
          modelItem({
            model_id: "sarvam-flag-false",
            name: "Sarvam Flag False (deprecated)",
            is_deprecated: false,
            document_id: "doc-flag",
          }),
        ]),
      ),
    );

    render(
      <MemoryRouter>
        <ModelsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Sarvam Old")).toBeInTheDocument();
    expect(screen.getByText("DEPRECATED")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Deprecated models" })).toBeInTheDocument();
    // The explicit is_deprecated=false flag wins over the name text.
    expect(screen.getByText("Sarvam Flag False (deprecated)")).toBeInTheDocument();
    expect(screen.getAllByText("DEPRECATED")).toHaveLength(1);
  });

  it("shows documented API model IDs on the Models page when they differ from the catalogue id", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      jsonResponse(
        modelPage([
          modelItem({
            model_id: "bulbul",
            name: "Bulbul",
            capability_tags: ["tts"],
            modalities: ["tts"],
            api_model_ids: ["bulbul:v4-flash", "bulbul:v3"],
          }),
          modelItem({
            model_id: "sarvam-105b",
            name: "Sarvam-105B",
            api_model_ids: ["sarvam-105b"],
            document_id: "doc-105b",
          }),
        ]),
      ),
    );

    render(
      <MemoryRouter>
        <ModelsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("API model IDs: bulbul:v4-flash, bulbul:v3")).toBeInTheDocument();
    // A single id identical to the catalogue id is not repeated.
    expect(screen.queryByText("API model IDs: sarvam-105b")).not.toBeInTheDocument();
  });

  it("shows DEPRECATED in Compare from the same flag and marks deprecated options", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const models = modelPage([
      modelItem({ model_id: "sarvam-105b", name: "Sarvam-105B", is_deprecated: false }),
      modelItem({
        model_id: "sarvam-old",
        name: "Sarvam Old",
        is_deprecated: true,
        document_id: "doc-old",
      }),
    ]);
    const comparison: ModelCompareResponse = {
      items: [
        {
          model_id: "sarvam-105b",
          name: "Sarvam-105B",
          found: true,
          modalities: ["text"],
          context_window: 128000,
          documented_languages: ["en-IN"],
          pricing: [],
          rate_limits: [],
          status: "active",
          is_deprecated: false,
          status_note: null,
          url: "https://docs.sarvam.ai/models/sarvam-105b",
          indexed_at: "2026-12-23T12:00:00Z",
          last_changed_at: "2026-12-23T12:00:00Z",
        },
        {
          model_id: "sarvam-old",
          name: "Sarvam Old",
          found: true,
          modalities: ["text"],
          context_window: 64000,
          documented_languages: ["en-IN"],
          pricing: [],
          rate_limits: [],
          status: "deprecated",
          is_deprecated: true,
          status_note: "This model is deprecated.",
          url: "https://docs.sarvam.ai/models/sarvam-old",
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
      <MemoryRouter initialEntries={["/compare?models=sarvam-105b,sarvam-old"]}>
        <ComparePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("This model is deprecated.")).toBeInTheDocument();
    expect(screen.getByText("DEPRECATED")).toBeInTheDocument();
    // The comparison table headers and row labels are not sticky.
    expect(document.querySelector(".sticky")).toBeNull();
    const model2 = screen.getByLabelText("Model 2") as HTMLSelectElement;
    const oldOption = Array.from(model2.options).find(
      (option) => option.value === "sarvam-old",
    );
    expect(oldOption?.textContent).toContain("DEPRECATED");
  });
});

describe("global listing polish", () => {
  it("renders PageHeader eyebrow with section-heading font and body text as written", () => {
    render(
      <PageHeader
        eyebrow="Catalogue"
        title="Model Explorer"
        description="Normal sentence case body."
      />,
    );
    const eyebrow = screen.getByText("Catalogue");
    expect(eyebrow.className).toContain("font-display");
    expect(eyebrow.className).toContain("font-[460]");
    expect(eyebrow.className).not.toContain("uppercase");
    const description = screen.getByText("Normal sentence case body.");
    expect(description.className).not.toContain("lowercase");
    expect(description.className).not.toContain("uppercase");
  });

  it("renders exact pagination text and 44px pill controls", () => {
    render(
      <Pagination page={1} perPage={20} total={319} onPageChange={() => undefined} />,
    );
    expect(screen.getByText("Showing 1–20 of 319")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 16")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" }).className).toContain("min-h-11");
    expect(screen.getByRole("button", { name: "Next" }).className).toContain("min-h-11");
  });

  it("gives badges and active filter chips a 44px pill shape", () => {
    render(
      <div>
        <Badge tone="accent">Price</Badge>
        <ListingToolbar
          activeFilters={[{ key: "kind", label: "Kind: Rate limits", onRemove: () => undefined }]}
          onClearAll={() => undefined}
        >
          <span>controls</span>
        </ListingToolbar>
      </div>,
    );

    const badge = screen.getByText("Price");
    expect(badge.className).toContain("min-h-11");
    expect(badge.className).toContain("rounded-full");
    expect(badge.className).toContain("pill");

    const chip = screen.getByRole("button", { name: /Kind: Rate limits/ });
    expect(chip.className).toContain("min-h-11");
    expect(chip.className).toContain("rounded-full");
    expect(chip.className).toContain("pill");
  });

  it("defines 44px pill and tap-target rules in the stylesheet", () => {
    const css = readFileSync("src/styles/index.css", "utf8");
    expect(css).toMatch(/\.pill,\s*\.chip\s*\{[^}]*min-height:\s*44px/s);
    expect(css).toMatch(/\.pill,\s*\.chip\s*\{[^}]*border-radius:\s*9999px/s);
    expect(css).toMatch(/button,\s*\[role="button"\][^{]*\{[^}]*min-height:\s*44px/s);
  });

  it("rejects digit-letter joins across listing pages", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (input: string) => {
      if (input.includes("/api/pricing")) {
        return jsonResponse(pricingPage([pricingEntry()], 319));
      }
      if (input.includes("/api/deprecations")) {
        return jsonResponse({
          items: [deprecationGuide()],
          meta: { page: 1, per_page: 20, total: 319 },
        });
      }
      if (input.includes("/api/examples")) {
        return jsonResponse(
          examplePage([exampleItem()], {
            meta: { page: 1, per_page: 20, total: 319 },
            pages_count: 12,
          }),
        );
      }
      if (input.includes("/api/models/compare")) {
        return jsonResponse({ items: [], missing_ids: [] } satisfies ModelCompareResponse);
      }
      if (input.includes("/api/models")) {
        return jsonResponse(
          modelPage([modelItem()]),
        );
      }
      if (input.includes("/api/error-codes")) {
        return jsonResponse(errorPage());
      }
      return jsonResponse({});
    });

    const pages = [
      <PricingPage />,
      <DeprecationsPage />,
      <ExamplesPage />,
      <ModelsPage />,
      <ErrorCodesPage />,
      <ComparePage />,
    ];

    for (const page of pages) {
      const { container, unmount } = render(
        <MemoryRouter initialEntries={["/errors?code=429"]}>{page}</MemoryRouter>,
      );
      await waitFor(() => {
        expect(container.textContent?.length ?? 0).toBeGreaterThan(0);
      });
      assertNoDigitLetterJoins(container);
      unmount();
    }
  });

  it("shows pricing, rate-limit and input-limit counts that agree with the Pricing tabs", async () => {
    const counts = { total_entries: 6, price_total: 3, rate_limit_total: 2, limit_total: 1 };
    const stats: StatsResponse = {
      documents_total: 10,
      sources_total: 2,
      sources_active: 2,
      models_total: 11,
      apis_total: 12,
      updates_total: 13,
      changes_total: 14,
      examples_total: 15,
      pricing_total: counts.price_total,
      rate_limit_total: counts.rate_limit_total,
      limit_total: counts.limit_total,
      last_successful_sync_at: "2027-01-01T06:25:37Z",
      ingestion_job_counts: { completed: 1 },
      generated_at: "2027-01-01T08:00:00Z",
    };
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (input: string) => {
      if (input.includes("/api/stats")) return jsonResponse(stats);
      return jsonResponse(
        pricingPage([pricingEntry()], counts.price_total, 1, {
          summary: { ...SUMMARY, ...counts },
        }),
      );
    });

    const caseStudy = render(
      <MemoryRouter>
        <CaseStudyPage />
      </MemoryRouter>,
    );

    const pricingMetric = (await screen.findByText("Pricing entries")).closest("div");
    expect(pricingMetric).not.toBeNull();
    expect(within(pricingMetric as HTMLElement).getByText(String(counts.price_total))).toBeInTheDocument();
    const rateMetric = screen.getByText("Rate-limit entries").closest("div");
    expect(within(rateMetric as HTMLElement).getByText(String(counts.rate_limit_total))).toBeInTheDocument();
    const limitMetric = screen.getByText("Input limits").closest("div");
    expect(within(limitMetric as HTMLElement).getByText(String(counts.limit_total))).toBeInTheDocument();
    caseStudy.unmount();

    render(
      <MemoryRouter>
        <PricingPage />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "All" })).toHaveTextContent(
        String(counts.total_entries),
      );
    });
    expect(screen.getByRole("button", { name: "Pricing" })).toHaveTextContent(
      String(counts.price_total),
    );
    expect(screen.getByRole("button", { name: "Rate limits" })).toHaveTextContent(
      String(counts.rate_limit_total),
    );
    expect(screen.getByRole("button", { name: "Limits" })).toHaveTextContent(
      String(counts.limit_total),
    );
  });
});
