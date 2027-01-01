import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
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

const MODALITIES = [
  { value: "all", label: "All modalities" },
  { value: "text", label: "Text" },
  { value: "tts", label: "Text to speech" },
  { value: "asr", label: "Speech to text" },
  { value: "translation", label: "Translation" },
  { value: "vision", label: "Vision" },
  { value: "embeddings", label: "Embeddings" },
];

const LANGUAGES = [
  "all",
  "en-IN",
  "hi-IN",
  "bn-IN",
  "ta-IN",
  "te-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "pa-IN",
  "or-IN",
  "od-IN",
  "as-IN",
  "ur-IN",
];

const CONTEXTS = [
  { value: "all", label: "Any context" },
  { value: "64000", label: "64K+" },
  { value: "128000", label: "128K+" },
  { value: "256000", label: "256K+" },
  { value: "1000000", label: "1M+" },
];

const SORTS = [
  { value: "recent", label: "Recently indexed" },
  { value: "name", label: "Name A-Z" },
  { value: "languages", label: "Most languages" },
  { value: "context", label: "Largest context" },
];

const SELECT_CLASS =
  "rounded border border-line bg-surface-2 px-3 py-2 text-sm text-ink transition-colors duration-150 ease-smooth hover:border-line-strong focus:border-accent focus:outline-none";

function formatContext(value: number | null): string | null {
  if (!value) return null;
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M tokens`;
  }
  if (value >= 1000) return `${Math.round(value / 1000)}K tokens`;
  return `${value} tokens`;
}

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
  const query = debouncedSearch.trim();
  const [modality, setModality] = useState("all");
  const [language, setLanguage] = useState("all");
  const [context, setContext] = useState("all");
  const [sort, setSort] = useState("recent");

  const fetchPage = useCallback(
    ({ page }: { page: number }) =>
      getModels({
        q: query || undefined,
        modality: modality === "all" ? undefined : modality,
        language: language === "all" ? undefined : language,
        minContext: context === "all" ? undefined : Number(context),
        sort,
        page,
        perPage: PER_PAGE,
      }),
    [query, modality, language, context, sort],
  );
  const list = usePagedList<ModelItem>(
    fetchPage,
    [query, modality, language, context, sort],
    "models",
  );

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue"
        title="Model Explorer"
        description="Sarvam AI models documented in the indexed knowledge base. All information comes from indexed public documentation — nothing is hand-entered."
      >
        <div className="space-y-4">
          <SearchInput
            id="model-search"
            label="Search models"
            placeholder="Search by model ID, name or description"
            value={search}
            onChange={setSearch}
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="sr-only" htmlFor="model-modality">
              Filter models by modality
            </label>
            <select
              id="model-modality"
              value={modality}
              onChange={(event) => setModality(event.target.value)}
              className={SELECT_CLASS}
            >
              {MODALITIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="model-language">
              Filter models by documented language
            </label>
            <select
              id="model-language"
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className={SELECT_CLASS}
            >
              {LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {code === "all" ? "All languages" : code}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="model-context">
              Filter models by context window
            </label>
            <select
              id="model-context"
              value={context}
              onChange={(event) => setContext(event.target.value)}
              className={SELECT_CLASS}
            >
              {CONTEXTS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="model-sort">
              Sort models
            </label>
            <select
              id="model-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className={SELECT_CLASS}
            >
              {SORTS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <Link to="/compare" className="btn-secondary">
              Compare models
            </Link>
          </div>
        </div>
      </PageHeader>

      {list.status === "loading" ? (
        <ListSkeleton rows={6} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            query
              ? `No indexed models match “${query}”.`
              : "No indexed models match these filters."
          }
          hint="Model entries appear here only after the crawler has indexed public model documentation. No model facts are invented to fill this page."
        />
      ) : (
        <>
          <p className="mb-4 text-sm text-muted">{list.total} models indexed</p>
          <ul className="grid gap-4 sm:grid-cols-2">
            {list.items.map((model, index) => {
              const contextLabel = formatContext(model.context_window);
              return (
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

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {model.modalities.map((value) => (
                      <Badge key={value} tone="accent">
                        {value}
                      </Badge>
                    ))}
                    {contextLabel ? <Badge>{contextLabel} context</Badge> : null}
                  </div>

                  {model.description ? (
                    <div className="mt-2 text-sm leading-relaxed text-ink">
                      <MarkdownText text={model.description} />
                    </div>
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

                  <p className="mt-3 font-mono text-xs text-muted">
                    Documented languages:{" "}
                    {model.documented_languages.length > 0
                      ? model.documented_languages.join(", ")
                      : "not documented"}
                  </p>

                  <p className="mt-auto flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-4 text-xs text-faint">
                    <span>
                      Indexed: <Timestamp value={model.indexed_at} />
                    </span>
                    {model.last_changed_at ? (
                      <span>
                        Last changed: <Timestamp value={model.last_changed_at} />
                      </span>
                    ) : null}
                    <ExternalLink href={model.url} className="ml-auto hl-link text-xs">
                      Documentation
                    </ExternalLink>
                  </p>
                </motion.li>
              );
            })}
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
