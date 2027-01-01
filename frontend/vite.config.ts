import { defineConfig } from "vitest/config";
import { loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Sarvam Log frontend build configuration.
// - /api is proxied to the FastAPI backend in development (same-origin in production).
// - Tests run in jsdom with a per-file setup that loads jest-dom matchers.
// - __SITE_URL__ placeholders in index.html, robots.txt and sitemap.xml are
//   replaced at build time from VITE_SITE_URL (default: the live domain).
const DEFAULT_SITE_URL = "https://sarvamlog.mrsinhaaaa.in";
const SITEMAP_PATHS = [
  "/",
  "/updates",
  "/models",
  "/apis",
  "/changes",
  "/sources",
  "/case-study",
  "/digest",
  "/deprecations",
  "/compare",
  "/pricing",
  "/errors",
  "/playground",
  "/examples",
  "/about",
  "/terms",
  "/privacy",
];

function robotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

function sitemapXml(siteUrl: string): string {
  const lastmod = new Date().toISOString().slice(0, 10);
  const urls = SITEMAP_PATHS.map(
    (path) => `  <url><loc>${siteUrl}${path}</loc><lastmod>${lastmod}</lastmod></url>`,
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function siteUrlPlugin(siteUrl: string): Plugin {
  return {
    name: "sarvam-site-url",
    transformIndexHtml(html) {
      return html.replaceAll("__SITE_URL__", siteUrl);
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robotsTxt(siteUrl) });
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml(siteUrl) });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const siteUrl = (env.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");

  return {
    plugins: [react(), tailwindcss(), siteUrlPlugin(siteUrl)],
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
  };
});
