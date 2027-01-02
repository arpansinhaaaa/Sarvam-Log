import { useCallback, useEffect, useState } from "react";

import { Badge, type Tone } from "../components/Badge";
import { ExternalLink } from "../components/ExternalLink";
import { ListingToolbar, type ActiveFilterChip } from "../components/ListingToolbar";
import { PageHeader } from "../components/PageHeader";
import { Pagination } from "../components/Pagination";
import { SearchInput } from "../components/SearchInput";
import { useSeo } from "../components/Seo";
import { EmptyMessage, ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { usePagedList } from "../hooks/usePagedList";
import { useUrlFilters, useUrlSearch } from "../hooks/useUrlFilters";
import { getSources } from "../services/api";
import type { Source, SourceSummary } from "../types";

const PER_PAGE = 20;
const SOURCES_DEFAULTS = { q: "" };

function reliabilityTone(reliability: string): "ok" | "warn" | "neutral" {
  const value = reliability.toLowerCase();
  if (value.includes("official")) return "ok";
  if (value.includes("community") || value.includes("third")) return "warn";
  return "neutral";
}

/** Small status dot that echoes a badge's tone (colour is never the only signal). */
function StatusDot({ tone }: { tone: Extract<Tone, "ok" | "warn" | "bad" | "neutral"> }) {
  const color =
    tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-warn" : tone === "bad" ? "bg-bad" : "bg-faint";
  return <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${color}`} aria-hidden="true" />;
}

/** One registered source as a compact mobile card — the desktop table does not
 * squeeze onto small screens; this is the small-screen view of the same data. */
function SourceCard({ source }: { source: Source }) {
  const reliability = reliabilityTone(source.reliability);
  return (
    <li className="rounded-xl border border-line bg-surface p-4 shadow-soft">
      <ExternalLink
        href={source.url}
        className="font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
      >
        {source.title}
      </ExternalLink>
      <p className="mt-0.5 break-all font-mono text-xs text-faint">{source.domain}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <Badge>{source.category}</Badge>
        <span className="flex items-center gap-1.5">
          <StatusDot tone={reliability} />
          <Badge tone={reliability}>{source.reliability}</Badge>
        </span>
        <span className="flex items-center gap-1.5">
          <StatusDot tone={source.is_active ? "ok" : "bad"} />
          <Badge tone={source.is_active ? "ok" : "bad"}>
            {source.is_active ? "active" : "inactive"}
          </Badge>
        </span>
        {source.is_stale ? <Badge tone="warn">stale</Badge> : null}
        {source.is_failed ? <Badge tone="bad">failed</Badge> : null}
      </div>
      <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span>
          Last checked: <Timestamp value={source.last_checked_at} /> (every {source.check_interval_hours}h)
        </span>
        <span>
          Last source sync: <Timestamp value={source.last_successful_sync_at} />
        </span>
        {source.document_count !== null ? (
          <span>
            {source.document_count === 0
              ? "0 docs · index/hub"
              : `${source.document_count} docs`}
          </span>
        ) : null}
      </p>
    </li>
  );
}

/** GET /api/sources — the registered source registry with real sync metadata. */
export function SourcesPage() {
  useSeo({
    title: "Sarvam AI Documentation Sources — Source Explorer | Sarvam Log",
    description:
      "Every documentation site, GitHub repository and blog the Sarvam AI knowledge base is built from, with reliability classification and live crawl status.",
    path: "/sources",
  });

  const [filters, setFilter, clearAll] = useUrlFilters(SOURCES_DEFAULTS);
  const { search, setSearch, query, pending: searchPending } = useUrlSearch("q", filters.q, setFilter);

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getSources({ q: query || undefined, page, perPage: PER_PAGE }),
    [query],
  );
  const list = usePagedList<Source>(fetchPage, [query], "sources");
  const [summary, setSummary] = useState<SourceSummary | null>(null);
  useEffect(() => {
    const next = list.extra?.summary as SourceSummary | undefined;
    if (next) setSummary(next);
  }, [list.extra]);

  const activeFilters: ActiveFilterChip[] = filters.q
    ? [
        {
          key: "q",
          label: `Search: “${filters.q}”`,
          onRemove: () => {
            setFilter("q", "");
            setSearch("");
          },
        },
      ]
    : [];

  function handleClearAll() {
    clearAll();
    setSearch("");
  }

  return (
    <div>
      <PageHeader
        eyebrow="Registry"
        title="Source Explorer"
        description="Every documentation site, GitHub repository and blog the Sarvam AI knowledge base is built from, with reliability classification and live crawl status."
      />

      <ListingToolbar
        activeFilters={activeFilters}
        onClearAll={handleClearAll}
        resultCount={list.status === "ready" ? `${list.total} sources` : undefined}
      >
        <SearchInput
          id="source-search"
          label="Search sources"
          placeholder="Search by title, domain or category"
          value={search}
          onChange={setSearch}
        />
      </ListingToolbar>

      {list.status === "loading" || searchPending ? (
        <ListSkeleton rows={6} columns={4} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            query
              ? `No registered sources match “${query}”.`
              : "No sources have been registered yet."
          }
          hint="Sources appear here when the administrator adds them to the crawler's approved source registry."
          action={
            activeFilters.length > 0 ? (
              <button type="button" onClick={handleClearAll} className="btn-secondary">
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {summary ? (
            <>
              <div className="mb-4 grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-soft sm:grid-cols-3 lg:grid-cols-4">
                <div>
                  <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                    Indexed documents
                  </p>
                  <p className="mt-1 font-display text-xl font-[460] text-ink">
                    {summary.total_documents}
                  </p>
                </div>
                <div>
                  <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                    Sources enabled
                  </p>
                  <p className="mt-1 font-display text-xl font-[460] text-ink">
                    {summary.active_sources} of {summary.total_sources}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">in the registry</p>
                </div>
                <div>
                  <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                    Healthy
                  </p>
                  <p className="mt-1 font-display text-xl font-[460] text-ink">
                    {summary.healthy_sources ?? 0}
                  </p>
                </div>
                <div>
                  <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                    Stale
                  </p>
                  <p className="mt-1 font-display text-xl font-[460] text-ink">
                    {summary.stale_sources}
                  </p>
                </div>
                <div>
                  <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                    Failed
                  </p>
                  <p className="mt-1 font-display text-xl font-[460] text-ink">
                    {summary.failed_sources}
                  </p>
                </div>
                <div>
                  <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                    Last successful run
                  </p>
                  <p className="mt-1 text-sm text-ink">
                    <Timestamp value={summary.last_successful_sync_at} />
                  </p>
                </div>
                <div>
                  <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                    Last job
                  </p>
                  <p className="mt-1 text-sm text-ink">
                    {summary.last_job_status ?? "not available"}
                  </p>
                  {summary.last_job_completed_at ? (
                    <p className="mt-0.5 text-xs text-muted">
                      <Timestamp value={summary.last_job_completed_at} />
                    </p>
                  ) : null}
                </div>
              </div>
              <p
                data-testid="sources-health-definitions"
                className="mb-6 text-xs leading-relaxed text-muted"
              >
                Enabled means active in the source registry. Each enabled source is in exactly one
                state: failed (the last failure is newer than the last successful sync), stale (no
                successful sync within twice its check interval), or healthy (neither). Healthy +
                stale + failed equals sources enabled. {summary.zero_document_sources ?? 0} source(s)
                have 0 documents: these are index or hub rows, and their discovered pages are
                attributed to the matching docs source. Last successful run is the latest ingestion
                job that completed; each source's own sync time updates when its pages are processed.
              </p>
            </>
          ) : null}
          {/* Desktop (xl+): the full registry table, showing the column set
              that fits each width. Rows stay compact and uniformly sized. */}
          <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface shadow-soft xl:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2">
                <tr className="font-display text-xs font-[460] lowercase tracking-tight text-muted">
                  <th scope="col" className="min-w-[120px] px-2.5 py-2.5 font-[460]">
                    Source
                  </th>
                  <th scope="col" className="whitespace-nowrap px-2.5 py-2.5 font-[460]">
                    Category
                  </th>
                  <th scope="col" className="hidden whitespace-nowrap px-2.5 py-2.5 font-[460] 2xl:table-cell">
                    Type
                  </th>
                  <th scope="col" className="whitespace-nowrap px-2.5 py-2.5 font-[460]">
                    Reliability
                  </th>
                  <th scope="col" className="whitespace-nowrap px-2.5 py-2.5 font-[460]">
                    Active
                  </th>
                  <th scope="col" className="hidden whitespace-nowrap px-2.5 py-2.5 font-[460] 2xl:table-cell">
                    Last checked
                  </th>
                  <th scope="col" className="whitespace-nowrap px-2.5 py-2.5 font-[460]">
                    Last source sync
                  </th>
                  <th scope="col" className="hidden whitespace-nowrap px-2.5 py-2.5 font-[460] xl:table-cell">
                    Docs
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.items.map((source) => {
                  const reliability = reliabilityTone(source.reliability);
                  return (
                    <tr
                      key={source.id}
                      className="align-middle transition-colors duration-150 ease-smooth hover:bg-surface-2/60"
                    >
                      <td className="px-2.5 py-3">
                        <ExternalLink
                          href={source.url}
                          className="font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                        >
                          {source.title}
                        </ExternalLink>
                        <p className="break-all font-mono text-xs text-faint">{source.domain}</p>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-3">
                        <Badge>{source.category}</Badge>
                      </td>
                      <td className="hidden whitespace-nowrap px-2.5 py-3 font-mono text-xs text-muted 2xl:table-cell">
                        {source.source_type}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-3">
                        <span className="flex items-center gap-1.5">
                          <StatusDot tone={reliability} />
                          <Badge tone={reliability}>{source.reliability}</Badge>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-3">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <StatusDot tone={source.is_active ? "ok" : "bad"} />
                          <Badge tone={source.is_active ? "ok" : "bad"}>
                            {source.is_active ? "active" : "inactive"}
                          </Badge>
                          {source.is_stale ? <Badge tone="warn">stale</Badge> : null}
                          {source.is_failed ? <Badge tone="bad">failed</Badge> : null}
                        </span>
                      </td>
                      <td className="hidden whitespace-nowrap px-2.5 py-3 text-xs text-muted 2xl:table-cell">
                        <Timestamp value={source.last_checked_at} />
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-3 text-xs text-muted">
                        <Timestamp value={source.last_successful_sync_at} />
                      </td>
                      <td className="hidden whitespace-nowrap px-2.5 py-3 text-xs text-muted xl:table-cell">
                        {source.document_count === null
                          ? "—"
                          : source.document_count === 0
                            ? "0 · index/hub"
                            : source.document_count}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Below xl: the same registry as compact cards instead of a squeezed table. */}
          <ul className="space-y-3 xl:hidden">
            {list.items.map((source) => (
              <SourceCard key={source.id} source={source} />
            ))}
          </ul>

          <Pagination
            page={list.page}
            perPage={PER_PAGE}
            total={list.total}
            onPageChange={list.setPage}
          />
        </>
      )}
    </div>
  );
}
