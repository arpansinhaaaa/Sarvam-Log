import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { useDebouncedValue } from "./useDebouncedValue";

/**
 * URL-synced filter state for listing pages.
 *
 * Defaults are omitted from the URL so the canonical view stays clean; every
 * non-default filter is shareable, survives reload, and restores on back/forward.
 * `defaults` must be a stable object (module-level constant).
 */
export function useUrlFilters<K extends string>(
  defaults: Record<K, string>,
): [Record<K, string>, (key: K, value: string) => void, () => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const values = {} as Record<K, string>;
  for (const key of Object.keys(defaults) as K[]) {
    values[key] = searchParams.get(key) ?? defaults[key];
  }

  const setFilter = useCallback(
    (key: K, value: string) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (!value || value === defaults[key]) params.delete(key);
          else params.set(key, value);
          return params;
        },
        { replace: true },
      );
    },
    [defaults, setSearchParams],
  );

  const clearAll = useCallback(() => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        for (const key of Object.keys(defaults) as K[]) params.delete(key);
        return params;
      },
      { replace: true },
    );
  }, [defaults, setSearchParams]);

  return [values, setFilter, clearAll];
}

/**
 * Search box state synced with a URL filter key. Typing updates the URL
 * immediately (replace, so no history spam) and the debounced value drives the
 * fetch; an external URL change (back/forward, Clear all) updates the input.
 */
export function useUrlSearch<K extends string>(
  key: K,
  urlValue: string,
  setFilter: (key: K, value: string) => void,
  delay = 300,
): { search: string; setSearch: (value: string) => void; query: string; pending: boolean } {
  const [search, setSearch] = useState(urlValue);
  const debounced = useDebouncedValue(search, delay);
  const query = debounced.trim();

  useEffect(() => {
    if (search.trim() !== urlValue) setFilter(key, search.trim());
  }, [search, urlValue, key, setFilter]);

  useEffect(() => {
    if (urlValue !== search.trim()) setSearch(urlValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to external URL changes
  }, [urlValue]);

  // True while the typed search has not been applied yet (debounce in flight).
  const pending = search.trim() !== query;
  return { search, setSearch, query, pending };
}
