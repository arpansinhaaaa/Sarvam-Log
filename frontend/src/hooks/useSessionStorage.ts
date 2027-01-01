import { useCallback, useEffect, useState } from "react";

/**
 * sessionStorage-backed state. Used for per-tab data such as the Ask question
 * history: it survives reloads in the same tab but does not leak into another
 * tab or a later session. Falls back to in-memory state when storage is blocked.
 */
export function useSessionStorage<T>(key: string, initialValue: T) {
  const [stored, setStored] = useState<T>(() => {
    try {
      const raw = window.sessionStorage.getItem(key);
      return raw !== null ? (JSON.parse(raw) as T) : initialValue;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(stored));
    } catch {
      // Storage unavailable: keep the in-memory value.
    }
  }, [key, stored]);

  const setValue = useCallback((value: T | ((prev: T) => T)) => {
    setStored(value);
  }, []);

  return [stored, setValue] as const;
}
