import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { Badge } from "../components/Badge";
import { CopyButton } from "../components/CopyButton";
import { ExternalLink } from "../components/ExternalLink";
import { PageHeader } from "../components/PageHeader";
import { useJsonLd, useSeo } from "../components/Seo";
import { ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { ApiError, getErrorCodes } from "../services/api";
import type { ErrorCodeItem } from "../types";

type CodeLanguage = "python" | "javascript";

const EXCLUDED_SOURCE_HOSTS = [
  "npmjs.com",
  "registry.npmjs.org",
  "pypi.org",
  "crates.io",
  "unpkg.com",
  "jsdelivr.net",
];

/** Keep only Sarvam API relevant docs: drop npm/registry and package mirrors. */
function isRelevantSource(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return !EXCLUDED_SOURCE_HOSTS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`),
    );
  } catch {
    return true;
  }
}

/** GET /api/error-codes — 401, 403 and 429 cause, fix and retry code. */
export function ErrorCodesPage() {
  useSeo({
    title: "Sarvam AI API Error Codes — 401, 403, 429 Fixes | Sarvam Log",
    description:
      "Look up Sarvam AI API error codes 401, 403 and 429: cause, fix, Python and JavaScript retry code, and snippets from indexed documentation.",
    path: "/errors",
  });
  useJsonLd("faq-error-codes", {
    "@context": "https://schema.org",
    "@type": "FAQPage",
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
  });

  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<ErrorCodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [language, setLanguage] = useState<CodeLanguage>("python");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [selectedCode, setSelectedCode] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getErrorCodes()
      .then((result) => {
        if (!cancelled) {
          setItems(result.items);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err
              : new ApiError(0, "unknown_error", "The error code lookup could not be loaded."),
          );
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const codeParam = searchParams.get("code");
  const requested = codeParam !== null && codeParam !== "" ? Number(codeParam) : NaN;
  const selected =
    items.find((item) => item.code === selectedCode) ??
    items.find((item) => item.code === requested) ??
    items[0] ??
    null;

  // Keep the local selection in sync when the URL changes externally.
  useEffect(() => {
    if (Number.isFinite(requested) && items.some((item) => item.code === requested)) {
      setSelectedCode(requested);
    }
  }, [requested, items]);

  // Keep the URL and the active pill in sync: an unknown ?code= falls back to
  // the first available code and the URL is corrected so a shared link matches
  // what is on screen.
  useEffect(() => {
    if (loading || items.length === 0 || codeParam === null) return;
    if (items.some((item) => item.code === requested)) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("code", String(items[0].code));
        return next;
      },
      { replace: true },
    );
  }, [loading, items, codeParam, requested, setSearchParams]);

  function selectCode(code: number) {
    // Update the local selection and the URL together so the pill highlight and
    // the content change in the same render.
    setSelectedCode(code);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("code", String(code));
        return next;
      },
      { replace: false },
    );
  }

  const codeText =
    selected === null ? "" : language === "python" ? selected.python_code : selected.javascript_code;
  const visibleSources = selected
    ? selected.sources.filter((source) => isRelevantSource(source.url))
    : [];

  return (
    <div>
      <PageHeader
        eyebrow="Troubleshooting"
        title="Error Code Lookup"
        description="What 401, 403 and 429 mean, how to fix them, and retry code in Python and JavaScript. Sarvam-specific snippets come from indexed documentation; general HTTP guidance is labelled."
      >
        {items.length > 0 ? (
          <div role="group" aria-label="Select an error code" className="flex flex-wrap gap-2">
            {items.map((item) => {
              const active = selected?.code === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectCode(item.code)}
                  className={`pill min-h-11 rounded-full px-4 py-2.5 font-mono text-xs font-medium transition-colors duration-150 ease-smooth ${
                    active ? "bg-accent font-semibold text-accent-ink" : "text-muted hover:text-ink"
                  }`}
                >
                  {item.code} {item.title}
                </button>
              );
            })}
          </div>
        ) : null}
      </PageHeader>

      {loading ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => setReloadNonce((n) => n + 1)} />
      ) : selected ? (
        <div className="space-y-6">
          <section className="rounded-xl border border-line bg-surface p-5 shadow-soft">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl font-[460] text-ink">
                {selected.code} {selected.title}
              </h2>
              <Badge tone={selected.retryable ? "warn" : "bad"}>
                {selected.retryable ? "retryable" : "do not retry"}
              </Badge>
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                  Cause
                </dt>
                <dd className="mt-1 leading-relaxed text-ink">{selected.cause}</dd>
              </div>
              <div>
                <dt className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                  Fix
                </dt>
                <dd className="mt-1 leading-relaxed text-ink">{selected.fix}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="group" aria-label="Code language" className="flex gap-2">
                {(["python", "javascript"] as CodeLanguage[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={language === value}
                    onClick={() => setLanguage(value)}
                    className={`pill min-h-11 rounded-full px-4 py-2.5 font-mono text-xs font-medium transition-colors duration-150 ease-smooth ${
                      language === value
                        ? "bg-accent font-semibold text-accent-ink"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {value === "python" ? "Python" : "JavaScript"}
                  </button>
                ))}
              </div>
              <CopyButton text={codeText} label={`Copy ${language} code`} />
            </div>
            <pre className="mt-3 max-w-full overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
              <code>{codeText}</code>
            </pre>
          </section>

          <section>
            <h2 className="font-display text-lg font-[460] lowercase text-ink">
              Indexed documentation mentions
            </h2>
            <p className="mt-1 text-xs text-muted">
              Sarvam's API expects the <code>api-subscription-key</code> request header. Snippets
              below are quoted verbatim from indexed documentation and may show older header names.
            </p>
            {visibleSources.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                No indexed Sarvam documentation mentions this code. The guidance above is general
                HTTP semantics.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {visibleSources.map((source) => (
                  <li
                    key={`${source.url}-${source.snippet.slice(0, 24)}`}
                    className="rounded-xl border border-line bg-surface p-4 shadow-soft"
                  >
                    <p className="font-mono text-xs leading-relaxed text-ink">{source.snippet}</p>
                    <p className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-faint">
                      <span>{source.source_title}</span>
                      <span>
                        Last verified: <Timestamp value={source.last_verified_at} />
                      </span>
                      <ExternalLink href={source.url} className="ml-auto hl-link text-xs">
                        View original source
                      </ExternalLink>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
