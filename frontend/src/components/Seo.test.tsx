import { afterEach, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { SITE_URL, useJsonLd, useSeo } from "./Seo";
import { applyRouteMeta } from "../seo/applyRouteMeta";

function Page() {
  useSeo({
    title: "Pricing test title",
    description: "Pricing test description",
    path: "/pricing",
  });
  useJsonLd("test-faq", { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [] });
  return <p>page</p>;
}

afterEach(() => {
  document.head
    .querySelectorAll(
      'meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"], link[rel="alternate"], script#test-faq',
    )
    .forEach((element) => element.remove());
});

it("sets per-route title, description, canonical, Open Graph and Twitter tags", () => {
  render(<Page />);

  expect(document.title).toBe("Pricing test title");
  expect(
    document.head.querySelector('meta[name="description"]')?.getAttribute("content"),
  ).toBe("Pricing test description");
  expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
    `${SITE_URL}/pricing`,
  );
  expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe(
    "Pricing test title",
  );
  expect(
    document.head.querySelector('meta[property="og:description"]')?.getAttribute("content"),
  ).toBe("Pricing test description");
  expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(
    `${SITE_URL}/pricing`,
  );
  expect(document.head.querySelector('meta[name="twitter:title"]')?.getAttribute("content")).toBe(
    "Pricing test title",
  );
  expect(
    document.head.querySelector('meta[name="twitter:description"]')?.getAttribute("content"),
  ).toBe("Pricing test description");
  expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe(
    "index, follow",
  );
});

it("adds route JSON-LD and removes it on unmount", () => {
  const { unmount } = render(<Page />);
  const script = document.getElementById("test-faq");
  expect(script?.textContent).toContain('"FAQPage"');

  unmount();
  expect(document.getElementById("test-faq")).toBeNull();
});

it("ensures RSS, Atom and JSON feed alternate links in the document head", () => {
  render(<Page />);
  const alternates = Array.from(document.head.querySelectorAll('link[rel="alternate"]'));
  const byHref = new Map(alternates.map((link) => [link.getAttribute("href"), link]));
  expect(byHref.get("/feed.xml")?.getAttribute("type")).toBe("application/rss+xml");
  expect(byHref.get("/atom.xml")?.getAttribute("type")).toBe("application/atom+xml");
  expect(byHref.get("/feed.json")?.getAttribute("type")).toBe("application/feed+json");
});

it("preserves feed alternate links when prerendering route metadata", () => {
  const html = `<!doctype html><html><head><title>Old</title><meta name="description" content="old" /><link rel="canonical" href="https://example.com/" /><meta property="og:title" content="old" /><meta property="og:description" content="old" /><meta property="og:url" content="https://example.com/" /><meta name="twitter:title" content="old" /><meta name="twitter:description" content="old" /><link rel="alternate" type="application/rss+xml" title="Sarvam Log — What's New" href="/feed.xml" /><link rel="alternate" type="application/atom+xml" title="Sarvam Log — What's New (Atom)" href="/atom.xml" /><link rel="alternate" type="application/feed+json" title="Sarvam Log — What's New (JSON Feed)" href="/feed.json" /><script type="application/ld+json">{}</script></head><body></body></html>`;
  const out = applyRouteMeta(html, "/updates", "https://sarvamlog.mrsinhaaaa.in");
  expect(out).toContain('href="/feed.xml"');
  expect(out).toContain('href="/atom.xml"');
  expect(out).toContain('href="/feed.json"');
  expect(out).toContain('type="application/feed+json"');
});

it("adds missing feed alternate links when prerendering route metadata", () => {
  const html = `<!doctype html><html><head><title>Old</title><meta name="description" content="old" /><link rel="canonical" href="https://example.com/" /><meta property="og:title" content="old" /><meta property="og:description" content="old" /><meta property="og:url" content="https://example.com/" /><meta name="twitter:title" content="old" /><meta name="twitter:description" content="old" /><script type="application/ld+json">{}</script></head><body></body></html>`;
  const out = applyRouteMeta(html, "/updates", "https://sarvamlog.mrsinhaaaa.in");
  expect(out).toContain('href="/feed.xml"');
  expect(out).toContain('href="/atom.xml"');
  expect(out).toContain('href="/feed.json"');
});
