import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { ExternalLink } from "../components/ExternalLink";
import { PageHeader } from "../components/PageHeader";
import { useSeo } from "../components/Seo";
import { ErrorMessage } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { getStats } from "../services/api";
import type { StatsResponse } from "../types";

interface Metric {
  label: string;
  value: string;
}

function metricsFrom(stats: StatsResponse): Metric[] {
  const jobs = Object.values(stats.ingestion_job_counts ?? {}).reduce((sum, count) => sum + count, 0);
  return [
    { label: "Documents indexed", value: String(stats.documents_total) },
    { label: "Sources enabled", value: `${stats.sources_active} of ${stats.sources_total}` },
    { label: "Models documented", value: String(stats.models_total) },
    { label: "API pages documented", value: String(stats.apis_total) },
    { label: "Code examples (deduplicated)", value: String(stats.examples_total ?? 0) },
    { label: "Updates in the feed", value: String(stats.updates_total) },
    { label: "Changes detected", value: String(stats.changes_total) },
    { label: "Ingestion jobs recorded", value: String(jobs) },
  ];
}

/** The build story of Sarvam Log: problem, architecture, ingestion, citations, fixes, metrics. */
export function CaseStudyPage() {
  useSeo({
    title: "Case Study — How Sarvam Log Was Built | Sarvam Log",
    description:
      "The Sarvam Log build story: the problem of scattered Sarvam AI documentation, the architecture, the ingestion pipeline, backend-built citations, the fixes that made it reliable, and live metrics.",
    path: "/case-study",
  });

  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    getStats()
      .then((result) => {
        if (!cancelled) setStats(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err : new Error("Metrics could not be loaded."));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="Case study"
        title="Building Sarvam Log"
        description="Why this project exists, how it is put together, and what it took to keep the answers honest."
      />

      <div className="space-y-10">
        <section>
          <h2 className="font-display text-xl font-[460] tracking-tight text-ink">The problem</h2>
          <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-ink">
            <p>
              Sarvam AI ships quickly. New models, endpoints, pricing changes, changelog entries and
              GitHub releases land across the website, the blog, the API documentation, the API
              reference, the changelog, pricing and legal pages, and the public GitHub
              organisation. For a developer trying to answer one concrete question, that is a lot
              of tabs and a lot of guessing which page is current.
            </p>
            <p>
              Sarvam Log is an independent, community-built developer intelligence platform that
              indexes those public sources, keeps every version, and answers questions with
              citations back to the exact indexed document. It is not an official Sarvam AI
              product.
            </p>
          </div>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] tracking-tight text-ink">Architecture</h2>
          <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-ink">
            <p>
              The backend is FastAPI with async SQLAlchemy on PostgreSQL and pgvector (Neon in
              production), with a SQLite fallback for local development and tests. The frontend is
              React, TypeScript and Vite. The backend is the trusted boundary: the browser never
              talks to Sarvam AI directly, and provider keys never reach the client bundle.
            </p>
            <p>
              Ask runs a retrieval-augmented pipeline: detect the question language, embed the
              query, translate Indic queries to English for retrieval, run hybrid vector and
              keyword search, fuse results with reciprocal rank fusion, select evidence with
              coverage for every entity named in the question, generate a grounded answer, and
              build citations in backend code from the retrieval records.
            </p>
          </div>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] tracking-tight text-ink">Ingestion</h2>
          <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-ink">
            <p>
              A small source registry seeds the official website, blog, pricing and legal pages,
              the documentation hubs, the machine-readable docs index, the changelog and the public
              GitHub organisation. Discovery expands those seeds through sitemaps, the docs
              llms.txt index and the GitHub API, respecting robots.txt and rate limits.
            </p>
            <p>
              Every page is fetched, extracted (clean Markdown for docs, main-content extraction
              for the marketing site), canonicalised, hashed and versioned. Unchanged pages are
              skipped; meaningful changes create a new immutable version and a change event with a
              diff summary. Chunks are embedded and indexed for retrieval. GitHub Actions runs the
              crawler on a schedule, and a one-time backfill script repaired source ownership,
              duplicate documents, changelog titles and excerpt summaries.
            </p>
          </div>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] tracking-tight text-ink">Citations</h2>
          <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-ink">
            <p>
              Citations are never written by the model. The backend builds each citation from the
              retrieved chunk's document version, with the source title, original URL, heading,
              version number and indexed timestamp. Inline markers are sorted E1, E2, and so on.
              When the retrieved evidence is not sufficient, the assistant abstains in the
              requested language instead of guessing.
            </p>
            <p>
              Answers are available in English, Hindi, Bengali, Tamil, Punjabi and Marathi, with
              voice input and text-to-speech. Audio is processed by Sarvam AI and is not stored by
              Sarvam Log.
            </p>
          </div>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] tracking-tight text-ink">Fixes that mattered</h2>
          <ul className="mt-3 list-disc space-y-2.5 pl-5 text-[0.9375rem] leading-relaxed text-ink marker:text-muted">
            <li>
              <strong>Source ownership.</strong> Multiple sources share the same domain, so
              attribution now matches the longest URL path prefix instead of the domain alone, and
              a backfill reassigned documents and merged duplicates.
            </li>
            <li>
              <strong>Website and SEO pages.</strong> Landing and translation pages are excluded
              from the default feeds so real documentation, changelog and blog updates surface
              first, with a Website filter to opt in.
            </li>
            <li>
              <strong>Changelog titles and excerpts.</strong> Dated changelog pages get readable
              titles, and excerpt summaries are stripped of raw Markdown so cards read cleanly.
            </li>
            <li>
              <strong>Freshness.</strong> Health, Sources and ingestion summaries share one
              definition of the last successful sync, so the site never shows conflicting dates.
            </li>
            <li>
              <strong>Citations and related documents.</strong> Evidence markers are sorted
              numerically, and related documents exclude the evidence set and score title matches
              above body matches.
            </li>
            <li>
              <strong>Ask permalinks and follow-ups.</strong> Questions can be shared as links that
              re-run the question, and follow-up questions carry the conversation history.
            </li>
            <li>
              <strong>Model and API explorers.</strong> Modality, language, context, product and
              method filters, plus collapsed code examples, keep large catalogues usable.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] tracking-tight text-ink">Metrics</h2>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">
            Live counts from the running index. Nothing here is hand-entered.
          </p>
          {error ? (
            <div className="mt-4">
              <ErrorMessage error={error} onRetry={() => setReloadNonce((n) => n + 1)} />
            </div>
          ) : stats ? (
            <>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {metricsFrom(stats).map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-xl border border-line bg-surface p-4 shadow-soft"
                  >
                    <dt className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
                      {metric.label}
                    </dt>
                    <dd className="mt-1 font-display text-2xl font-[460] text-ink">{metric.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-muted">
                Last successful sync: <Timestamp value={stats.last_successful_sync_at} />. Metrics
                generated: <Timestamp value={stats.generated_at} />. Code examples are deduplicated
                across pages. Changes are recorded only when a previously indexed page changes;
                first-time pages are baselines and appear in What's New.
              </p>
            </>
          ) : (
            <p role="status" className="mt-4 text-sm text-muted">
              Loading live metrics…
            </p>
          )}
        </section>
      </div>

      <div className="mt-10 rounded-[28px] border border-line bg-surface-2 p-6 shadow-soft">
        <p className="text-sm leading-relaxed text-muted">
          Built by{" "}
          <ExternalLink href="https://mrsinhaaaa.in" className="hl-link font-medium">
            Arpan Sinha
          </ExternalLink>
          . The code is open at{" "}
          <ExternalLink href="https://github.com/arpansinhaaaa/Sarvam-Log" className="hl-link font-medium">
            github.com/arpansinhaaaa/Sarvam-Log
          </ExternalLink>
          . Read more on the{" "}
          <Link to="/about" className="hl-link font-medium">
            About
          </Link>{" "}
          page or the{" "}
          <Link to="/terms" className="hl-link font-medium">
            Terms & Attribution
          </Link>{" "}
          page.
        </p>
      </div>
    </div>
  );
}
