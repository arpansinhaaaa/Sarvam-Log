import { expect, it } from "vitest";

import llmsText from "../../public/llms.txt?raw";

/** Every URL in llms.txt must point at a real page or feed on the site. */
const ALLOWED_PATHS = new Set([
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
  "/api/rss.xml",
  "/api/rss/changes.xml",
  "/sitemap.xml",
]);

it("llms.txt links only to real pages and feeds", () => {
  const urls = Array.from(
    llmsText.matchAll(/https:\/\/sarvamlog\.mrsinhaaaa\.in(\/[^\s)]*)?/g),
    (match) => match[1] ?? "/",
  );
  expect(urls.length).toBeGreaterThan(0);
  for (const path of urls) {
    expect(ALLOWED_PATHS.has(path), `unexpected llms.txt URL: ${path}`).toBe(true);
  }
  expect(llmsText).not.toContain("/api/feed.xml");
});
