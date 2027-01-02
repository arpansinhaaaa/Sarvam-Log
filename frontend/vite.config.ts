import { defineConfig } from "vitest/config";
import { loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import { ROUTE_META, SITEMAP_PATHS } from "./src/seo/routeMeta";
import { applyRouteMeta } from "./src/seo/applyRouteMeta";

// Sarvam Log frontend build configuration.
// - /api is proxied to the FastAPI backend in development (same-origin in production).
// - Tests run in jsdom with a per-file setup that loads jest-dom matchers.
// - __SITE_URL__ placeholders in index.html, robots.txt and sitemap.xml are
//   replaced at build time from VITE_SITE_URL (default: the live domain).
const DEFAULT_SITE_URL = "https://sarvamlog.mrsinhaaaa.in";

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
    enforce: "post",
    transformIndexHtml(html) {
      return html.replaceAll("__SITE_URL__", siteUrl);
    },
    generateBundle(_options, bundle) {
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robotsTxt(siteUrl) });
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml(siteUrl) });

      // Build-time prerender: every static route gets its own HTML file with
      // route-specific title, description, canonical, OG/Twitter tags and
      // JSON-LD. The app shell is identical, so React hydrates normally.
      const indexAsset = bundle["index.html"];
      if (!indexAsset || indexAsset.type !== "asset") return;
      const baseHtml = String(indexAsset.source);
      for (const path of SITEMAP_PATHS) {
        if (!ROUTE_META[path]) continue;
        const html = applyRouteMeta(baseHtml, path, siteUrl);
        if (path === "/") {
          indexAsset.source = html;
        } else {
          this.emitFile({
            type: "asset",
            fileName: `${path.slice(1)}/index.html`,
            source: html,
          });
        }
      }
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
        // Root feed endpoints are served by the backend, never the SPA shell.
        "/feed.xml": "http://localhost:8000",
        "/atom.xml": "http://localhost:8000",
        "/feed.json": "http://localhost:8000",
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/test/setup.ts"],
    },
  };
});
