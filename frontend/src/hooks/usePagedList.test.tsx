import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { usePagedList } from "./usePagedList";
import { listCacheKey, readListCache } from "../services/listCache";
import type { Paged } from "../types";

interface Row {
  id: string;
}

function paged(ids: string[]): Paged<Row> {
  return { items: ids.map((id) => ({ id })), meta: { page: 1, per_page: 20, total: ids.length } };
}

function ListHarness({
  fetchPage,
  cacheKey,
}: {
  fetchPage: (params: { page: number }) => Promise<Paged<Row>>;
  cacheKey?: string;
}) {
  const list = usePagedList<Row>(fetchPage, [], cacheKey);
  return (
    <div>
      <p data-testid="list-status">{list.status}</p>
      <ul>
        {list.items.map((row) => (
          <li key={row.id}>{row.id}</li>
        ))}
      </ul>
    </div>
  );
}

it("loads through the loading state on a first visit", async () => {
  const fetchMock = vi.fn().mockResolvedValue(paged(["row-1"]));

  render(<ListHarness fetchPage={fetchMock} cacheKey="first-visit" />);

  expect(screen.getByTestId("list-status")).toHaveTextContent("loading");
  await waitFor(() => expect(screen.getByText("row-1")).toBeInTheDocument());
  expect(screen.getByTestId("list-status")).toHaveTextContent("ready");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("renders the cached page instantly on a revisit and revalidates in the background", async () => {
  const firstFetch = vi.fn().mockResolvedValue(paged(["row-1"]));
  const firstMount = render(<ListHarness fetchPage={firstFetch} cacheKey="revisit" />);
  await waitFor(() => expect(screen.getByText("row-1")).toBeInTheDocument());
  firstMount.unmount();

  // The network hangs, but the cached page is on screen immediately.
  const hangingFetch = vi.fn().mockReturnValue(new Promise(() => {}));
  render(<ListHarness fetchPage={hangingFetch} cacheKey="revisit" />);

  expect(screen.getByText("row-1")).toBeInTheDocument();
  expect(screen.getByTestId("list-status")).toHaveTextContent("ready");
  // The revisit still refreshed in the background.
  expect(hangingFetch).toHaveBeenCalledTimes(1);
});

it("stores successful fetches in the cache for other consumers", async () => {
  const fetchMock = vi.fn().mockResolvedValue(paged(["row-1", "row-2"]));

  render(<ListHarness fetchPage={fetchMock} cacheKey="primed" />);
  await waitFor(() => expect(screen.getByText("row-1")).toBeInTheDocument());

  // The same entry a route prefetch would prime for the page's default view.
  const cached = readListCache<Row>(listCacheKey("primed", [], 1));
  expect(cached?.items.map((row) => row.id)).toEqual(["row-1", "row-2"]);
  expect(cached?.total).toBe(2);
});

function FilterHarness({
  fetchPage,
  filter,
}: {
  fetchPage: (params: { page: number }) => Promise<Paged<Row>>;
  filter: string;
}) {
  const list = usePagedList<Row>(fetchPage, [filter], "filter-reset");
  return (
    <button type="button" onClick={() => list.setPage(2)}>
      page 2
    </button>
  );
}

it("resets to page 1 when the filter deps change", async () => {
  const fetchMock = vi.fn().mockResolvedValue(paged(["row-1"]));
  const { rerender } = render(<FilterHarness fetchPage={fetchMock} filter="a" />);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith({ page: 1 }));

  fireEvent.click(screen.getByRole("button", { name: "page 2" }));
  await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith({ page: 2 }));

  fetchMock.mockClear();
  rerender(<FilterHarness fetchPage={fetchMock} filter="b" />);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith({ page: 1 }));
  expect(fetchMock).not.toHaveBeenCalledWith({ page: 2 });
});
