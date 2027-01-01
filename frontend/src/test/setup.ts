import { afterEach, beforeAll, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";

import { clearListCache } from "../services/listCache";

/**
 * Some Node runtimes expose an experimental `localStorage` global (Node's
 * webstorage, enabled with an invalid `--localstorage-file` path in this
 * environment) that shadows jsdom's Storage implementation with a bare object.
 * The app's storage-backed hooks and the cleanup below expect a working
 * Storage, so install one only when the environment's own is broken.
 */
beforeAll(() => {
  if (typeof window.localStorage?.clear !== "function") {
    const data = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return data.size;
      },
      key(index) {
        return [...data.keys()][index] ?? null;
      },
      getItem(key) {
        return data.get(String(key)) ?? null;
      },
      setItem(key, value) {
        data.set(String(key), String(value));
      },
      removeItem(key) {
        data.delete(String(key));
      },
      clear() {
        data.clear();
      },
    };
    Object.defineProperty(window, "localStorage", {
      value: storage,
      configurable: true,
      writable: true,
    });
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearListCache();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
