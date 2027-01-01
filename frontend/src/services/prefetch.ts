import { getApis, getChanges, getModels, getSources, getUpdates } from "./api";
import { listCacheKey, readListCache, writeListCache } from "./listCache";

/**
 * Route prefetch: primes the list cache with the default view of each list
 * page, under the same keys the pages use, so the click lands on cached data
 * and the network fetch becomes a background revalidation. Best-effort and
 * silent — a failed prefetch never surfaces; the page just fetches normally.
 * Filtered views are not primed (their keys depend on user input).
 */

const PRIMERS: Record<string, () => Promise<void>> = {
  "/updates": async () => {
    const key = listCacheKey("updates", ["all", ""], 1);
    if (readListCache(key)) return;
    const result = await getUpdates({ page: 1, perPage: 20, category: "all" });
    writeListCache(key, result.items, result.meta.total, result.meta.page);
  },
  "/models": async () => {
    const key = listCacheKey("models", ["", "all", "all", "all", "recent"], 1);
    if (readListCache(key)) return;
    const result = await getModels({ page: 1, perPage: 20, sort: "recent" });
    writeListCache(key, result.items, result.meta.total, result.meta.page);
  },
  "/apis": async () => {
    const key = listCacheKey("apis", ["", "all", "all"], 1);
    if (readListCache(key)) return;
    const result = await getApis({ page: 1, perPage: 20 });
    writeListCache(key, result.items, result.meta.total, result.meta.page);
  },
  "/changes": async () => {
    const key = listCacheKey("changes", ["all", "", "all"], 1);
    if (readListCache(key)) return;
    const result = await getChanges({ page: 1, perPage: 20, category: "all" });
    writeListCache(key, result.items, result.meta.total, result.meta.page);
  },
  "/sources": async () => {
    const key = listCacheKey("sources", [""], 1);
    if (readListCache(key)) return;
    const result = await getSources({ page: 1, perPage: 20 });
    writeListCache(key, result.items, result.meta.total, result.meta.page);
  },
};

/** Prime the default list view for a route; no-op for non-list routes. */
export function prefetchRoute(to: string): void {
  const prime = PRIMERS[to];
  if (prime) void prime().catch(() => {});
}

/** Prime every list route after first paint so section pages open on cached data. */
export function prefetchListRoutes(): void {
  // /apis is the heaviest list (338 docs); it stays hover/focus-only so the
  // first page load is not competing with a large background fetch.
  const routes = ["/updates", "/models", "/changes", "/sources"];
  routes.forEach((route, index) => {
    window.setTimeout(() => prefetchRoute(route), 400 + index * 250);
  });
}
