import { useCallback, useState } from "react";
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
import { getApis } from "../services/api";
import type { ApiDocItem } from "../types";

const PER_PAGE = 20;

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

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getApis({ q: debouncedSearch.trim() || undefined, page, perPage: PER_PAGE }),
    [debouncedSearch],
  );
  const list = usePagedList<ApiDocItem>(fetchPage, [debouncedSearch], "apis");

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue"
        title="API Explorer"
        description="Sarvam AI API documentation indexed from public sources, with endpoint paths and code examples exactly as documented."
      >
        <SearchInput
          id="api-search"
          label="Search API documentation"
          placeholder="Search by title, endpoint or description"
          value={search}
          onChange={setSearch}
        />
      </PageHeader>

      {list.status === "loading" ? (
        <ListSkeleton rows={5} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            debouncedSearch
              ? `No indexed API pages match “${debouncedSearch.trim()}”.`
              : "The knowledge base has not indexed any API documentation yet."
          }
          hint="API pages appear here only after the crawler has indexed public API documentation. No endpoints, parameters or examples are invented to fill this page."
        />
      ) : (
        <>
          <ul className="space-y-5">
            {list.items.map((doc, index) => (
              <motion.li
                key={doc.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.15,
                  ease: [0.16, 1, 0.3, 1],
                  delay: Math.min(index * 0.02, 0.16),
                }}
                className="rounded-xl border border-line bg-surface px-5 py-4 shadow-soft"
              >
                <div className="flex flex-wrap items-baseline gap-2">
                  <ExternalLink
                    href={doc.url}
                    className="font-display font-[460] text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                  >
                    {doc.title}
                  </ExternalLink>
                  <Badge>{doc.category}</Badge>
                </div>

                {doc.description ? (
                  <div className="mt-2 text-sm leading-relaxed text-ink"><MarkdownText text={doc.description} /></div>
                ) : null}

                {doc.endpoints.length > 0 ? (
                  <div className="mt-3">
                    <h3 className="text-[0.8125rem] font-semibold lowercase text-ink">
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

                {doc.examples.map((example) => (
                  <div key={`${doc.id}-${example.language}`} className="mt-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-mono text-xs text-muted">{example.language}</h4>
                      <CopyButton text={example.code} label={`Copy ${example.language} example`} />
                    </div>
                    <pre className="mt-1 overflow-x-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
                      <code>{example.code}</code>
                    </pre>
                  </div>
                ))}

                <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-faint">
                  <span>
                    Indexed: <Timestamp value={doc.indexed_at} />
                  </span>
                  <ExternalLink
                    href={doc.url}
                    className="ml-auto hl-link text-xs"
                  >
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
