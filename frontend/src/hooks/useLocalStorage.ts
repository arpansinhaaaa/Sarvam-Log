import { useCallback, useEffect, useState } from "react";

/**
 * localStorage-backed state. Reads lazily, persists on change, and tolerates
 * blocked or unavailable storage (private-mode browsers) by falling back to
 * in-memory state. Used for the current-session question history — the MVP
 * deliberately has no user accounts.
 */
export function useLocalStorage<T>(key: string, initialValue: T) {
  const [stored, setStored] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw !== null ? (JSON.parse(raw) as T) : initialValue;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(stored));
    } catch {
      // Storage unavailable: keep the in-memory value.
    }
  }, [key, stored]);

  const setValue = useCallback((value: T | ((prev: T) => T)) => {
    setStored(value);
  }, []);

  return [stored, setValue] as const;
}
