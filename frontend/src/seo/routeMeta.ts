/**
 * Single source of truth for per-route SEO metadata.
 *
 * Used by the client `useSeo` hook and by the build-time prerender plugin in
 * `vite.config.ts`, so the initial HTML for every static route carries the same
 * title, description, canonical, OG/Twitter tags and JSON-LD that the app sets
 * after hydration.
 */
export interface RouteMeta {
  title: string;
  description: string;
  noindex?: boolean;
  /** schema.org type for the route's WebPage node. Defaults to "WebPage". */
  jsonLdType?: string;
  /** Extra schema.org nodes (e.g. FAQPage, Article) added to the graph. */
  extraJsonLd?: (siteUrl: string) => Record<string, unknown>[];
}

const webPage = (siteUrl: string, path: string, title: string, description: string, type = "WebPage") => ({
  "@type": type,
  "@id": `${siteUrl}${path}#webpage`,
  url: `${siteUrl}${path}`,
  name: title,
  description,
  inLanguage: "en",
  isPartOf: { "@id": `${siteUrl}/#website` },
});

/** Root-level feed discovery endpoints. Kept in one place so index.html,
 *  prerendered pages and the client Seo hook agree on the alternate links. */
export const FEED_PATHS = ["/feed.xml", "/atom.xml", "/feed.json"] as const;

export interface FeedAlternate {
  type: string;
  title: string;
  href: string;
}

export const FEED_ALTERNATES: FeedAlternate[] = [
  {
    type: "application/rss+xml",
    title: "Sarvam Log — What's New",
    href: "/feed.xml",
  },
  {
    type: "application/atom+xml",
    title: "Sarvam Log — What's New (Atom)",
    href: "/atom.xml",
  },
  {
    type: "application/feed+json",
    title: "Sarvam Log — What's New (JSON Feed)",
    href: "/feed.json",
  },
];

/** Static routes that get a build-time prerendered HTML file and a sitemap entry. */
export const SITEMAP_PATHS = [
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

export const ROUTE_META: Record<string, RouteMeta> = {
  "/": {
    title: "Sarvam Log — Developer Intelligence and Discovery Platform for Sarvam AI",
    description:
      "Sarvam Log is a developer intelligence and discovery platform for Sarvam AI. Ask questions about models, APIs, documentation and integrations, and get evidence-backed answers with citations.",
    extraJsonLd: (siteUrl) => [
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: `${siteUrl}/`,
        name: "Sarvam Log",
        description:
          "Sarvam Log is a developer intelligence and discovery platform for Sarvam AI, with evidence-cited answers in English, Hindi, Bengali, Tamil, Punjabi and Marathi.",
        inLanguage: "en",
      },
      {
        "@type": "WebApplication",
        "@id": `${siteUrl}/#webapp`,
        name: "Sarvam Log",
        url: `${siteUrl}/`,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web",
        description:
          "Sarvam Log is a developer intelligence and discovery platform for Sarvam AI. Ask questions about Sarvam AI's public models, APIs, documentation and integrations and get evidence-backed answers with citations to indexed public sources.",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      },
    ],
  },
  "/updates": {
    title: "What's New — Sarvam AI Updates & Changelog | Sarvam Log",
    description:
      "Newly discovered and recently changed Sarvam AI content — documentation updates, API changes, model releases, blog posts and changelogs, detected by an automated documentation crawler.",
    jsonLdType: "CollectionPage",
  },
  "/models": {
    title: "Sarvam AI Models — Model Explorer | Sarvam Log",
    description:
      "Browse the Sarvam AI model catalogue from indexed public documentation — model IDs, documented capabilities, supported languages and official documentation links.",
    jsonLdType: "CollectionPage",
  },
  "/apis": {
    title: "Sarvam AI API Reference & Integration Guides | Sarvam Log",
    description:
      "Sarvam AI API documentation from indexed public sources — endpoints, request and response examples, code samples and integration guides for developers.",
    jsonLdType: "CollectionPage",
  },
  "/changes": {
    title: "Sarvam AI Changelog — Change Tracker | Sarvam Log",
    description:
      "Track detected changes between stored versions of Sarvam AI documentation — what was added, removed or updated across docs, API references and pricing pages.",
    jsonLdType: "CollectionPage",
  },
  "/sources": {
    title: "Sarvam AI Documentation Sources — Source Explorer | Sarvam Log",
    description:
      "Every documentation site, GitHub repository and blog the Sarvam AI knowledge base is built from, with reliability classification and live crawl status.",
    jsonLdType: "CollectionPage",
  },
  "/case-study": {
    title: "One Question, Six Tabs: Why I Built Sarvam Log | Sarvam Log",
    description:
      "The Sarvam Log build story by Arpan Sinha: why scattered Sarvam AI documentation needed a cited answer, the decisions behind the experience, what broke, what 120 benchmark questions taught, and live metrics.",
    jsonLdType: "Article",
    extraJsonLd: (siteUrl) => [
      {
        "@type": "Article",
        "@id": `${siteUrl}/case-study#article`,
        headline: "One Question, Six Tabs: Why I Built Sarvam Log",
        description:
          "The Sarvam Log build story by Arpan Sinha: why scattered Sarvam AI documentation needed a cited answer, the decisions behind the experience, what broke, what 120 benchmark questions taught, and live metrics.",
        author: { "@type": "Person", name: "Arpan Sinha", url: "https://mrsinhaaaa.in" },
        datePublished: "2027-01-01",
        mainEntityOfPage: `${siteUrl}/case-study`,
        inLanguage: "en",
      },
    ],
  },
  "/digest": {
    title: "Weekly Digest — Top Sarvam AI Changes | Sarvam Log",
    description:
      "The top Sarvam AI documentation, model, API and changelog changes for any week, ranked by category importance and recency, with a shareable link.",
    jsonLdType: "CollectionPage",
  },
  "/deprecations": {
    title: "Sarvam AI Deprecation & Migration Guides | Sarvam Log",
    description:
      "Deprecated Sarvam AI models and APIs with shutdown dates, replacements and code changes, extracted from indexed public documentation and changelogs.",
    jsonLdType: "CollectionPage",
  },
  "/compare": {
    title: "Compare Sarvam AI Models — Modality, Context, Pricing | Sarvam Log",
    description:
      "Compare 2 to 3 Sarvam AI models side by side: modality, context window, documented languages, pricing, rate limits and status, grounded in indexed public documentation.",
  },
  "/pricing": {
    title: "Sarvam AI Pricing & Rate Limits — Source-Linked Dashboard | Sarvam Log",
    description:
      "Pricing and rate-limit lines extracted from indexed Sarvam AI pricing and documentation pages, with source links and last verified timestamps.",
    jsonLdType: "CollectionPage",
  },
  "/errors": {
    title: "Sarvam AI API Error Codes — 401, 403, 429 Fixes | Sarvam Log",
    description:
      "Look up Sarvam AI API error codes 401, 403 and 429: cause, fix, Python and JavaScript retry code, and snippets from indexed documentation.",
    extraJsonLd: (siteUrl) => [
      {
        "@type": "FAQPage",
        "@id": `${siteUrl}/errors#faq`,
        mainEntity: [
          {
            "@type": "Question",
            name: "Why does the Sarvam AI API return 401 Unauthorized?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "The request is missing an API key, or the key sent in the api-subscription-key header is invalid or inactive. Check that the api-subscription-key header is present and contains a valid, active key. Do not retry until the key is corrected.",
            },
          },
          {
            "@type": "Question",
            name: "Why does the Sarvam AI API return 403 Forbidden?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "The API key is recognised but does not have permission for this endpoint, model or subscription. Verify the key's subscription and endpoint access in the Sarvam dashboard and confirm the model ID and endpoint are enabled for that key.",
            },
          },
          {
            "@type": "Question",
            name: "How do I retry a 429 Too Many Requests response from the Sarvam AI API?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "The request exceeded the rate limit or quota for the API key. Back off and retry after the Retry-After delay (or exponential backoff), reduce concurrency, and check the documented rate limits for your plan.",
            },
          },
        ],
      },
    ],
  },
  "/playground": {
    title: "Sarvam AI API Playground — Bring Your Own Key | Sarvam Log",
    description:
      "Try Sarvam AI chat, translation and text-to-speech endpoints with your own API key. The key stays in your browser tab and is never stored or logged by Sarvam Log.",
  },
  "/examples": {
    title: "Sarvam AI Cookbook & Code Examples — Search | Sarvam Log",
    description:
      "Search code examples from indexed Sarvam AI API documentation and guides, filtered by language and product, with copy buttons and source links.",
    jsonLdType: "CollectionPage",
  },
  "/about": {
    title: "About Sarvam Log — Developer Intelligence and Discovery Platform for Sarvam AI",
    description:
      "How Sarvam Log, a developer intelligence and discovery platform for Sarvam AI, indexes public documentation, answers in six Indian languages with citations, and stays fresh through automated crawling.",
    jsonLdType: "AboutPage",
  },
  "/terms": {
    title: "Terms & Attribution | Sarvam Log",
    description:
      "The independent status of Sarvam Log, a developer intelligence and discovery platform for Sarvam AI, attribution of Sarvam AI trademarks, and accuracy and freshness notes for an automatically indexed knowledge base.",
  },
  "/privacy": {
    title: "Privacy Policy | Sarvam Log",
    description:
      "What Sarvam Log stores (anonymous shared answers and feedback), what stays in your browser tab (theme, session history, playground key, admin token), and which third parties receive data. No accounts, no tracking cookies.",
  },
  "/admin/feedback": {
    title: "Feedback Analytics — Sarvam Log Admin",
    description: "Answer feedback analytics for the Sarvam Log administrator.",
    noindex: true,
  },
  "/404": {
    title: "Page Not Found | Sarvam Log",
    description: "The page you requested does not exist on Sarvam Log.",
    noindex: true,
  },
};

/** Build the JSON-LD graph for a route. */
export function buildJsonLd(path: string, siteUrl: string): Record<string, unknown> {
  const meta = ROUTE_META[path];
  if (!meta) return {};
  const nodes: Record<string, unknown>[] = [];
  if (path !== "/") {
    nodes.push(
      webPage(siteUrl, path, meta.title, meta.description, meta.jsonLdType ?? "WebPage"),
    );
  }
  if (meta.extraJsonLd) nodes.push(...meta.extraJsonLd(siteUrl));
  return {
    "@context": "https://schema.org",
    "@graph": nodes,
  };
}
