import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { UpdatesPage } from "./UpdatesPage";
import type { Paged, UpdateItem } from "../types";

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
  render(<UpdatesPage />);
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
  render(<UpdatesPage />);

  const first = await screen.findByRole("link", { name: "Sarvam 105B model documentation" });
  expect(first).toHaveAttribute(
    "href",
    "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
  );
  expect(screen.getByText("Sarvam 105B model documentation").closest("a")).toBe(first);

  // Kind, category and source metadata are shown.
  expect(screen.getByText("new")).toBeInTheDocument();
  expect(screen.getByText("changed")).toBeInTheDocument();
  expect(screen.getAllByText("Source: Sarvam AI docs")).toHaveLength(2);

  // Summaries are labelled by how they were produced.
  expect(screen.getByText("Generated summary:")).toBeInTheDocument();
  expect(screen.getByText("Diff summary:")).toBeInTheDocument();

  // Timestamps in UTC.
  expect(screen.getAllByText("2026-12-21 08:00 UTC").length).toBeGreaterThan(0);
  expect(screen.getByText("2026-12-01 10:00 UTC")).toBeInTheDocument();

  // Pagination totals from meta.
  expect(screen.getByText("Showing 1–2 of 2")).toBeInTheDocument();
});

it("shows the honest empty state when the feed has no items", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(jsonResponse(updatesPage([])));

  render(<UpdatesPage />);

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

  render(<UpdatesPage />);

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

  render(<UpdatesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Pricing" }));

  await screen.findByText("No Pricing updates have been detected yet.");
  const [url] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
  expect(url).toBe("/api/updates?page=1&per_page=20&category=pricing");
});
