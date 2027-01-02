import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "../services/api";
import { listCacheKey, readListCache, writeListCache } from "../services/listCache";
import type { PageMeta, Paged } from "../types";

export type ListStatus = "loading" | "ready" | "error";

export interface PagedListState<T> {
  status: ListStatus;
  items: T[];
  total: number;
  page: number;
  error: ApiError | null;
  /** Response meta (page, per_page, total and any extra fields). */
  meta: PageMeta | null;
  /** Extra response fields beyond items/meta (facets, summary). */
  extra: Record<string, unknown> | null;
}

interface FetcherParams {
  page: number;
}

/**
 * Shared loader for paginated list endpoints (updates, models, apis, changes,
 * sources). Owns loading/error state, keeps only the latest response (stale
 * responses are ignored), and exposes pagination plus a retry control.
 *
 * `deps` re-trigger the fetch (e.g. search query, category filter); include
 * every value the fetcher depends on, in order.
 *
 * `cacheKey` opts the list into the stale-while-revalidate cache: a revisit
 * renders the last successful response immediately and revalidates quietly in
 * the background, so navigation between pages is instant. Successful fetches
 * refresh the cache; failures leave the last known good data on screen.
 */
export function usePagedList<T>(
  fetchPage: (params: FetcherParams) => Promise<Paged<T>>,
  deps: readonly unknown[],
  cacheKey?: string,
): PagedListState<T> & {
  setPage: (page: number) => void;
  reload: () => void;
} {
  const [state, setState] = useState<PagedListState<T>>({
    status: "loading",
    items: [],
    total: 0,
    page: 1,
    error: null,
    meta: null,
    extra: null,
  });
  const [requestedPage, setRequestedPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const requestIdRef = useRef(0);
  const fetchPageRef = useRef(fetchPage);
  fetchPageRef.current = fetchPage;

  // A filter or search change starts a new result set, so go back to page 1
  // before the fetch effect runs (no wasted request for the old page).
  const [prevDeps, setPrevDeps] = useState<readonly unknown[]>(deps);
  const depsChanged =
    deps.length !== prevDeps.length ||
    deps.some((value, index) => !Object.is(value, prevDeps[index]));
  if (depsChanged) {
    setPrevDeps(deps);
    setRequestedPage(1);
    // Never present the previous filter's results as current: the render that
    // applies the new filter shows the loading state immediately.
    setState((prev) => ({
      ...prev,
      status: "loading",
      items: [],
      total: 0,
      error: null,
      meta: null,
      extra: null,
    }));
  }

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    const key = cacheKey ? listCacheKey(cacheKey, deps, requestedPage) : undefined;
    const cached = key ? readListCache<T>(key) : undefined;

    setState((prev) => ({
      ...prev,
      status: cached ? "ready" : "loading",
      items: cached ? cached.items : [],
      total: cached ? cached.total : 0,
      error: null,
      page: requestedPage,
      meta: cached
        ? { page: cached.page, per_page: 0, total: cached.total }
        : null,
      extra: null,
    }));

    fetchPageRef.current({ page: requestedPage })
      .then((result) => {
        if (requestId !== requestIdRef.current) return; // a newer request superseded this one
        if (key) {
          writeListCache(key, result.items, result.meta.total, result.meta.page);
        }
        const { items, meta, ...extra } = result as Paged<T> & Record<string, unknown>;
        setState({
          status: "ready",
          items,
          total: meta.total,
          page: meta.page,
          error: null,
          meta,
          extra,
        });
      })
      .catch((error: unknown) => {
        if (requestId !== requestIdRef.current) return;
        const apiError =
          error instanceof ApiError
            ? error
            : new ApiError(0, "unknown_error", "An unexpected error occurred while loading data.");
        setState((prev) => ({
          ...prev,
          status: "error",
          items: [],
          error: apiError,
        }));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps is an explicit ordered list
  }, [...deps, requestedPage, reloadNonce]);

  const reload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  return { ...state, setPage: setRequestedPage, reload };
}
