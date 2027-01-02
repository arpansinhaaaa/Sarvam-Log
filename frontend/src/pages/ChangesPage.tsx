import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";

import { Badge } from "../components/Badge";
import { ExternalLink } from "../components/ExternalLink";
import { ListingToolbar, type ActiveFilterChip } from "../components/ListingToolbar";
import { MarkdownText } from "../components/MarkdownText";
import { useSeo } from "../components/Seo";
import { PageHeader } from "../components/PageHeader";
import { Pagination } from "../components/Pagination";
import { SearchInput } from "../components/SearchInput";
import { EmptyMessage, ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { usePagedList } from "../hooks/usePagedList";
import { useUrlFilters, useUrlSearch } from "../hooks/useUrlFilters";
import { ApiError, getChange, getChanges, getSources, getStats, rssChangesUrl } from "../services/api";
import { summaryKindLabel } from "../utils/format";
import {
  UPDATE_CATEGORIES,
  UPDATE_CATEGORY_LABELS,
  type ChangeDetail,
  type ChangeItem,
  type Source,
  type StatsResponse,
  type UpdateCategory,
} from "../types";

const PER_PAGE = 20;
const CHANGES_DEFAULTS = { category: "all", source: "all", q: "" };

interface ChangeRowState {
  open: boolean;
  loading: boolean;
  detail: ChangeDetail | null;
  error: ApiError | null;
}

/** GET /api/changes — detected documentation changes between stored versions. */
export function ChangesPage() {
  useSeo({
    title: "Sarvam AI Changelog — Change Tracker | Sarvam Log",
    description:
      "Track detected changes between stored versions of Sarvam AI documentation — what was added, removed or updated across docs, API references and pricing pages.",
    path: "/changes",
  });

  const [filters, setFilter, clearAll] = useUrlFilters(CHANGES_DEFAULTS);
  const { search, setSearch, query, pending: searchPending } = useUrlSearch("q", filters.q, setFilter);
  const category = (UPDATE_CATEGORIES as readonly string[]).includes(filters.category)
    ? (filters.category as UpdateCategory)
    : "all";
  const source = filters.source;
  const [sources, setSources] = useState<Source[]>([]);
  const [lastSync, setLastSync] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getStats()
      .then((result: StatsResponse) => {
        if (!cancelled) setLastSync(result.last_successful_sync_at);
      })
      .catch(() => {
        // The snapshot date is optional context for the empty state.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getSources({ page: 1, perPage: 100 })
      .then((result) => {
        if (!cancelled) setSources(result.items);
      })
      .catch(() => {
        // The source filter is optional; the list still works without it.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getChanges({
        page,
        perPage: PER_PAGE,
        category,
        q: query || undefined,
        source: source === "all" ? undefined : source,
      }),
    [category, query, source],
  );
  const list = usePagedList<ChangeItem>(fetchPage, [category, query, source], "changes");
  const [rows, setRows] = useState<Record<string, ChangeRowState>>({});

  const activeFilters: ActiveFilterChip[] = [];
  if (category !== "all") {
    activeFilters.push({
      key: "category",
      label: `Category: ${UPDATE_CATEGORY_LABELS[category]}`,
      onRemove: () => setFilter("category", "all"),
    });
  }
  if (source !== "all") {
    const sourceTitle = sources.find((item) => item.id === source)?.title ?? source;
    activeFilters.push({
      key: "source",
      label: `Source: ${sourceTitle}`,
      onRemove: () => setFilter("source", "all"),
    });
  }
  if (filters.q) {
    activeFilters.push({
      key: "q",
      label: `Search: “${filters.q}”`,
      onRemove: () => {
        setFilter("q", "");
        setSearch("");
      },
    });
  }
  const hasFilters = activeFilters.length > 0;

  function handleClearAll() {
    clearAll();
    setSearch("");
  }

  async function toggleDetail(item: ChangeItem) {
    const current = rows[item.id];
    if (current?.open) {
      setRows((prev) => ({ ...prev, [item.id]: { ...prev[item.id], open: false } }));
      return;
    }
    if (current?.detail) {
      setRows((prev) => ({ ...prev, [item.id]: { ...current, open: true } }));
      return;
    }
    setRows((prev) => ({
      ...prev,
      [item.id]: { open: true, loading: true, detail: null, error: null },
    }));
    try {
      const detail = await getChange(item.id);
      setRows((prev) => ({
        ...prev,
        [item.id]: { open: true, loading: false, detail, error: null },
      }));
    } catch (error) {
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError(0, "unknown_error", "The change detail could not be loaded.");
      setRows((prev) => ({
        ...prev,
        [item.id]: { open: true, loading: false, detail: null, error: apiError },
      }));
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Diff log"
        title="Change Tracker"
        description="Changes detected between stored document versions. Old versions are never overwritten, so every change keeps its full trail. First-time pages are baselines and appear in What's New."
      />

      <ListingToolbar
        activeFilters={activeFilters}
        onClearAll={handleClearAll}
        resultCount={list.status === "ready" ? `${list.total} changes` : undefined}
      >
        <div className="space-y-4">
          <SearchInput
            id="changes-search"
            label="Search changes"
            placeholder="Search changes by title, summary or source..."
            value={search}
            onChange={setSearch}
          />
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filter changes by category"
              className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible"
            >
              {UPDATE_CATEGORIES.map((value) => {
                const active = category === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter("category", value)}
                    className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-smooth ${active
                        ? "bg-accent font-semibold text-accent-ink"
                        : "text-muted hover:text-ink"
                      }`}
                  >
                    {UPDATE_CATEGORY_LABELS[value]}
                  </button>
                );
              })}
            </div>
            <label className="sr-only" htmlFor="changes-source">
              Filter changes by source
            </label>
            <select
              id="changes-source"
              value={source}
              onChange={(event) => setFilter("source", event.target.value)}
              className="select-field rounded py-2 pl-3.5 pr-11 text-sm text-ink"
            >
              <option value="all">All sources</option>
              {sources.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-muted">
            <a
              href={rssChangesUrl(category, source)}
              className="hl-link font-medium"
              aria-label="RSS feed for these changes"
            >
              RSS feed
            </a>{" "}
            for this filter.
          </p>
        </div>
      </ListingToolbar>

      {list.status === "loading" || searchPending ? (
        <ListSkeleton rows={6} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            query
              ? `No changes match “${query}”.`
              : category === "all"
                ? "No document changes have been detected yet."
                : `No ${UPDATE_CATEGORY_LABELS[category]} changes have been detected yet.`
          }
          hint={
            hasFilters
              ? "Try clearing the filters. Changes are recorded only when a previously indexed page changes; newly indexed pages appear in What's New."
              : (
                <>
                  Changes are recorded only when a previously indexed page&rsquo;s content changes
                  between crawls. The first crawl of a page is a baseline, and newly indexed
                  pages appear in What&rsquo;s New instead.
                  {lastSync ? (
                    <>
                      {" "}
                      Last successful snapshot: <Timestamp value={lastSync} relative />.
                    </>
                  ) : null}
                </>
              )
          }
          action={
            hasFilters ? (
              <button type="button" onClick={handleClearAll} className="btn-secondary">
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface shadow-soft">
            {list.items.map((item, index) => {
              const row = rows[item.id];
              return (
                <motion.li
                  key={item.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.15,
                    ease: [0.16, 1, 0.3, 1],
                    delay: Math.min(index * 0.02, 0.16),
                  }}
                  className="px-5 py-4"
                >
                  <div className="flex flex-wrap items-baseline gap-2">
                    <ExternalLink
                      href={item.url}
                      className="font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                    >
                      {item.document_title}
                    </ExternalLink>
                    <Badge>{item.category}</Badge>
                    <Badge tone="accent">
                      v{item.old_version_number ?? "?"} → v{item.new_version_number}
                    </Badge>
                  </div>

                  {item.change_summary ? (
                    <div className="mt-2 text-sm leading-relaxed text-ink">
                      <span className="font-display text-[0.8125rem] font-[460] lowercase tracking-tight text-ink">
                        {summaryKindLabel(item.summary_kind)}:
                      </span>{" "}
                      <MarkdownText text={item.change_summary} />
                    </div>
                  ) : null}

                  {item.added_headings.length > 0 || item.removed_headings.length > 0 ? (
                    <dl className="mt-2 space-y-1 text-sm">
                      {item.added_headings.length > 0 ? (
                        <div className="flex gap-2">
                          <dt className="font-display text-xs font-[460] lowercase tracking-tight text-ok">+ added</dt>
                          <dd className="text-ok">{item.added_headings.join(", ")}</dd>
                        </div>
                      ) : null}
                      {item.removed_headings.length > 0 ? (
                        <div className="flex gap-2">
                          <dt className="font-display text-xs font-[460] lowercase tracking-tight text-bad">− removed</dt>
                          <dd className="text-bad">{item.removed_headings.join(", ")}</dd>
                        </div>
                      ) : null}
                    </dl>
                  ) : null}

                  <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
                    {item.source_title ? <span>Source: {item.source_title}</span> : null}
                    <span>
                      Detected: <Timestamp value={item.detected_at} />
                    </span>
                    <span>
                      {item.added_count} added / {item.removed_count} removed lines
                    </span>
                    <button
                      type="button"
                      aria-expanded={Boolean(row?.open)}
                      onClick={() => toggleDetail(item)}
                      className="rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink transition-all duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2"
                    >
                      {row?.open ? "Hide excerpt" : "View excerpt"}
                    </button>
                  </p>

                  {row?.open ? (
                    <div className="mt-3 space-y-3 border-l-2 border-line-strong pl-4">
                      {row.loading ? (
                        <p role="status" className="text-sm text-muted">
                          Loading excerpt…
                        </p>
                      ) : row.error ? (
                        <p role="alert" className="text-sm text-bad">
                          {row.error.message}
                        </p>
                      ) : row.detail ? (
                        <>
                          {row.detail.old_content_excerpt ? (
                            <div>
                              <h4 className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                                Previous version (excerpt)
                              </h4>
                              <pre className="mt-1.5 max-h-64 overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-muted">
                                {row.detail.old_content_excerpt}
                              </pre>
                            </div>
                          ) : null}
                          {row.detail.new_content_excerpt ? (
                            <div>
                              <h4 className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                                New version (excerpt)
                              </h4>
                              <pre className="mt-1.5 max-h-64 overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
                                {row.detail.new_content_excerpt}
                              </pre>
                            </div>
                          ) : null}
                          {row.detail.added_lines.length > 0 ? (
                            <div>
                              <h4 className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-ok">
                                Added lines
                              </h4>
                              <pre className="mt-1.5 max-h-64 overflow-x-auto whitespace-pre-wrap rounded-lg border border-ok/30 bg-ok-soft p-3 font-mono text-xs leading-relaxed text-ok">
                                {row.detail.added_lines.map((line) => `+ ${line}`).join("\n")}
                              </pre>
                            </div>
                          ) : null}
                          {row.detail.removed_lines.length > 0 ? (
                            <div>
                              <h4 className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-bad">
                                Removed lines
                              </h4>
                              <pre className="mt-1.5 max-h-64 overflow-x-auto whitespace-pre-wrap rounded-lg border border-bad/30 bg-bad-soft p-3 font-mono text-xs leading-relaxed text-bad">
                                {row.detail.removed_lines.map((line) => `- ${line}`).join("\n")}
                              </pre>
                            </div>
                          ) : null}
                          {!row.detail.old_content_excerpt &&
                            !row.detail.new_content_excerpt &&
                            row.detail.added_lines.length === 0 &&
                            row.detail.removed_lines.length === 0 ? (
                            <p className="text-sm text-muted">
                              No content excerpts are stored for this change.
                            </p>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </motion.li>
              );
            })}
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
