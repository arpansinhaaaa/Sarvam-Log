import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { Badge } from "../components/Badge";
import { ExternalLink } from "../components/ExternalLink";
import { MarkdownText } from "../components/MarkdownText";
import { PageHeader } from "../components/PageHeader";
import { SITE_URL, useSeo } from "../components/Seo";
import { EmptyMessage, ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { ApiError, getDigest } from "../services/api";
import { formatUtcDate, dedupeByUrl, summaryKindLabel } from "../utils/format";
import { currentIsoWeek, isValidIsoWeek, shiftIsoWeek } from "../utils/week";
import { UPDATE_CATEGORY_LABELS, type DigestResponse, type UpdateCategory } from "../types";

function categoryLabel(category: string): string {
  return UPDATE_CATEGORY_LABELS[category as UpdateCategory] ?? category;
}

/** The API's week_end is the next Monday 00:00 UTC; show the inclusive Sunday. */
function inclusiveWeekEnd(weekEnd: string): string {
  const date = new Date(weekEnd);
  if (Number.isNaN(date.getTime())) return weekEnd;
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString();
}

/** GET /api/digest — top changes for one ISO week, with a shareable ?week= link. */
export function DigestPage() {
  useSeo({
    title: "Weekly Digest — Top Sarvam AI Changes | Sarvam Log",
    description:
      "The top Sarvam AI documentation, model, API and changelog changes for any week, ranked by category importance and recency, with a shareable link.",
    path: "/digest",
  });

  const [searchParams, setSearchParams] = useSearchParams();
  const currentWeek = currentIsoWeek();
  const requestedWeek = searchParams.get("week") ?? "";
  const requestedIsUsable =
    isValidIsoWeek(requestedWeek) && requestedWeek <= currentWeek;
  const [week, setWeek] = useState(requestedIsUsable ? requestedWeek : currentWeek);
  const [notice, setNotice] = useState<string | null>(null);
  const [digest, setDigest] = useState<DigestResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [linkCopied, setLinkCopied] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Validate a shared ?week= link on the client: an invalid or future week
  // falls back to the current week with a friendly notice instead of a raw
  // backend error, and the URL is corrected so it stays shareable.
  useEffect(() => {
    if (!requestedWeek) return;
    if (!isValidIsoWeek(requestedWeek)) {
      setNotice(
        `“${requestedWeek}” is not a valid week link, so this is the current week (${currentWeek}).`,
      );
      setSearchParams({ week: currentWeek }, { replace: true });
    } else if (requestedWeek > currentWeek) {
      setNotice(
        `${requestedWeek} is in the future, so this is the current week (${currentWeek}).`,
      );
      setSearchParams({ week: currentWeek }, { replace: true });
    } else if (requestedWeek !== week) {
      setWeek(requestedWeek);
    }
  }, [requestedWeek, currentWeek, week, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getDigest(week)
      .then((result) => {
        if (!cancelled) {
          setDigest(result);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setDigest(null);
          setError(
            err instanceof ApiError
              ? err
              : new ApiError(0, "unknown_error", "The weekly digest could not be loaded."),
          );
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [week, reloadNonce]);

  function selectWeek(next: string) {
    const safe = isValidIsoWeek(next) && next <= currentWeek ? next : currentWeek;
    setWeek(safe);
    setNotice(null);
    setSearchParams({ week: safe }, { replace: false });
    setLinkCopied(false);
  }

  function copyLink() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    const path = digest?.share_path ?? `/digest?week=${week}`;
    void navigator.clipboard.writeText(`${SITE_URL}${path}`).then(() => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    });
  }

  const atCurrentWeek = week >= currentWeek;

  return (
    <div>
      <PageHeader
        eyebrow="Digest"
        title="Weekly Digest"
        description="The top changes detected in one ISO week (Monday to Sunday, UTC), ranked by category importance and recency. Share the link to point someone at the same week."
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => selectWeek(shiftIsoWeek(week, -1))}
            className="btn-secondary"
          >
            Previous week
          </button>
          <span className="font-mono text-sm text-ink" aria-live="polite">
            {week}
          </span>
          <button
            type="button"
            onClick={() => selectWeek(shiftIsoWeek(week, 1))}
            disabled={atCurrentWeek}
            aria-disabled={atCurrentWeek}
            className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next week
          </button>
          {week !== currentWeek ? (
            <button type="button" onClick={() => selectWeek(currentWeek)} className="btn-secondary">
              This week
            </button>
          ) : null}
          <button type="button" onClick={copyLink} className="btn-secondary">
            {linkCopied ? "Link copied" : "Copy link"}
          </button>
          <span role="status" aria-live="polite" className="sr-only">
            {linkCopied ? "Link copied to clipboard." : ""}
          </span>
        </div>
      </PageHeader>

      {notice ? (
        <p
          role="status"
          className="mb-6 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-ink"
        >
          {notice}
        </p>
      ) : null}

      {loading ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => setReloadNonce((n) => n + 1)} />
      ) : digest ? (
        <>
          <div className="mb-6 grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-soft sm:grid-cols-3">
            <div>
              <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                Week
              </p>
              <p className="mt-1 text-sm text-ink">
                {formatUtcDate(digest.week_start)} to {formatUtcDate(inclusiveWeekEnd(digest.week_end))}
              </p>
            </div>
            <div>
              <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                New documents
              </p>
              <p className="mt-1 font-display text-xl font-[460] text-ink">{digest.new_count}</p>
            </div>
            <div>
              <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                Changed documents
              </p>
              <p className="mt-1 font-display text-xl font-[460] text-ink">
                {digest.changed_count}
              </p>
            </div>
          </div>

          {dedupeByUrl(digest.top_changes).length === 0 ? (
            <EmptyMessage
              title={`No changes were detected in ${digest.week}.`}
              hint="Pick another week or check What's New for the full timeline."
            />
          ) : (
            <>
              <h2 className="mb-4 font-display text-xl font-[460] lowercase text-ink">Top changes</h2>
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface shadow-soft">
                {dedupeByUrl(digest.top_changes).map((item) => (
                  <li key={item.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <ExternalLink
                        href={item.url}
                        className="font-display font-[460] text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                      >
                        {item.title}
                      </ExternalLink>
                      <Badge tone={item.kind === "changed" ? "neutral" : "accent"}>
                        {item.kind === "changed" ? "updated" : "newly indexed"}
                      </Badge>
                      <Badge>{categoryLabel(item.category)}</Badge>
                    </div>
                    {item.summary ? (
                      <div className="mt-2 text-sm leading-relaxed text-ink">
                        {item.summary_kind && item.summary_kind !== "excerpt" ? (
                          <span className="mr-1.5 font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                            {summaryKindLabel(item.summary_kind)}:
                          </span>
                        ) : null}
                        <MarkdownText text={item.summary} />
                      </div>
                    ) : null}
                    <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
                      <span>Source: {item.source_title}</span>
                      <span>
                        Detected: <Timestamp value={item.detected_at} />
                      </span>
                      {item.publication_date ? (
                        <span>
                          Published: <Timestamp value={item.publication_date} />
                        </span>
                      ) : null}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="mt-8 grid gap-6 sm:grid-cols-2">
                <section>
                  <h2 className="font-display text-lg font-[460] lowercase text-ink">By category</h2>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {Object.entries(digest.by_category).map(([category, count]) => (
                      <li key={category} className="flex items-baseline justify-between gap-3">
                        <span className="text-ink">{categoryLabel(category)}</span>
                        <span className="font-mono text-xs text-muted">{count}</span>
                      </li>
                    ))}
                  </ul>
                </section>
                <section>
                  <h2 className="font-display text-lg font-[460] lowercase text-ink">Top sources</h2>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {digest.top_sources.map((source) => (
                      <li key={source.source_title} className="flex items-baseline justify-between gap-3">
                        <span className="text-ink">{source.source_title}</span>
                        <span className="font-mono text-xs text-muted">{source.count}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
