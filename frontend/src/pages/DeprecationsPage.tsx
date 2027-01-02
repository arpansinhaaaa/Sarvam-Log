import { useCallback, useState } from "react";
import { motion } from "motion/react";

import { Badge } from "../components/Badge";
import { CopyButton } from "../components/CopyButton";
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
import { getDeprecations } from "../services/api";
import type { DeprecationGuide, DeprecationSource } from "../types";

const PER_PAGE = 20;
const DEPRECATIONS_DEFAULTS = { q: "" };

function normaliseDeprecatedKey(item: string): string {
  return item
    .toLowerCase()
    .replace(/\(deprecated\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function guideSources(guide: DeprecationGuide): DeprecationSource[] {
  const listed = guide.sources ?? [];
  if (listed.length > 0) return listed;
  return [
    {
      source_title: guide.source_title,
      url: guide.url,
      last_verified_at: guide.last_verified_at,
    },
  ];
}

function dedupeSources(sources: DeprecationSource[]): DeprecationSource[] {
  const seen = new Set<string>();
  const result: DeprecationSource[] = [];
  for (const source of sources) {
    if (!source.url || seen.has(source.url)) continue;
    seen.add(source.url);
    result.push(source);
  }
  return result;
}

/** One card per normalised deprecated item, merging snippets and source links. */
function mergeGuides(items: DeprecationGuide[]): DeprecationGuide[] {
  const merged = new Map<string, DeprecationGuide>();
  for (const guide of items) {
    const key = normaliseDeprecatedKey(guide.deprecated_item) || guide.id;
    const sources = dedupeSources(guideSources(guide));
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...guide, sources });
      continue;
    }
    const existingSources = existing.sources ?? [];
    const codeChanges = [...existing.code_changes];
    for (const change of guide.code_changes) {
      if (!codeChanges.some((item) => item.language === change.language && item.code === change.code)) {
        codeChanges.push(change);
      }
    }
    merged.set(key, {
      ...existing,
      deprecated_date: existing.deprecated_date || guide.deprecated_date || null,
      shutdown_date: existing.shutdown_date || guide.shutdown_date || null,
      replacement: existing.replacement || guide.replacement || null,
      summary: existing.summary.length >= guide.summary.length ? existing.summary : guide.summary,
      code_changes: codeChanges,
      sources: dedupeSources([...existingSources, ...sources]),
    });
  }
  return [...merged.values()];
}

/** GET /api/deprecations — migration guides extracted from indexed documents. */
export function DeprecationsPage() {
  useSeo({
    title: "Sarvam AI Deprecation & Migration Guides | Sarvam Log",
    description:
      "Deprecated Sarvam AI models and APIs with shutdown dates, replacements and code changes, extracted from indexed public documentation and changelogs.",
    path: "/deprecations",
  });

  const [filters, setFilter, clearAll] = useUrlFilters(DEPRECATIONS_DEFAULTS);
  const { search, setSearch, query, pending: searchPending } = useUrlSearch("q", filters.q, setFilter);
  const [openCode, setOpenCode] = useState<Record<string, boolean>>({});

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getDeprecations({ page, perPage: PER_PAGE, q: query || undefined }),
    [query],
  );
  const list = usePagedList<DeprecationGuide>(fetchPage, [query], "deprecations");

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

  const visibleGuides = mergeGuides(list.items);
  const honestTotal = Math.max(
    visibleGuides.length,
    list.total - (list.items.length - visibleGuides.length),
  );

  return (
    <div>
      <PageHeader
        eyebrow="Migration"
        title="Deprecation Guides"
        description="Deprecated models and APIs found in indexed public documentation, with shutdown dates, replacements and code changes. Always confirm details on the official source."
      />

      <ListingToolbar
        activeFilters={activeFilters}
        onClearAll={handleClearAll}
        resultCount={
          list.status === "ready"
            ? `${honestTotal} deprecation ${honestTotal === 1 ? "guide" : "guides"} found`
            : undefined
        }
      >
        <SearchInput
          id="deprecations-search"
          label="Search deprecation guides"
          placeholder="Search by model, API, replacement or source"
          value={search}
          onChange={setSearch}
        />
      </ListingToolbar>

      {list.status === "loading" || searchPending ? (
        <ListSkeleton rows={4} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            query
              ? `No deprecation guides match “${query}”.`
              : "No deprecation notices were found in the indexed sources."
          }
          hint="Guides appear here only when an indexed document contains a deprecation, sunset or migration notice. Nothing is invented to fill this page."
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
          <ul className="space-y-5">
            {visibleGuides.map((guide, index) => {
              const sources = guideSources(guide);
              return (
                <motion.li
                  key={guide.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.15,
                    ease: [0.16, 1, 0.3, 1],
                    delay: Math.min(index * 0.02, 0.16),
                  }}
                  className="rounded-xl border border-line bg-surface p-5 shadow-soft"
                >
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h2 className="font-display text-lg font-[460] text-ink">
                      {guide.deprecated_item}
                    </h2>
                    <Badge tone="warn">{guide.kind}</Badge>
                    <Badge>DEPRECATED</Badge>
                  </div>

                  <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    {guide.deprecated_date ? (
                      <div>
                        <dt className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                          Deprecated date
                        </dt>
                        <dd className="mt-0.5 text-ink">{guide.deprecated_date}</dd>
                      </div>
                    ) : null}
                    <div>
                      <dt className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                        Shutdown date
                      </dt>
                      <dd className="mt-0.5 text-ink">
                        {guide.shutdown_date || "not documented"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                        Replacement
                      </dt>
                      <dd className="mt-0.5 text-ink">{guide.replacement || "not documented"}</dd>
                    </div>
                  </dl>

                  <p className="mt-3 text-sm leading-relaxed text-ink">{guide.summary}</p>

                  {guide.code_changes.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      {guide.code_changes.map((change, changeIndex) => {
                        const key = `${guide.id}-${changeIndex}`;
                        const open = Boolean(openCode[key]);
                        return (
                          <div key={key}>
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                aria-expanded={open}
                                onClick={() =>
                                  setOpenCode((prev) => ({ ...prev, [key]: !prev[key] }))
                                }
                                className="min-h-11 rounded-full border border-line bg-surface-2 px-4 py-2.5 font-mono text-xs text-muted transition-colors duration-150 ease-smooth hover:border-line-strong hover:text-ink"
                              >
                                {open ? "Hide" : "Show"} {change.language} code change
                              </button>
                              {open ? (
                                <CopyButton
                                  text={change.code}
                                  label={`Copy ${change.language} code change`}
                                />
                              ) : null}
                            </div>
                            {open ? (
                              <pre className="mt-1 max-w-full overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
                                <code>{change.code}</code>
                              </pre>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  <div className="mt-3 space-y-1.5 text-xs text-faint">
                    <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                      Sources
                    </p>
                    <ul className="space-y-1.5">
                      {sources.map((source) => (
                        <li
                          key={source.url}
                          className="flex flex-wrap items-baseline gap-x-4 gap-y-1"
                        >
                          <span>{source.source_title}</span>
                          <span>
                            Last verified: <Timestamp value={source.last_verified_at} />
                          </span>
                          <ExternalLink
                            href={source.url}
                            aria-label={`View original source: ${source.source_title}`}
                            className="ml-auto hl-link text-xs"
                          >
                            View original source
                          </ExternalLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                </motion.li>
              );
            })}
          </ul>
          <Pagination
            page={list.page}
            perPage={PER_PAGE}
            total={honestTotal}
            onPageChange={list.setPage}
          />
        </>
      )}
    </div>
  );
}
