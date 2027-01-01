import { useEffect } from "react";

/** The site's canonical origin (the live domain; override with VITE_SITE_URL).
 *  Kept in one place: the Seo hook, sitemap and social metadata all agree. */
export const SITE_NAME = "Sarvam Log";
export const SITE_URL = (import.meta.env.VITE_SITE_URL ?? "https://sarvamlog.mrsinhaaaa.in").replace(/\/+$/, "");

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

/**
 * Per-route document metadata for search and answer engines: unique title,
 * unique description and a canonical URL on every page of this single-page
 * application. Runs on mount; the title restores when the route unmounts so
 * history entries and stale tabs never carry another page's identity.
 */
export function useSeo({ title, description, path = "/", noindex = false }: SeoOptions): void {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = title;

    const meta = ensureElement('meta[name="description"]', "meta", "name", "description");
    meta.setAttribute("content", description);

    const canonical = ensureElement('link[rel="canonical"]', "link", "rel", "canonical");
    canonical.setAttribute("href", `${SITE_URL}${path === "/" ? "/" : path}`);

    const robots = ensureElement('meta[name="robots"]', "meta", "name", "robots");
    robots.setAttribute("content", noindex ? "noindex, follow" : "index, follow");

    return () => {
      document.title = previousTitle;
    };
  }, [title, description, path, noindex]);
}
