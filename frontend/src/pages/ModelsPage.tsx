import { useCallback, useState } from "react";
import { motion } from "motion/react";

import { Badge } from "../components/Badge";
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
import { getModels } from "../services/api";
import type { ModelItem } from "../types";

const PER_PAGE = 20;

/** GET /api/models — model catalogue grounded in indexed model documentation only. */
export function ModelsPage() {
  useSeo({
    title: "Sarvam AI Models — Model Explorer | Sarvam Log",
    description:
      "Browse the Sarvam AI model catalogue from indexed public documentation — model IDs, documented capabilities, supported languages and official documentation links.",
    path: "/models",
  });

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getModels({ q: debouncedSearch.trim() || undefined, page, perPage: PER_PAGE }),
    [debouncedSearch],
  );
  const list = usePagedList<ModelItem>(fetchPage, [debouncedSearch], "models");

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue"
        title="Model Explorer"
        description="Sarvam AI models documented in the indexed knowledge base. All information comes from indexed public documentation — nothing is hand-entered."
      >
        <SearchInput
          id="model-search"
          label="Search models"
          placeholder="Search by model ID, name or description"
          value={search}
          onChange={setSearch}
        />
      </PageHeader>

      {list.status === "loading" ? (
        <ListSkeleton rows={6} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            debouncedSearch
              ? `No indexed models match “${debouncedSearch.trim()}”.`
              : "The knowledge base has not indexed any model pages yet."
          }
          hint="Model entries appear here only after the crawler has indexed public model documentation. No model facts are invented to fill this page."
        />
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2">
            {list.items.map((model, index) => (
              <motion.li
                key={model.document_id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.15,
                  ease: [0.16, 1, 0.3, 1],
                  delay: Math.min(index * 0.02, 0.16),
                }}
                className="flex flex-col rounded-xl border border-line bg-surface p-5 shadow-soft"
              >
                <div className="flex flex-wrap items-baseline gap-2">
                  <ExternalLink
                    href={model.url}
                    className="font-display font-[460] text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                  >
                    {model.name}
                  </ExternalLink>
                  <span className="font-mono text-xs text-faint">{model.model_id}</span>
                  <Badge>{model.category}</Badge>
                </div>

                {model.description ? (
                  <div className="mt-2 text-sm leading-relaxed text-ink"><MarkdownText text={model.description} /></div>
                ) : null}

                {model.capabilities.length > 0 ? (
                  <div className="mt-3">
                    <h3 className="text-[0.8125rem] font-semibold lowercase text-ink">
                      Documented sections
                    </h3>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {model.capabilities.map((capability) => (
                        <li key={capability}>
                          <Badge tone="accent">{capability}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {model.documented_languages.length > 0 ? (
                  <p className="mt-3 font-mono text-xs text-muted">
                    Documented languages: {model.documented_languages.join(", ")}
                  </p>
                ) : null}

                <p className="mt-auto flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-4 text-xs text-faint">
                  <span>
                    Indexed: <Timestamp value={model.indexed_at} />
                  </span>
                  {model.last_changed_at ? (
                    <span>
                      Last changed: <Timestamp value={model.last_changed_at} />
                    </span>
                  ) : null}
                  <ExternalLink
                    href={model.url}
                    className="ml-auto hl-link text-xs"
                  >
                    Documentation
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
