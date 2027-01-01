import { expect, it } from "vitest";

import { ROUTE_TITLES } from "../components/Seo";
import { applyRouteMeta } from "./applyRouteMeta";
import { ROUTE_META, SITEMAP_PATHS, buildJsonLd } from "./routeMeta";

const SITE = "https://sarvamlog.mrsinhaaaa.in";

it("every sitemap route has metadata and a matching route title", () => {
  for (const path of SITEMAP_PATHS) {
    const meta = ROUTE_META[path];
    expect(meta, `missing ROUTE_META for ${path}`).toBeTruthy();
    expect(meta.title.length).toBeGreaterThan(10);
    expect(meta.description.length).toBeGreaterThan(30);
    expect(ROUTE_TITLES[path]).toBe(meta.title);
  }
});

it("builds route-specific JSON-LD graphs", () => {
  const home = buildJsonLd("/", SITE) as { "@graph": { "@type": string }[] };
  expect(home["@graph"].map((node) => node["@type"])).toEqual(["WebSite", "WebApplication"]);

  const errors = buildJsonLd("/errors", SITE) as { "@graph": { "@type": string }[] };
  expect(errors["@graph"].map((node) => node["@type"])).toContain("FAQPage");

  const caseStudy = buildJsonLd("/case-study", SITE) as { "@graph": { "@type": string }[] };
  expect(caseStudy["@graph"].map((node) => node["@type"])).toContain("Article");
});

it("applies route metadata to the built HTML shell", () => {
  const shell = `<!doctype html><html><head>
    <title>Home</title>
    <meta name="description" content="Home description" />
    <link rel="canonical" href="${SITE}/" />
    <meta property="og:title" content="Home" />
    <meta property="og:description" content="Home description" />
    <meta property="og:url" content="${SITE}/" />
    <meta name="twitter:title" content="Home" />
    <meta name="twitter:description" content="Home description" />
    <script type="application/ld+json">{"@context":"https://schema.org"}</script>
  </head><body><div id="root"></div></body></html>`;

  const html = applyRouteMeta(shell, "/privacy", SITE);
  expect(html).toContain("<title>Privacy Policy | Sarvam Log</title>");
  expect(html).toContain(`<link rel="canonical" href="${SITE}/privacy" />`);
  expect(html).toContain(`<meta property="og:url" content="${SITE}/privacy" />`);
  expect(html).toContain('"@type": "WebPage"');
  expect(html).toContain(`"url": "${SITE}/privacy"`);
});
