import { useLayoutEffect } from "react";

/** The site's canonical origin (the live domain; override with VITE_SITE_URL).
 *  Kept in one place: the Seo hook, sitemap and social metadata all agree. */
export const SITE_NAME = "Sarvam Log";
export const SITE_URL = (import.meta.env.VITE_SITE_URL ?? "https://sarvamlog.mrsinhaaaa.in").replace(/\/+$/, "");

/** Route -> document title, used by the layout so the correct title is set
 *  before a lazy page chunk has even loaded (no generic title flash). */
export const ROUTE_TITLES: Record<string, string> = {
  "/": "Sarvam Log — Developer Intelligence and Discovery Platform for Sarvam AI",
  "/updates": "What's New — Sarvam AI Updates & Changelog | Sarvam Log",
  "/models": "Sarvam AI Models — Model Explorer | Sarvam Log",
  "/apis": "Sarvam AI API Reference & Integration Guides | Sarvam Log",
  "/changes": "Sarvam AI Changelog — Change Tracker | Sarvam Log",
  "/sources": "Sarvam AI Documentation Sources — Source Explorer | Sarvam Log",
  "/case-study": "Case Study — How Sarvam Log Was Built | Sarvam Log",
  "/digest": "Weekly Digest — Top Sarvam AI Changes | Sarvam Log",
  "/deprecations": "Sarvam AI Deprecation & Migration Guides | Sarvam Log",
  "/compare": "Compare Sarvam AI Models — Modality, Context, Pricing | Sarvam Log",
  "/pricing": "Sarvam AI Pricing & Rate Limits — Source-Linked Dashboard | Sarvam Log",
  "/errors": "Sarvam AI API Error Codes — 401, 403, 429 Fixes | Sarvam Log",
  "/playground": "Sarvam AI API Playground — Bring Your Own Key | Sarvam Log",
  "/examples": "Sarvam AI Cookbook & Code Examples — Search | Sarvam Log",
  "/about": "About Sarvam Log — Developer Intelligence and Discovery Platform for Sarvam AI",
  "/terms": "Terms & Attribution | Sarvam Log",
  "/privacy": "Privacy Policy | Sarvam Log",
  "/admin/feedback": "Feedback Analytics — Sarvam Log Admin",
  "/404": "Page Not Found | Sarvam Log",
};

interface SeoOptions {
  /** Full document title for this route (unique per page). */
  title: string;
  /** Unique meta description, written for search and answer engines. */
  description: string;
  /** Route path for the canonical URL, e.g. "/sources". */
  path?: string;
  /** True only for non-content routes like 404. */
  noindex?: boolean;
}

function ensureElement(
  selector: string,
  tag: string,
  attribute: string,
  value: string,
): HTMLElement {
  let element = document.head.querySelector<HTMLElement>(selector);
  if (!element) {
    element = document.createElement(tag);
    element.setAttribute(attribute, value);
    document.head.append(element);
  }
  return element;
}

function setMeta(selector: string, attribute: string, name: string, content: string): void {
  const element = ensureElement(selector, "meta", attribute, name);
  element.setAttribute("content", content);
}

/**
 * Per-route document metadata for search and answer engines: unique title,
 * unique description, canonical URL, Open Graph and Twitter card tags on every
 * page of this single-page application. Runs in a layout effect so the title
 * and tags are updated before paint (no generic title flash). The title
 * restores when the route unmounts so history entries and stale tabs never
 * carry another page's identity.
 */
export function useSeo({ title, description, path = "/", noindex = false }: SeoOptions): void {
  useLayoutEffect(() => {
    const previousTitle = document.title;
    const url = `${SITE_URL}${path === "/" ? "/" : path}`;
    const image = `${SITE_URL}/og-image.webp`;
    document.title = title;

    setMeta('meta[name="description"]', "name", "description", description);
    setMeta('meta[property="og:title"]', "property", "og:title", title);
    setMeta('meta[property="og:description"]', "property", "og:description", description);
    setMeta('meta[property="og:url"]', "property", "og:url", url);
    setMeta('meta[property="og:type"]', "property", "og:type", "website");
    setMeta('meta[property="og:site_name"]', "property", "og:site_name", SITE_NAME);
    setMeta('meta[property="og:image"]', "property", "og:image", image);
    setMeta('meta[name="twitter:card"]', "name", "twitter:card", "summary_large_image");
    setMeta('meta[name="twitter:title"]', "name", "twitter:title", title);
    setMeta('meta[name="twitter:description"]', "name", "twitter:description", description);
    setMeta('meta[name="twitter:image"]', "name", "twitter:image", image);

    const canonical = ensureElement('link[rel="canonical"]', "link", "rel", "canonical");
    canonical.setAttribute("href", url);

    const robots = ensureElement('meta[name="robots"]', "meta", "name", "robots");
    robots.setAttribute("content", noindex ? "noindex, follow" : "index, follow");

    return () => {
      document.title = previousTitle;
    };
  }, [title, description, path, noindex]);
}

/** Adds a JSON-LD structured-data block for the current route and removes it on unmount. */
export function useJsonLd(id: string, data: unknown): void {
  const json = JSON.stringify(data);
  useLayoutEffect(() => {
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = id;
    script.textContent = json;
    document.head.append(script);
    return () => {
      script.remove();
    };
  }, [id, json]);
}
