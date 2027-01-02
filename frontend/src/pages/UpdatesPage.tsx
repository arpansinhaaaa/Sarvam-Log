import { useCallback, useMemo } from "react";
import { motion } from "motion/react";

import { Badge, type Tone } from "../components/Badge";
import { ExternalLink } from "../components/ExternalLink";
import { KnowledgeFreshness } from "../components/KnowledgeFreshness";
import { FreshnessNotice } from "../components/FreshnessNotice";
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
import { atomUpdatesUrl, getUpdates, jsonFeedUrl, rssUpdatesUrl } from "../services/api";
import { formatUtc, formatUtcDate, dedupeByUrl, summaryKindLabel } from "../utils/format";
import {
  UPDATE_CATEGORIES,
  UPDATE_CATEGORY_LABELS,
  type UpdateCategory,
  type UpdateItem,
} from "../types";

const PER_PAGE = 20;
const UPDATES_DEFAULTS = { category: "all", q: "" };

/** Status derived from the fields the crawler actually records. */
function updateStatus(item: UpdateItem): { label: string; tone: Tone } {
  if (item.kind === "changed") return { label: "updated", tone: "neutral" };
  if (item.category === "github_release") return { label: "release", tone: "ok" };
  return { label: "newly indexed", tone: "accent" };
}

function categoryLabel(category: string): string {
  return UPDATE_CATEGORY_LABELS[category as UpdateCategory] ?? category;
}

interface UpdateGroup {
  key: string;
  label: string;
  items: UpdateItem[];
}

/** Group updates by publication date when known, otherwise by detection date,
 * preserving the API's newest-published-first order. */
function groupByDate(items: UpdateItem[]): UpdateGroup[] {
  const groups: UpdateGroup[] = [];
  const index = new Map<string, UpdateGroup>();
  for (const item of items) {
    const dateValue = item.publication_date ?? item.detected_at;
    const key = formatUtc(dateValue).slice(0, 10) || "unknown";
    let group = index.get(key);
    if (!group) {
      group = {
        key,
        label: key === "unknown" ? "Unknown date" : formatUtcDate(dateValue),
        items: [],
      };
      index.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** GET /api/updates — chronological feed of newly indexed and changed documents. */
export function UpdatesPage() {
  useSeo({
    title: "What's New — Sarvam AI Updates & Changelog | Sarvam Log",
    description:
      "Newly discovered and recently changed Sarvam AI content — documentation updates, API changes, model releases, blog posts and changelogs, detected by an automated documentation crawler.",
    path: "/updates",
  });

  const [filters, setFilter, clearAll] = useUrlFilters(UPDATES_DEFAULTS);
  const { search, setSearch, query, pending: searchPending } = useUrlSearch("q", filters.q, setFilter);
  const category = (UPDATE_CATEGORIES as readonly string[]).includes(filters.category)
    ? (filters.category as UpdateCategory)
    : "all";

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getUpdates({ page, perPage: PER_PAGE, category, q: query || undefined }),
    [category, query],
  );
  const list = usePagedList<UpdateItem>(fetchPage, [category, query], "updates");
  const groups = useMemo(() => groupByDate(dedupeByUrl(list.items)), [list.items]);

  const activeFilters: ActiveFilterChip[] = [];
  if (category !== "all") {
    activeFilters.push({
      key: "category",
      label: `Category: ${UPDATE_CATEGORY_LABELS[category]}`,
      onRemove: () => setFilter("category", "all"),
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

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Timeline"
        title="What's New"
        description="Newly discovered and recently changed Sarvam AI content, detected by the knowledge crawler. Summaries are labelled by how they were produced."
      />

      <FreshnessNotice />

      <ListingToolbar
        activeFilters={activeFilters}
        onClearAll={handleClearAll}
        resultCount={list.status === "ready" ? `${list.total} updates` : undefined}
      >
        <div className="space-y-4">
          <SearchInput
            id="updates-search"
            label="Search updates"
            placeholder="Search updates, models, APIs, documentation..."
            value={search}
            onChange={setSearch}
          />
          <div
            role="group"
            aria-label="Filter by category"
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
                  className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium lowercase transition-colors duration-150 ease-smooth ${
                    active
                      ? "bg-accent font-semibold text-accent-ink"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {UPDATE_CATEGORY_LABELS[value]}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted">
            <a
              href={rssUpdatesUrl(category)}
              className="hl-link font-medium"
              aria-label={`RSS feed for ${UPDATE_CATEGORY_LABELS[category]} updates`}
            >
              RSS feed
            </a>{" "}
            <a
              href={atomUpdatesUrl(category)}
              className="hl-link font-medium"
              aria-label={`Atom feed for ${UPDATE_CATEGORY_LABELS[category]} updates`}
            >
              Atom feed
            </a>{" "}
            <a
              href={jsonFeedUrl(category)}
              className="hl-link font-medium"
              aria-label={`JSON feed for ${UPDATE_CATEGORY_LABELS[category]} updates`}
            >
              JSON feed
            </a>{" "}
            for this category (pull-only, no email).
          </p>
        </div>
      </ListingToolbar>

      <div className="mb-6">
        <KnowledgeFreshness />
      </div>

      {list.status === "loading" || searchPending ? (
        <ListSkeleton rows={6} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            query
              ? `No updates match “${query}”.`
              : category === "all"
                ? "No updates have been detected yet."
                : `No ${UPDATE_CATEGORY_LABELS[category]} updates have been detected yet.`
          }
          hint={
            query
              ? "Try a different search term or category. Only indexed updates are shown."
              : "The crawler has not recorded new or changed content in this category. Nothing is shown here until a real update is indexed."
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
          {/* Timeline: lime dots mark newly indexed pages, blue dots mark changes. */}
          <div className="relative border-l border-line pl-6">
            {groups.map((group) => (
              <section key={group.key} className="mt-10 first:mt-0">
                <h2 className="mb-4 font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
                  {group.label}
                </h2>
                <ul className="divide-y divide-line">
                  {group.items.map((item, index) => {
                    const status = updateStatus(item);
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
                        className="relative py-6 first:pt-0 last:pb-0"
                      >
                        <div className="relative">
                          <span
                            aria-hidden="true"
                            className={`absolute -left-[31px] top-[0.15rem] h-3.5 w-3.5 rounded-full border-[3px] border-canvas ${
                              item.kind === "new" ? "bg-accent" : "bg-blue"
                            }`}
                          />
                          <ExternalLink
                            href={item.url}
                            className="font-display text-lg font-[460] tracking-tight text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                          >
                            {item.title}
                          </ExternalLink>

                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <Badge tone={status.tone}>{status.label}</Badge>
                            <Badge>{categoryLabel(item.category)}</Badge>
                          </div>

                          {item.summary ? (
                            <div className="mt-3 text-[0.9375rem] leading-relaxed text-ink">
                              {item.summary_kind && item.summary_kind !== "excerpt" ? (
                                <span className="mr-1.5 font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-faint">
                                  {summaryKindLabel(item.summary_kind)}:
                                </span>
                              ) : null}
                              <MarkdownText text={item.summary} />
                            </div>
                          ) : null}

                          <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
                            <span>Source: {item.source_title}</span>
                            <span>
                              Detected: <Timestamp value={item.detected_at} />
                            </span>
                            {item.publication_date ? (
                              <span>
                                Published: <Timestamp value={item.publication_date} />
                              </span>
                            ) : null}
                            <ExternalLink
                              href={item.url}
                              className="font-medium text-accent-text underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                            >
                              View original source
                            </ExternalLink>
                          </p>
                        </div>
                      </motion.li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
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
