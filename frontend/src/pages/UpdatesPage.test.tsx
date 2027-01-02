import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

import { UpdatesPage } from "./UpdatesPage";
import type { Paged, UpdateItem } from "../types";

function renderUpdates(initialEntry = "/updates") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <UpdatesPage />
    </MemoryRouter>,
  );
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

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

function updateItem(overrides?: Partial<UpdateItem>): UpdateItem {
  return {
    id: "v:ver-2",
    kind: "new",
    title: "Sarvam 105B model documentation",
    category: "model_doc",
    source_title: "Sarvam AI docs",
    url: "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
    document_id: "doc-1",
    version_id: "ver-2",
    publication_date: "2026-12-01T10:00:00Z",
    detected_at: "2026-12-21T08:00:00Z",
    summary: "A new model documentation page was indexed from the official docs site.",
    summary_kind: "generated",
    change_event_id: null,
    ...overrides,
  };
}

function updatesPage(items: UpdateItem[], total = items.length): Paged<UpdateItem> {
  return { items, meta: { page: 1, per_page: 20, total } };
}

it("shows the loading state, then renders the updates feed from the API", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  // First render: the request is in flight.
  fetchMock.mockReturnValue(new Promise(() => {}));
  renderUpdates();
  expect(screen.getByTestId("list-skeleton")).toBeInTheDocument();

  // Re-render with a resolved response.
  fetchMock.mockResolvedValue(
    jsonResponse(
      updatesPage([
        updateItem(),
        updateItem({
          id: "c:chg-3",
          kind: "changed",
          title: "API pricing",
          category: "pricing",
          summary: "The pay-as-you-go table was updated.",
          summary_kind: "diff",
          publication_date: null,
        }),
      ]),
    ),
  );
  renderUpdates();

  const first = await screen.findByRole("link", { name: "Sarvam 105B model documentation" });
  expect(first).toHaveAttribute(
    "href",
    "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
  );
  expect(screen.getByText("Sarvam 105B model documentation").closest("a")).toBe(first);

  // Status and category badges: status is derived from the actual kind/category,
  // and the category badge uses the human-readable label, not the raw value.
  expect(screen.getByText("newly indexed")).toBeInTheDocument();
  expect(screen.getByText("updated")).toBeInTheDocument();
  expect(screen.queryByText("model_doc")).not.toBeInTheDocument();

  // Source metadata and an explicit link to the original source.
  expect(screen.getAllByText("Source: Sarvam AI docs")).toHaveLength(2);
  const sourceLinks = screen.getAllByRole("link", { name: "View original source" });
  expect(sourceLinks).toHaveLength(2);
  expect(sourceLinks[0]).toHaveAttribute(
    "href",
    "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
  );

  // Summaries are labelled by how they were produced.
  expect(screen.getByText("Generated summary:")).toBeInTheDocument();
  expect(screen.getByText("Diff summary:")).toBeInTheDocument();

  // Timestamps in UTC and a date group heading.
  expect(screen.getAllByText("2026-12-21 08:00 UTC").length).toBeGreaterThan(0);
  expect(screen.getByText("2026-12-01 10:00 UTC")).toBeInTheDocument();
  expect(screen.getByText("21 December 2026")).toBeInTheDocument();

  // Pagination totals from meta.
  expect(screen.getByText("Showing 1–2 of 2")).toBeInTheDocument();
});

it("shows the honest empty state when the feed has no items", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([])));

  renderUpdates();

  expect(await screen.findByText("No updates have been detected yet.")).toBeInTheDocument();
  expect(
    screen.getByText(/Nothing is shown here until a real update is indexed./),
  ).toBeInTheDocument();
});

it("shows the backend error with a retry control when the request fails", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    jsonResponse({ error: { code: "internal_error", message: "An internal error occurred." } }, { status: 500 }),
  );

  renderUpdates();

  expect(await screen.findByRole("alert")).toHaveTextContent("An internal error occurred.");
  const retry = screen.getByRole("button", { name: "Try again" });
  expect(retry).toBeInTheDocument();

  // Retry issues a new request.
  fetchMock.mockClear();
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([updateItem()])));
  fireEvent.click(retry);
  await screen.findByRole("link", { name: "Sarvam 105B model documentation" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("filters the feed by category using the backend's category parameter", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([])));

  renderUpdates();
  fireEvent.click(screen.getByRole("button", { name: "Pricing" }));

  await screen.findByText("No Pricing updates have been detected yet.");
  const [url] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
  expect(url).toBe("/api/updates?page=1&per_page=20&category=pricing");
});

it("offers a Website filter for the excluded website/SEO pages", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([])));

  renderUpdates();
  expect(screen.getByRole("button", { name: "Legal" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Website" }));

  await screen.findByText("No Website updates have been detected yet.");
  const [url] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
  expect(url).toBe("/api/updates?page=1&per_page=20&category=website");
});

it("links the RSS feed to the currently selected category", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([])));

  renderUpdates();
  const defaultFeed = screen.getByRole("link", { name: "RSS feed for All updates" });
  expect(defaultFeed).toHaveAttribute("href", "/feed.xml");
  expect(screen.getByRole("link", { name: "Atom feed for All updates" })).toHaveAttribute(
    "href",
    "/atom.xml",
  );
  expect(screen.getByRole("link", { name: "JSON feed for All updates" })).toHaveAttribute(
    "href",
    "/feed.json",
  );

  fireEvent.click(screen.getByRole("button", { name: "Changelog" }));
  const filteredFeed = screen.getByRole("link", { name: "RSS feed for Changelog updates" });
  expect(filteredFeed).toHaveAttribute("href", "/feed.xml?category=changelog");
  expect(screen.getByRole("link", { name: "Atom feed for Changelog updates" })).toHaveAttribute(
    "href",
    "/atom.xml?category=changelog",
  );
  expect(screen.getByRole("link", { name: "JSON feed for Changelog updates" })).toHaveAttribute(
    "href",
    "/feed.json?category=changelog",
  );
});

it("renders pagination and feed metadata without digit-letter text joins", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([updateItem()])));

  renderUpdates();
  await screen.findByRole("link", { name: "Sarvam 105B model documentation" });

  const text = document.body.textContent ?? "";
  expect(text).not.toMatch(/Showing\d/);
  expect(text).not.toMatch(/Page\d+of/);
  expect(text).not.toMatch(/\dof\b/);
  expect(text).toContain("Showing 1–1 of 1");
  expect(text).toContain("Page 1 of 1");
});

it("offers a Legal filter for legal pages", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([])));

  renderUpdates();
  fireEvent.click(screen.getByRole("button", { name: "Legal" }));

  await screen.findByText("No Legal updates have been detected yet.");
  const [url] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
  expect(url).toBe("/api/updates?page=1&per_page=20&category=legal");
});

it("removes the excerpt label and shows a release status for GitHub releases", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    jsonResponse(
      updatesPage([
        updateItem({
          id: "v:rel-1",
          title: "v1.2.0",
          category: "github_release",
          summary: "Raw source excerpt from the release notes.",
          summary_kind: "excerpt",
        }),
      ]),
    ),
  );

  renderUpdates();

  expect(await screen.findByRole("link", { name: "v1.2.0" })).toBeInTheDocument();
  expect(screen.getByText("release")).toBeInTheDocument();
  expect(screen.queryByText(/Excerpt from the source/i)).not.toBeInTheDocument();
  expect(screen.getByText("Raw source excerpt from the release notes.")).toBeInTheDocument();
});

it("searches updates, combines the query with the category filter, and restores results when cleared", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([updateItem()])));

  renderUpdates();
  await screen.findByRole("link", { name: "Sarvam 105B model documentation" });

  const search = screen.getByLabelText("Search updates");
  fireEvent.change(search, { target: { value: "sarvam" } });
  fireEvent.click(screen.getByRole("button", { name: "Pricing" }));

  await waitFor(
    () => {
      const urls = fetchMock.mock.calls.map(([url]) => url);
      expect(urls).toContain("/api/updates?page=1&per_page=20&category=pricing&q=sarvam");
    },
    { timeout: 1500 },
  );

  // Clearing the search keeps the selected category.
  fireEvent.change(search, { target: { value: "" } });

  await waitFor(
    () => {
      const urls = fetchMock.mock.calls.map(([url]) => url);
      expect(urls).toContain("/api/updates?page=1&per_page=20&category=pricing");
    },
    { timeout: 1500 },
  );
});

it("groups undated updates by UTC detection date without repeating a date heading", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    jsonResponse(
      updatesPage([
        updateItem({
          id: "v:a",
          title: "Newest item",
          detected_at: "2026-12-21T08:00:00Z",
          publication_date: null,
        }),
        updateItem({
          id: "v:b",
          title: "Older item",
          detected_at: "2026-12-20T09:00:00Z",
          publication_date: null,
        }),
        updateItem({
          id: "v:c",
          title: "Same day item",
          detected_at: "2026-12-21T01:00:00Z",
          publication_date: null,
        }),
      ]),
    ),
  );

  renderUpdates();
  await screen.findByRole("link", { name: "Newest item" });

  const headings = screen.getAllByRole("heading", { level: 2 });
  expect(headings.map((heading) => heading.textContent)).toEqual([
    "21 December 2026",
    "20 December 2026",
  ]);
});

it("resets to page 1 when the category filter changes", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([updateItem()], 40)));

  renderUpdates();
  await screen.findByRole("link", { name: "Sarvam 105B model documentation" });

  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(() => {
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).toContain("/api/updates?page=2&per_page=20&category=all");
  });

  fireEvent.click(screen.getByRole("button", { name: "Pricing" }));
  await waitFor(() => {
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).toContain("/api/updates?page=1&per_page=20&category=pricing");
  });
});

it("syncs the category filter with the URL and shows an active chip", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([updateItem()])));

  render(
    <MemoryRouter initialEntries={["/updates?category=changelog"]}>
      <UpdatesPage />
      <LocationProbe />
    </MemoryRouter>,
  );

  await waitFor(() => {
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls.some((url) => url.includes("category=changelog"))).toBe(true);
  });
  expect(screen.getByRole("button", { name: /Category: Changelog/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "All" }));
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/updates"));
  expect(screen.queryByRole("button", { name: /Category: Changelog/ })).not.toBeInTheDocument();
});
