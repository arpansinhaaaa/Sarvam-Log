import { useCallback, useEffect, useState } from "react";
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
import { getExamples } from "../services/api";
import type { ExampleFacets, ExampleItem, ExampleSource } from "../types";

const PER_PAGE = 20;
const EXAMPLES_DEFAULTS = { language: "all", product: "all", q: "" };
const SELECT_CLASS = "select-field rounded py-2 pl-3.5 pr-11 text-sm text-ink";
const INTERNAL_PRODUCT_RE = /^(internal|migration|other|unknown|general|misc)$/i;

/** Normalise whitespace only: model-name variants stay distinct. */
function normaliseCode(code: string): string {
  return code
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function exampleSources(example: ExampleItem): ExampleSource[] {
  const listed = example.sources ?? [];
  if (listed.length > 0) return listed;
  return [
    {
      doc_title: example.doc_title,
      url: example.url,
      indexed_at: example.indexed_at,
    },
  ];
}

function dedupeExampleSources(sources: ExampleSource[]): ExampleSource[] {
  const seen = new Set<string>();
  const result: ExampleSource[] = [];
  for (const source of sources) {
    if (!source.url || seen.has(source.url)) continue;
    seen.add(source.url);
    result.push(source);
  }
  return result;
}

/** One card per distinct snippet (model variants stay distinct), merging source pages. */
function mergeExamples(items: ExampleItem[]): ExampleItem[] {
  const merged = new Map<string, ExampleItem>();
  for (const example of items) {
    const key = `${example.language}|${example.model ?? ""}|${normaliseCode(example.code)}`;
    const sources = dedupeExampleSources(exampleSources(example));
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...example, sources });
      continue;
    }
    merged.set(key, {
      ...existing,
      sources: dedupeExampleSources([...(existing.sources ?? []), ...sources]),
    });
  }
  return [...merged.values()];
}

/** GET /api/examples — code examples from indexed API docs and guides. */
export function ExamplesPage() {
  useSeo({
    title: "Sarvam AI Cookbook & Code Examples — Search | Sarvam Log",
    description:
      "Search code examples from indexed Sarvam AI API documentation and guides, filtered by language and product, with copy buttons and source links.",
    path: "/examples",
  });

  const [filters, setFilter, clearAll] = useUrlFilters(EXAMPLES_DEFAULTS);
  const { search, setSearch, query, pending: searchPending } = useUrlSearch("q", filters.q, setFilter);
  const language = filters.language;
  const product = filters.product;
  const [facets, setFacets] = useState<ExampleFacets | null>(null);
  const [pagesCount, setPagesCount] = useState(0);
  const [productSearch, setProductSearch] = useState("");

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getExamples({
        page,
        perPage: PER_PAGE,
        q: query || undefined,
        language: language === "all" ? undefined : language,
        product: product === "all" ? undefined : product,
      }),
    [query, language, product],
  );
  const list = usePagedList<ExampleItem>(fetchPage, [query, language, product], "examples");
  useEffect(() => {
    const next = list.extra?.facets as ExampleFacets | undefined;
    if (next) setFacets(next);
    const nextPages = list.extra?.pages_count;
    if (typeof nextPages === "number") setPagesCount(nextPages);
  }, [list.extra]);

  const languages = facets?.languages ?? [];
  const products = facets?.products ?? [];
  const languageCounts = facets?.language_counts ?? {};
  const productCounts = facets?.product_counts ?? {};
  const canonicalProducts = products.filter(
    (value) => !INTERNAL_PRODUCT_RE.test(value) || value === product,
  );
  const productNeedle = productSearch.trim().toLowerCase();
  const filteredProducts = canonicalProducts.filter((value) => {
    if (!productNeedle) return true;
    if (value === product) return true;
    return value.toLowerCase().includes(productNeedle);
  });
  const productFilterSearchable = canonicalProducts.length > 8;

  const activeFilters: ActiveFilterChip[] = [];
  if (language !== "all") {
    activeFilters.push({
      key: "language",
      label: `Language: ${language}`,
      onRemove: () => setFilter("language", "all"),
    });
  }
  if (product !== "all") {
    activeFilters.push({
      key: "product",
      label: `Product: ${product}`,
      onRemove: () => setFilter("product", "all"),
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
    setProductSearch("");
  }

  const visibleExamples = mergeExamples(list.items);
  const honestTotal = Math.max(
    visibleExamples.length,
    list.total - (list.items.length - visibleExamples.length),
  );

  return (
    <div>
      <PageHeader
        eyebrow="Cookbook"
        title="Examples & Cookbook"
        description="Code examples extracted from indexed Sarvam AI API documentation and guides, exactly as documented, with copy buttons and source links."
      />

      <ListingToolbar
        activeFilters={activeFilters}
        onClearAll={handleClearAll}
        resultCount={
          list.status === "ready"
            ? `${honestTotal} example${honestTotal === 1 ? "" : "s"}${pagesCount > 0 ? ` from ${pagesCount} page${pagesCount === 1 ? "" : "s"}` : ""}`
            : undefined
        }
      >
        <div className="space-y-4">
          <SearchInput
            id="examples-search"
            label="Search code examples"
            placeholder="Search by code, heading, product or doc title"
            value={search}
            onChange={setSearch}
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <div role="group" aria-label="Filter by language" className="flex flex-wrap gap-1.5">
              {["all", ...languages].map((value) => {
                const active = language === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter("language", value)}
                    className={`pill min-h-11 rounded-full px-4 py-2.5 font-mono text-xs font-medium transition-colors duration-150 ease-smooth ${
                      active
                        ? "bg-accent font-semibold text-accent-ink"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {value === "all" ? "All languages" : value}
                    {value !== "all" && languageCounts[value] ? (
                      <span aria-hidden="true" className="ml-1 text-faint">
                        {languageCounts[value]}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {productFilterSearchable ? (
              <input
                type="search"
                aria-label="Search products"
                placeholder="Search products"
                value={productSearch}
                onChange={(event) => setProductSearch(event.target.value)}
                className="search-field max-w-xs"
              />
            ) : null}
            <label className="sr-only" htmlFor="examples-product">
              Filter examples by product
            </label>
            <select
              id="examples-product"
              value={product}
              onChange={(event) => setFilter("product", event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="all">All products</option>
              {filteredProducts.map((value) => (
                <option key={value} value={value}>
                  {value}
                  {productCounts[value] ? ` (${productCounts[value]})` : ""}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-muted">
            Counts are deduplicated across pages: the same snippet repeated in several docs is shown
            once.
          </p>
        </div>
      </ListingToolbar>

      {list.status === "loading" || searchPending ? (
        <ListSkeleton rows={5} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            query
              ? `No examples match “${query}”.`
              : "No code examples match these filters."
          }
          hint="Examples appear here only after the crawler has indexed public documentation with code blocks. Nothing is invented to fill this page."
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
          <ul className="space-y-5">
            {visibleExamples.map((example, index) => {
              const sources = exampleSources(example);
              const title = example.model
                ? `${example.doc_title} · ${example.model}`
                : example.doc_title;
              return (
                <motion.li
                  key={example.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.15,
                    ease: [0.16, 1, 0.3, 1],
                    delay: Math.min(index * 0.02, 0.16),
                  }}
                  className="min-w-0 rounded-xl border border-line bg-surface p-5 shadow-soft"
                >
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h2 className="font-display font-[460] text-ink">
                      <ExternalLink
                        href={example.url}
                        className="underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                      >
                        {title}
                      </ExternalLink>
                    </h2>
                    <Badge tone="accent">{example.language}</Badge>
                    {example.product ? <Badge>{example.product}</Badge> : null}
                  </div>
                  {example.heading && example.heading !== example.doc_title ? (
                    <p className="mt-1 text-sm text-muted">{example.heading}</p>
                  ) : null}
                  <div className="mt-3 flex items-center justify-end">
                    <CopyButton text={example.code} label={`Copy ${example.language} example`} />
                  </div>
                  <pre className="mt-1 max-w-full overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
                    <code>{example.code}</code>
                  </pre>
                  <div className="mt-3 space-y-1.5 text-xs text-faint">
                    <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                      Source pages
                    </p>
                    <ul className="space-y-1.5">
                      {sources.map((source) => (
                        <li
                          key={source.url}
                          className="flex flex-wrap items-baseline gap-x-4 gap-y-1"
                        >
                          <ExternalLink
                            href={source.url}
                            aria-label={`Source page: ${source.doc_title}`}
                            className="hl-link text-xs"
                          >
                            {`Source: ${source.doc_title}`}
                          </ExternalLink>
                          <span>
                            Indexed: <Timestamp value={source.indexed_at} />
                          </span>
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
