import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";

import { Badge } from "../components/Badge";
import { CopyButton } from "../components/CopyButton";
import { ExternalLink } from "../components/ExternalLink";
import { MarkdownText } from "../components/MarkdownText";
import { useSeo } from "../components/Seo";
import { PageHeader } from "../components/PageHeader";
import { Pagination } from "../components/Pagination";
import { SearchInput } from "../components/SearchInput";
import { EmptyMessage, ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { usePagedList } from "../hooks/usePagedList";
import { dedupeByUrl } from "../utils/format";
import { getApis } from "../services/api";
import type { ApiDocItem, ApiFacets } from "../types";

const PER_PAGE = 20;
const DEFAULT_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const SELECT_CLASS = "select-field rounded py-2 pl-3.5 pr-11 text-sm text-ink";

/** GET /api/apis — API documentation grounded in indexed pages only. */
export function ApisPage() {
  useSeo({
    title: "Sarvam AI API Reference & Integration Guides | Sarvam Log",
    description:
      "Sarvam AI API documentation from indexed public sources — endpoints, request and response examples, code samples and integration guides for developers.",
    path: "/apis",
  });

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const query = debouncedSearch.trim();
  const [product, setProduct] = useState("all");
  const [method, setMethod] = useState("all");
  const [openExamples, setOpenExamples] = useState<Record<string, boolean>>({});
  const [facets, setFacets] = useState<ApiFacets | null>(null);

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getApis({
        q: query || undefined,
        product: product === "all" ? undefined : product,
        method: method === "all" ? undefined : method,
        page,
        perPage: PER_PAGE,
      }),
    [query, product, method],
  );
  const list = usePagedList<ApiDocItem>(fetchPage, [query, product, method], "apis");
  useEffect(() => {
    const next = list.extra?.facets as ApiFacets | undefined;
    if (next) setFacets(next);
  }, [list.extra]);
  const products = facets?.products ?? [];
  const methods = facets?.methods?.length ? facets.methods : DEFAULT_METHODS;

  function toggleExample(key: string) {
    setOpenExamples((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue"
        title="API Explorer"
        description="Sarvam AI API documentation indexed from public sources, with endpoint paths and code examples exactly as documented."
      >
        <div className="space-y-4">
          <SearchInput
            id="api-search"
            label="Search API documentation"
            placeholder="Search by title, endpoint or description"
            value={search}
            onChange={setSearch}
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="sr-only" htmlFor="api-product">
              Filter API pages by product
            </label>
            <select
              id="api-product"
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
            <div
              role="group"
              aria-label="Filter API pages by HTTP method"
              className="flex flex-wrap gap-1.5"
            >
              {["all", ...methods].map((value) => {
                const active = method === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMethod(value)}
                    className={`rounded-full px-3 py-1.5 font-mono text-xs font-medium transition-colors duration-150 ease-smooth ${
                      active
                        ? "bg-accent font-semibold text-accent-ink"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {value === "all" ? "All methods" : value}
                  </button>
                );
              })}
            </div>
            <Link to="/examples" className="btn-secondary">
              Examples
            </Link>
            <Link to="/playground" className="btn-secondary">
              Playground
            </Link>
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
              ? `No indexed API pages match “${query}”.`
              : "No indexed API pages match these filters."
          }
          hint="API pages appear here only after the crawler has indexed public API documentation. No endpoints, parameters or examples are invented to fill this page."
        />
      ) : (
        <>
          <p className="mb-4 text-sm text-muted">{list.total} API pages indexed</p>
          <ul className="min-w-0 space-y-5">
            {dedupeByUrl(list.items).map((doc, index) => (
              <motion.li
                key={doc.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.15,
                  ease: [0.16, 1, 0.3, 1],
                  delay: Math.min(index * 0.02, 0.16),
                }}
                className="min-w-0 rounded-xl border border-line bg-surface px-5 py-4 shadow-soft"
              >
                <div className="flex flex-wrap items-baseline gap-2">
                  <ExternalLink
                    href={doc.url}
                    className="font-display font-[460] text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                  >
                    {doc.title}
                  </ExternalLink>
                  <Badge>{doc.category}</Badge>
                  {doc.product ? <Badge tone="accent">{doc.product}</Badge> : null}
                </div>

                {doc.description ? (
                  <div className="mt-2 text-sm leading-relaxed text-ink">
                    <MarkdownText text={doc.description} />
                  </div>
                ) : null}

                {doc.endpoints.length > 0 ? (
                  <div className="mt-3">
                    <h3 className="font-display text-[0.8125rem] font-[460] lowercase tracking-tight text-ink">
                      Endpoints
                    </h3>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {doc.endpoints.map((endpoint) => (
                        <li
                          key={endpoint}
                          className="rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-xs text-ink"
                        >
                          {endpoint}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {doc.examples
                  .filter(
                    (example, exampleIndex, all) =>
                      all.findIndex(
                        (other) =>
                          other.language === example.language && other.code === example.code,
                      ) === exampleIndex,
                  )
                  .map((example) => {
                  const key = `${doc.id}-${example.language}`;
                  const open = Boolean(openExamples[key]);
                  return (
                    <div key={key} className="mt-3 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => toggleExample(key)}
                          className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 font-mono text-xs text-muted transition-colors duration-150 ease-smooth hover:border-line-strong hover:text-ink"
                        >
                          {open ? "Hide" : "Show"} {example.language} example
                        </button>
                        {open ? (
                          <CopyButton
                            text={example.code}
                            label={`Copy ${example.language} example`}
                          />
                        ) : null}
                      </div>
                      {open ? (
                        <pre className="mt-1 max-w-full overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
                          <code>{example.code}</code>
                        </pre>
                      ) : null}
                    </div>
                  );
                })}

                <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-faint">
                  <span>
                    Indexed: <Timestamp value={doc.indexed_at} />
                  </span>
                  <ExternalLink href={doc.url} className="ml-auto hl-link text-xs">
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
