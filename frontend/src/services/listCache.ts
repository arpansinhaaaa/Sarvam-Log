/**
 * In-memory stale-while-revalidate cache for the paginated list endpoints.
 *
 * A Map per browser tab, keyed by (page key, filters, page number). A visit
 * renders the last successful response instantly and the hook revalidates in
 * the background, so navigating between pages no longer shows a loading
 * state for data that was just on screen. Entries are only written after a
 * successful fetch; no data is ever invented.
 */

interface CacheEntry {
  items: unknown[];
  total: number;
  page: number;
}

const cache = new Map<string, CacheEntry>();

/** Stable key for one list page under one set of filter dependencies. */
export function listCacheKey(base: string, deps: readonly unknown[], page: number): string {
  return `${base}|${JSON.stringify(deps)}|${page}`;
}

export function readListCache<T>(key: string): { items: T[]; total: number; page: number } | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  // Guard against a stale shape (only ever written by writeListCache).
  return { items: entry.items as T[], total: entry.total, page: entry.page };
}

export function writeListCache<T>(key: string, items: T[], total: number, page: number): void {
  cache.set(key, { items, total, page });
}

/** Test/teardown helper: drop every cached list page. */
export function clearListCache(): void {
  cache.clear();
}
