import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";

import { Badge } from "../components/Badge";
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
import { getPricing } from "../services/api";
import type { PricingEntry, PricingSummary } from "../types";

const PER_PAGE = 20;
const PRICING_DEFAULTS = { kind: "all", q: "" };

const KINDS = [
  { value: "all", label: "All" },
  { value: "price", label: "Pricing" },
  { value: "rate_limit", label: "Rate limits" },
];

/** Title Case a group heading without mangling model IDs or acronyms. */
function titleCaseHeading(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return "Other";
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (!word || /^[A-Z0-9]/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function normalisePricingKey(entry: PricingEntry): string {
  const value = (entry.cells && entry.cells.length > 0 ? entry.cells.join(" ") : entry.value_text)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  return `${entry.kind}|${titleCaseHeading(entry.label).toLowerCase()}|${value}`;
}

/** Collapse identical normalised rows while preserving the backend's stable order. */
function dedupePricing(items: PricingEntry[]): PricingEntry[] {
  const seen = new Set<string>();
  const result: PricingEntry[] = [];
  for (const entry of items) {
    const key = normalisePricingKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(entry);
  }
  return result;
}

/** GET /api/pricing — source-linked pricing and rate-limit lines from indexed pages. */
export function PricingPage() {
  useSeo({
    title: "Sarvam AI Pricing & Rate Limits — Source-Linked Dashboard | Sarvam Log",
    description:
      "Pricing and rate-limit lines extracted from indexed Sarvam AI pricing and documentation pages, with source links and last verified timestamps.",
    path: "/pricing",
  });

  const [filters, setFilter, clearAll] = useUrlFilters(PRICING_DEFAULTS);
  const { search, setSearch, query, pending: searchPending } = useUrlSearch("q", filters.q, setFilter);
  const kind = filters.kind;
  const [summary, setSummary] = useState<PricingSummary | null>(null);

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getPricing({ page, perPage: PER_PAGE, q: query || undefined, kind }),
    [query, kind],
  );
  const list = usePagedList<PricingEntry>(fetchPage, [query, kind], "pricing");
  useEffect(() => {
    const next = list.extra?.summary as PricingSummary | undefined;
    if (next) setSummary(next);
  }, [list.extra]);

  const activeFilters: ActiveFilterChip[] = [];
  if (kind !== "all") {
    activeFilters.push({
      key: "kind",
      label: `Kind: ${KINDS.find((item) => item.value === kind)?.label ?? kind}`,
      onRemove: () => setFilter("kind", "all"),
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

  // Group rows by model/API label so a long flat list reads as sections.
  const visibleItems = dedupePricing(list.items);
  const honestTotal = Math.max(
    visibleItems.length,
    list.total - (list.items.length - visibleItems.length),
  );
  const groups: { label: string; items: PricingEntry[] }[] = [];
  const groupIndex = new Map<string, number>();
  for (const entry of visibleItems) {
    const label = titleCaseHeading(entry.label || "Other");
    const existing = groupIndex.get(label);
    if (existing !== undefined) {
      groups[existing].items.push(entry);
    } else {
      groupIndex.set(label, groups.length);
      groups.push({ label, items: [entry] });
    }
  }

  function handleClearAll() {
    clearAll();
    setSearch("");
  }

  return (
    <div>
      <PageHeader
        eyebrow="Pricing"
        title="Pricing & Rate Limits"
        description="Exact price and rate-limit lines quoted from indexed public pages, with the source link and when the page was last verified. Always confirm on the official page before relying on a number."
      />

      <ListingToolbar
        activeFilters={activeFilters}
        onClearAll={handleClearAll}
        resultCount={
          list.status === "ready"
            ? `${honestTotal} ${honestTotal === 1 ? "entry" : "entries"}`
            : undefined
        }
      >
        <div className="space-y-4">
          <SearchInput
            id="pricing-search"
            label="Search pricing and rate limits"
            placeholder="Search by model, product or price line"
            value={search}
            onChange={setSearch}
          />
          <div role="group" aria-label="Filter by kind" className="flex flex-wrap gap-2.5">
            {KINDS.map((item) => {
              const active = kind === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter("kind", item.value)}
                  className={`pill min-h-11 rounded-full px-4 py-2.5 text-xs font-medium transition-colors duration-150 ease-smooth ${
                    active ? "bg-accent font-semibold text-accent-ink" : "text-muted hover:text-ink"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </ListingToolbar>

      {summary ? (
        <div className="mb-6 grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-soft sm:grid-cols-3">
          <div>
            <p className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
              Entries
            </p>
            <p className="mt-1 font-display text-xl font-[460] text-ink">{summary.total_entries}</p>
          </div>
          <div>
            <p className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
              Sources
            </p>
            <p className="mt-1 font-display text-xl font-[460] text-ink">{summary.sources_count}</p>
          </div>
          <div>
            <p className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
              Last verified from source
            </p>
            <p className="mt-1 text-sm text-ink">
              <Timestamp value={summary.last_verified_at} />
            </p>
          </div>
        </div>
      ) : null}

      {list.status === "loading" || searchPending ? (
        <ListSkeleton rows={5} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            query
              ? `No pricing entries match “${query}”.`
              : "No pricing or rate-limit lines were found in the indexed sources."
          }
          hint="Entries appear here only when an indexed pricing or documentation page contains a price or rate-limit line. Nothing is invented to fill this page."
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
          {groups.map((group) => (
            <section key={group.label} className="mb-6">
              <h2 className="mb-2 font-display text-lg font-[460] text-ink">{group.label}</h2>
              <ul className="space-y-4">
                {group.items.map((entry, index) => (
                  <motion.li
                    key={entry.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.15,
                      ease: [0.16, 1, 0.3, 1],
                      delay: Math.min(index * 0.02, 0.16),
                    }}
                    className="rounded-xl border border-line bg-surface p-5 shadow-soft"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={entry.kind === "rate_limit" ? "accent" : "ok"}>
                        {entry.kind === "rate_limit" ? "Rate limit" : "Price"}
                      </Badge>
                    </div>
                    {entry.cells && entry.cells.length > 1 ? (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {entry.cells.map((cell, cellIndex) => (
                          <span
                            key={`${entry.id}-${cellIndex}`}
                            className="rounded-md border border-line bg-surface-2 px-2 py-1 font-mono text-xs leading-relaxed text-ink"
                          >
                            {cell}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 break-words font-mono text-sm leading-relaxed text-ink">
                        {entry.value_text}
                      </p>
                    )}
                    <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-faint">
                      <span>Source: {entry.source_title}</span>
                      <span>
                        Last verified: <Timestamp value={entry.last_verified_at} />
                      </span>
                      <ExternalLink href={entry.url} className="ml-auto hl-link text-xs">
                        View original source
                      </ExternalLink>
                    </p>
                  </motion.li>
                ))}
              </ul>
            </section>
          ))}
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
