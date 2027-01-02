import { useCallback } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";

import { Badge } from "../components/Badge";
import { ExternalLink } from "../components/ExternalLink";
import { ListingToolbar, type ActiveFilterChip } from "../components/ListingToolbar";
import { MarkdownText } from "../components/MarkdownText";
import { useSeo } from "../components/Seo";
import { PageHeader } from "../components/PageHeader";
import { Pagination } from "../components/Pagination";
import { SearchInput } from "../components/SearchInput";
import { EmptyMessage, ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { usePagedList } from "../hooks/usePagedList";
import { useUrlFilters, useUrlSearch } from "../hooks/useUrlFilters";
import { getModels } from "../services/api";
import type { ModelItem } from "../types";

const PER_PAGE = 20;
const MODELS_DEFAULTS = { modality: "all", language: "all", context: "all", sort: "recent", q: "" };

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

const SELECT_CLASS = "select-field rounded py-2 pl-3.5 pr-11 text-sm text-ink";

function formatContext(value: number | null): string | null {
  if (!value) return null;
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M tokens`;
  }
  if (value >= 1000) return `${Math.round(value / 1000)}K tokens`;
  return `${value} tokens`;
}

function isDeprecatedModel(model: ModelItem): boolean {
  if (typeof model.is_deprecated === "boolean") return model.is_deprecated;
  return /deprecat/i.test(
    `${model.name} ${model.description ?? ""} ${model.capabilities.join(" ")}`,
  );
}

function ModelCard({
  model,
  index,
  muted = false,
}: {
  model: ModelItem;
  index: number;
  muted?: boolean;
}) {
  const contextLabel = formatContext(model.context_window);
  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.15,
        ease: [0.16, 1, 0.3, 1],
        delay: Math.min(index * 0.02, 0.16),
      }}
      className={`flex flex-col rounded-xl border border-line p-5 shadow-soft ${
        muted ? "bg-surface-2 opacity-80" : "bg-surface"
      }`}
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
        {muted ? <Badge tone="warn">DEPRECATED</Badge> : null}
      </div>

      {model.api_model_ids &&
      model.api_model_ids.length > 0 &&
      (model.api_model_ids.length > 1 || model.api_model_ids[0] !== model.model_id) ? (
        <p className="mt-1 font-mono text-xs text-muted">
          API model IDs: {model.api_model_ids.join(", ")}
        </p>
      ) : null}

      {model.modalities.length > 0 || contextLabel ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {model.modalities.map((value) => (
            <Badge key={value} tone="accent">
              {value}
            </Badge>
          ))}
          {contextLabel ? <Badge>{contextLabel} context</Badge> : null}
        </div>
      ) : null}

      {model.description ? (
        <div className="mt-2 text-sm leading-relaxed text-ink">
          <MarkdownText text={model.description} />
        </div>
      ) : null}

      {model.capabilities.length > 0 ? (
        <div className="mt-3">
          <h3 className="font-display text-[0.8125rem] font-[460] lowercase tracking-tight text-ink">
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
        <ExternalLink href={model.url} className="ml-auto hl-link text-xs">
          Documentation
        </ExternalLink>
      </p>
    </motion.li>
  );
}

/** GET /api/models — model catalogue grounded in indexed model documentation only. */
export function ModelsPage() {
  useSeo({
    title: "Sarvam AI Models — Model Explorer | Sarvam Log",
    description:
      "Browse the Sarvam AI model catalogue from indexed public documentation — model IDs, documented capabilities, supported languages and official documentation links.",
    path: "/models",
  });

  const [filters, setFilter, clearAll] = useUrlFilters(MODELS_DEFAULTS);
  const { search, setSearch, query, pending: searchPending } = useUrlSearch("q", filters.q, setFilter);
  const modality = filters.modality;
  const language = filters.language;
  const context = filters.context;
  const sort = filters.sort;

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

  const activeFilters: ActiveFilterChip[] = [];
  if (modality !== "all") {
    activeFilters.push({
      key: "modality",
      label: `Modality: ${MODALITIES.find((item) => item.value === modality)?.label ?? modality}`,
      onRemove: () => setFilter("modality", "all"),
    });
  }
  if (language !== "all") {
    activeFilters.push({
      key: "language",
      label: `Language: ${language}`,
      onRemove: () => setFilter("language", "all"),
    });
  }
  if (context !== "all") {
    activeFilters.push({
      key: "context",
      label: `Context: ${CONTEXTS.find((item) => item.value === context)?.label ?? context}`,
      onRemove: () => setFilter("context", "all"),
    });
  }
  if (sort !== "recent") {
    activeFilters.push({
      key: "sort",
      label: `Sort: ${SORTS.find((item) => item.value === sort)?.label ?? sort}`,
      onRemove: () => setFilter("sort", "recent"),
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
  }

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue"
        title="Model Explorer"
        description="Sarvam AI models documented in the indexed knowledge base. All information comes from indexed public documentation — nothing is hand-entered."
      />

      <ListingToolbar
        activeFilters={activeFilters}
        onClearAll={handleClearAll}
        resultCount={
          list.status === "ready"
            ? `${list.total} ${list.total === 1 ? "model" : "models"} indexed`
            : undefined
        }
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
              onChange={(event) => setFilter("modality", event.target.value)}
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
              onChange={(event) => setFilter("language", event.target.value)}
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
              onChange={(event) => setFilter("context", event.target.value)}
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
              onChange={(event) => setFilter("sort", event.target.value)}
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
      </ListingToolbar>

      {list.status === "loading" || searchPending ? (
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
          {(() => {
            const current = list.items.filter((model) => !isDeprecatedModel(model));
            const deprecated = list.items.filter(isDeprecatedModel);
            return (
              <>
                {current.length > 0 ? (
                  <ul className="grid gap-4 sm:grid-cols-2">
                    {current.map((model, index) => (
                      <ModelCard key={model.document_id} model={model} index={index} />
                    ))}
                  </ul>
                ) : null}
                {deprecated.length > 0 ? (
                  <section className="mt-8">
                    <h2 className="font-display text-lg font-[460] lowercase text-ink">Deprecated models</h2>
                    <p className="mt-1 text-xs text-muted">
                      Kept for reference; check the deprecation guide before using them.
                    </p>
                    <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                      {deprecated.map((model, index) => (
                        <ModelCard key={model.document_id} model={model} index={index} muted />
                      ))}
                    </ul>
                  </section>
                ) : null}
              </>
            );
          })()}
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
