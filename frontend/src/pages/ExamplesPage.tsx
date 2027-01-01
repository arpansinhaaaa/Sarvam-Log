import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";

import { Badge } from "../components/Badge";
import { CopyButton } from "../components/CopyButton";
import { ExternalLink } from "../components/ExternalLink";
import { PageHeader } from "../components/PageHeader";
import { Pagination } from "../components/Pagination";
import { SearchInput } from "../components/SearchInput";
import { useSeo } from "../components/Seo";
import { EmptyMessage, ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { usePagedList } from "../hooks/usePagedList";
import { getExamples } from "../services/api";
import type { ExampleFacets, ExampleItem } from "../types";

const PER_PAGE = 20;
const SELECT_CLASS =
  "rounded border border-line bg-surface-2 px-3 py-2 text-sm text-ink transition-colors duration-150 ease-smooth hover:border-line-strong focus:border-accent focus:outline-none";

/** GET /api/examples — code examples from indexed API docs and guides. */
export function ExamplesPage() {
  useSeo({
    title: "Sarvam AI Cookbook & Code Examples — Search | Sarvam Log",
    description:
      "Search code examples from indexed Sarvam AI API documentation and guides, filtered by language and product, with copy buttons and source links.",
    path: "/examples",
  });

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const query = debouncedSearch.trim();
  const [language, setLanguage] = useState("all");
  const [product, setProduct] = useState("all");
  const [facets, setFacets] = useState<ExampleFacets | null>(null);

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
  }, [list.extra]);

  const languages = facets?.languages ?? [];
  const products = facets?.products ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Cookbook"
        title="Examples & Cookbook"
        description="Code examples extracted from indexed Sarvam AI API documentation and guides, exactly as documented, with copy buttons and source links."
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
                    onClick={() => setLanguage(value)}
                    className={`rounded-full px-3 py-1.5 font-mono text-xs font-medium transition-colors duration-150 ease-smooth ${
                      active
                        ? "bg-accent font-semibold text-accent-ink"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {value === "all" ? "All languages" : value}
                  </button>
                );
              })}
            </div>
            <label className="sr-only" htmlFor="examples-product">
              Filter examples by product
            </label>
            <select
              id="examples-product"
              value={product}
              onChange={(event) => setProduct(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="all">All products</option>
              {products.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
        </div>
      </PageHeader>

      {list.status === "loading" ? (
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
        />
      ) : (
        <>
          <p className="mb-4 text-sm text-muted">{list.total} examples</p>
          <ul className="space-y-5">
            {list.items.map((example, index) => (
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
                  <ExternalLink
                    href={example.url}
                    className="font-display font-[460] text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                  >
                    {example.doc_title}
                  </ExternalLink>
                  <Badge tone="accent">{example.language}</Badge>
                  {example.product ? <Badge>{example.product}</Badge> : null}
                </div>
                {example.heading ? (
                  <p className="mt-1 text-sm text-muted">{example.heading}</p>
                ) : null}
                <div className="mt-3 flex items-center justify-end">
                  <CopyButton text={example.code} label={`Copy ${example.language} example`} />
                </div>
                <pre className="mt-1 max-w-full overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
                  <code>{example.code}</code>
                </pre>
                <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-faint">
                  <span>
                    Indexed: <Timestamp value={example.indexed_at} />
                  </span>
                  <ExternalLink href={example.url} className="ml-auto hl-link text-xs">
                    Original documentation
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
