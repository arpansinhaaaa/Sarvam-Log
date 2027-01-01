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
import type { DeprecationGuide } from "../types";

const PER_PAGE = 20;
const DEPRECATIONS_DEFAULTS = { q: "" };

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
        resultCount={list.status === "ready" ? `${list.total} deprecation guides found` : undefined}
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
            {list.items.map((guide, index) => (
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
                  <Badge>deprecated</Badge>
                </div>

                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
                      Shutdown date
                    </dt>
                    <dd className="mt-0.5 text-ink">
                      {guide.shutdown_date ?? "not documented"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
                      Replacement
                    </dt>
                    <dd className="mt-0.5 text-ink">{guide.replacement ?? "not documented"}</dd>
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
                              className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 font-mono text-xs text-muted transition-colors duration-150 ease-smooth hover:border-line-strong hover:text-ink"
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

                <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-faint">
                  <span>Source: {guide.source_title}</span>
                  <span>
                    Last verified: <Timestamp value={guide.last_verified_at} />
                  </span>
                  <ExternalLink href={guide.url} className="ml-auto hl-link text-xs">
                    View original source
                  </ExternalLink>
                </p>
              </motion.li>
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
