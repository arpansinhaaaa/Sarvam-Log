import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";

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
import { getPricing } from "../services/api";
import type {
  PricingEntry,
  PricingGroup,
  PricingPageMeta,
  PricingSummary,
} from "../types";

/** Groups per page: a model group is never split across pages. */
const PER_PAGE = 20;
const PRICING_DEFAULTS = { kind: "all", q: "" };

const KINDS = [
  { value: "all", label: "All" },
  { value: "price", label: "Pricing" },
  { value: "rate_limit", label: "Rate limits" },
  { value: "limit", label: "Limits" },
];

/** Title Case a group heading without mangling acronyms or model IDs. */
function titleCaseHeading(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return "Other";
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (word.length >= 2 && word === word.toUpperCase()) return word;
      return word.replace(
        /(^|[-_])([a-z])/g,
        (_match, separator: string, letter: string) => `${separator}${letter.toUpperCase()}`,
      );
    })
    .join(" ");
}

function kindLabel(kind: PricingEntry["kind"]): string {
  if (kind === "rate_limit") return "Rate limit";
  if (kind === "limit") return "Limit";
  return "Price";
}

function kindTone(kind: PricingEntry["kind"]): Tone {
  if (kind === "rate_limit") return "accent";
  if (kind === "limit") return "warn";
  return "ok";
}

function entryValue(entry: PricingEntry): string {
  if (entry.value_part) return entry.value_part;
  if (entry.cells && entry.cells.length >= 3) return entry.cells.slice(2).join(" · ");
  if (entry.cells && entry.cells.length === 2) return entry.cells[1];
  return entry.value_text;
}

function kindCount(kind: string, summary: PricingSummary | null): number | undefined {
  if (!summary) return undefined;
  if (kind === "all") return summary.total_entries;
  if (kind === "price") return summary.price_total;
  if (kind === "rate_limit") return summary.rate_limit_total;
  if (kind === "limit") return summary.limit_total;
  return undefined;
}

/** GET /api/pricing — source-linked pricing, rate-limit and input-limit rows. */
export function PricingPage() {
  useSeo({
    title: "Sarvam AI Pricing & Rate Limits — Source-Linked Dashboard | Sarvam Log",
    description:
      "Pricing, rate-limit and input-limit rows extracted from indexed Sarvam AI pricing and documentation pages, with source links and last verified timestamps.",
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
  const list = usePagedList<PricingEntry>(fetchPage, [query, kind]);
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

  // The API returns groups already sorted and whole; fall back to grouping the
  // page items if an older payload has no groups field.
  const apiGroups = list.extra?.groups as PricingGroup[] | undefined;
  const groups: PricingGroup[] =
    apiGroups && apiGroups.length > 0
      ? apiGroups
      : (() => {
          const map = new Map<string, PricingEntry[]>();
          for (const entry of list.items) {
            const label = titleCaseHeading(entry.group || entry.label || "Other");
            const existing = map.get(label);
            if (existing) existing.push(entry);
            else map.set(label, [entry]);
          }
          return Array.from(map, ([group, items]) => ({ group, items }));
        })();
  const meta = list.meta as PricingPageMeta | null;
  const perPage = meta?.per_page || PER_PAGE;
  const totalGroups = meta?.total_groups ?? groups.length;

  function handleClearAll() {
    clearAll();
    setSearch("");
  }

  return (
    <div>
      <PageHeader
        eyebrow="Pricing"
        title="Pricing & Rate Limits"
        description="Exact price, rate-limit and input-limit rows quoted from indexed public pages, grouped by model or API, with the source link and when the page was last verified. Always confirm on the official page before relying on a number."
      />

      <ListingToolbar
        activeFilters={activeFilters}
        onClearAll={handleClearAll}
        resultCount={
          list.status === "ready"
            ? `${list.total} ${list.total === 1 ? "entry" : "entries"}`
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
              const count = kindCount(item.value, summary);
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
                  {count !== undefined ? (
                    <span aria-hidden="true" className="ml-1.5 tabular-nums opacity-70">
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </ListingToolbar>

      {summary ? (
        <div className="mb-6 grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-soft sm:grid-cols-3">
          <div>
            <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
              Entries
            </p>
            <p className="mt-1 font-display text-xl font-[460] text-ink">{list.total}</p>
          </div>
          <div>
            <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
              Sources
            </p>
            <p className="mt-1 font-display text-xl font-[460] text-ink">{summary.sources_count}</p>
          </div>
          <div>
            <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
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
              : "No pricing, rate-limit or input-limit rows were found in the indexed sources."
          }
          hint="Entries appear here only when an indexed pricing or documentation page contains a numeric price, rate limit or input limit. Nothing is invented to fill this page."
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
            <section key={group.group} className="mb-6">
              <h2 className="mb-2 font-display text-lg font-[460] text-ink">{group.group}</h2>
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
                      <Badge tone={kindTone(entry.kind)}>{kindLabel(entry.kind)}</Badge>
                      {entry.item &&
                      entry.item.toLowerCase() !== group.group.toLowerCase() &&
                      entry.item.toLowerCase() !== kindLabel(entry.kind).toLowerCase() ? (
                        <span className="text-sm font-medium text-ink">{entry.item}</span>
                      ) : null}
                    </div>
                    <p className="mt-2 break-words font-mono text-sm leading-relaxed text-ink">
                      {entryValue(entry)}
                    </p>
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
            perPage={perPage}
            total={totalGroups}
            itemLabel="groups"
            onPageChange={list.setPage}
          />
        </>
      )}
    </div>
  );
}
