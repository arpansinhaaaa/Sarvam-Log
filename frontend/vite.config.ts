import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Sarvam Log frontend build configuration.
// - /api is proxied to the FastAPI backend in development (same-origin in production).
// - Tests run in jsdom with a per-file setup that loads jest-dom matchers.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // Trailing slash matters: "/api/" still proxies every data call
      // (/api/sources, /api/apis, ...) but no longer swallows the SPA route
      // /apis on direct navigation or refresh.
      "/api/": "http://localhost:8000",
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
