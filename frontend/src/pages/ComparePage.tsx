import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { Badge } from "../components/Badge";
import { ExternalLink } from "../components/ExternalLink";
import { PageHeader } from "../components/PageHeader";
import { SITE_URL, useSeo } from "../components/Seo";
import { EmptyMessage, ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { ApiError, compareModels, getModels } from "../services/api";
import type { ModelCompareEntry, ModelCompareResponse, ModelItem } from "../types";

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

function isDeprecatedEntry(entry: ModelCompareEntry): boolean {
  return entry.is_deprecated === true || entry.status === "deprecated";
}

function statusTone(status: ModelCompareEntry["status"]): "ok" | "warn" | "neutral" {
  if (status === "active") return "ok";
  if (status === "deprecated") return "warn";
  return "neutral";
}

/** Capped list of lines with a Show more toggle so a long cell never becomes a wall of text. */
function CompareLines({ lines }: { lines: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? lines : lines.slice(0, 3);
  return (
    <div>
      <ul className="space-y-1">
        {visible.map((line) => (
          <li key={line} className="break-words font-mono text-xs">
            {line}
          </li>
        ))}
      </ul>
      {lines.length > 3 ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-1 text-xs font-medium text-accent-text underline decoration-line-strong underline-offset-2"
        >
          {expanded ? "Show less" : `Show ${lines.length - 3} more`}
        </button>
      ) : null}
    </div>
  );
}

function rowDiffers(values: string[]): boolean {
  return new Set(values).size > 1;
}

/** GET /api/models/compare — side-by-side comparison of 2 to 3 models. */
export function ComparePage() {
  useSeo({
    title: "Compare Sarvam AI Models — Modality, Context, Pricing | Sarvam Log",
    description:
      "Compare 2 to 3 Sarvam AI models side by side: modality, context window, documented languages, pricing, rate limits and status, grounded in indexed public documentation.",
    path: "/compare",
  });

  const [searchParams, setSearchParams] = useSearchParams();
  const [models, setModels] = useState<ModelItem[]>([]);
  const [modelsError, setModelsError] = useState<ApiError | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [comparison, setComparison] = useState<ModelCompareResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getModels({ page: 1, perPage: 100 })
      .then((result) => {
        if (!cancelled) setModels(result.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setModelsError(
            err instanceof ApiError
              ? err
              : new ApiError(0, "unknown_error", "The model list could not be loaded."),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (initialized || models.length === 0) return;
    const fromUrl = Array.from(
      new Set(
        (searchParams.get("models") ?? "")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    );
    const valid = fromUrl.filter((id) => models.some((model) => model.model_id === id));
    const initial =
      valid.length >= 2 ? valid.slice(0, 3) : models.slice(0, 2).map((model) => model.model_id);
    setSelected(initial);
    setInitialized(true);
  }, [models, initialized, searchParams]);

  useEffect(() => {
    if (!initialized || selected.length < 2) return;
    setSearchParams({ models: selected.join(",") }, { replace: true });
    let cancelled = false;
    setLoading(true);
    setError(null);
    compareModels(selected)
      .then((result) => {
        if (!cancelled) {
          setComparison(result);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setComparison(null);
          setError(
            err instanceof ApiError
              ? err
              : new ApiError(0, "unknown_error", "The comparison could not be loaded."),
          );
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selected, initialized, setSearchParams]);

  function setSlot(index: number, value: string) {
    setSelected((prev) => {
      // The same model is never selected twice: a duplicate pick is ignored
      // (the option is disabled in the other selects).
      if (value && prev.some((id, slot) => slot !== index && id === value)) return prev;
      const next = [...prev];
      if (value) {
        next[index] = value;
      } else if (index === 2) {
        next.splice(2, 1);
      }
      return next.filter(Boolean).slice(0, 3);
    });
    setLinkCopied(false);
  }

  function copyLink() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard
      .writeText(`${SITE_URL}/compare?models=${selected.join(",")}`)
      .then(() => {
        setLinkCopied(true);
        window.setTimeout(() => setLinkCopied(false), 2000);
      });
  }

  const entries = comparison?.items ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Compare"
        title="Model Comparison"
        description="Compare 2 to 3 models side by side. Every value comes from indexed public documentation; missing values are shown as not documented."
      >
        {modelsError ? (
          <ErrorMessage error={modelsError} />
        ) : models.length === 0 ? (
          <p role="status" className="text-sm text-muted">
            Loading models…
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {[0, 1, 2].map((index) => (
                <label key={index} className="flex items-center gap-2 text-sm text-muted">
                  <span className="sr-only">Model {index + 1}</span>
                  <select
                    aria-label={`Model ${index + 1}`}
                    value={selected[index] ?? ""}
                    onChange={(event) => setSlot(index, event.target.value)}
                    className={SELECT_CLASS}
                  >
                    {index === 2 ? <option value="">None</option> : null}
                    {models.map((model) => (
                      <option
                        key={model.model_id}
                        value={model.model_id}
                        disabled={selected.some(
                          (id, slot) => slot !== index && id === model.model_id,
                        )}
                      >
                        {model.name} ({model.model_id})
                        {isDeprecatedModel(model) ? " (DEPRECATED)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button type="button" onClick={copyLink} className="btn-secondary">
                {linkCopied ? "Link copied" : "Copy link"}
              </button>
              <span role="status" aria-live="polite" className="sr-only">
                {linkCopied ? "Link copied to clipboard." : ""}
              </span>
            </div>
          </div>
        )}
      </PageHeader>

      {loading ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : entries.length === 0 ? (
        <EmptyMessage
          title="Select 2 or 3 models to compare."
          hint="Comparison rows are built from indexed model documentation, pricing and rate-limit pages."
        />
      ) : (
        <>
          <p className="mb-2 text-xs text-muted lg:hidden">
            Scroll sideways to compare all models →
          </p>
          <div
            role="region"
            aria-label="Model comparison table"
            tabIndex={0}
            className="max-h-[75vh] overflow-auto rounded-xl border border-line bg-surface shadow-soft"
          >
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="sticky top-0 z-20 bg-surface-2">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 top-0 z-30 w-44 min-w-[11rem] bg-surface-2 px-4 py-3 font-mono text-xs uppercase tracking-wide text-muted"
                  >
                    Attribute
                  </th>
                  {entries.map((entry) => (
                    <th
                      key={entry.model_id}
                      scope="col"
                      className="sticky top-0 z-20 bg-surface-2 px-4 py-3 align-top"
                    >
                      <span className="block font-display text-base font-[460] text-ink">
                        {entry.name}
                      </span>
                      <span className="block font-mono text-xs text-faint">{entry.model_id}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                <tr className={rowDiffers(entries.map((entry) => String(isDeprecatedEntry(entry)))) ? "bg-accent/5" : undefined}>
                  <th scope="row" className="sticky left-0 z-10 w-44 min-w-[11rem] bg-surface px-4 py-3 font-medium text-muted">
                    Status
                  </th>
                  {entries.map((entry) => (
                    <td key={entry.model_id} className="px-4 py-3">
                      <Badge tone={isDeprecatedEntry(entry) ? "warn" : statusTone(entry.status)}>
                        {isDeprecatedEntry(entry) ? "DEPRECATED" : entry.status}
                      </Badge>
                      {entry.status_note ? (
                        <p className="mt-1 text-xs text-muted">{entry.status_note}</p>
                      ) : null}
                      {entry.status_url ? (
                        <p className="mt-1 text-xs">
                          <ExternalLink href={entry.status_url} className="hl-link text-xs">
                            {entry.status_source_title
                              ? `Deprecation source: ${entry.status_source_title}`
                              : "Deprecation source"}
                          </ExternalLink>
                        </p>
                      ) : null}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-3 font-medium text-muted">
                    Modality
                  </th>
                  {entries.map((entry) => (
                    <td key={entry.model_id} className="px-4 py-3">
                      {entry.modalities.length > 0 ? (
                        <span className="flex flex-wrap gap-1.5">
                          {entry.modalities.map((value) => (
                            <Badge key={value} tone="accent">
                              {value}
                            </Badge>
                          ))}
                        </span>
                      ) : (
                        <span className="text-muted">not documented</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr className={rowDiffers(entries.map((entry) => String(entry.context_window ?? ""))) ? "bg-accent/5" : undefined}>
                  <th scope="row" className="sticky left-0 z-10 w-44 min-w-[11rem] bg-surface px-4 py-3 font-medium text-muted">
                    Context window
                  </th>
                  {entries.map((entry) => (
                    <td key={entry.model_id} className="px-4 py-3 text-ink">
                      {formatContext(entry.context_window) ?? (
                        <span className="text-muted">not documented</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-3 font-medium text-muted">
                    Documented languages
                  </th>
                  {entries.map((entry) => (
                    <td key={entry.model_id} className="px-4 py-3 text-ink">
                      {entry.documented_languages.length > 0 ? (
                        entry.documented_languages.join(", ")
                      ) : (
                        <span className="text-muted">not documented</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr className={rowDiffers(entries.map((entry) => entry.pricing.join("|"))) ? "bg-accent/5" : undefined}>
                  <th scope="row" className="sticky left-0 z-10 w-44 min-w-[11rem] bg-surface px-4 py-3 font-medium text-muted">
                    Pricing
                  </th>
                  {entries.map((entry) => (
                    <td key={entry.model_id} className="px-4 py-3 align-top text-ink">
                      {entry.pricing.length > 0 ? (
                        <CompareLines lines={entry.pricing} />
                      ) : (
                        <span className="text-muted">not documented</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr className={rowDiffers(entries.map((entry) => entry.rate_limits.join("|"))) ? "bg-accent/5" : undefined}>
                  <th scope="row" className="sticky left-0 z-10 w-44 min-w-[11rem] bg-surface px-4 py-3 font-medium text-muted">
                    Rate limits
                  </th>
                  {entries.map((entry) => (
                    <td key={entry.model_id} className="px-4 py-3 align-top text-ink">
                      {entry.rate_limits.length > 0 ? (
                        <CompareLines lines={entry.rate_limits} />
                      ) : (
                        <span className="text-muted">not documented</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-3 font-medium text-muted">
                    Source
                  </th>
                  {entries.map((entry) => (
                    <td key={entry.model_id} className="px-4 py-3 text-xs text-muted">
                      {entry.url ? (
                        <>
                          <ExternalLink href={entry.url} className="hl-link text-xs">
                            Documentation
                          </ExternalLink>
                          <p className="mt-1">
                            Last verified: <Timestamp value={entry.indexed_at} />
                          </p>
                          <p className="mt-1">
                            Last changed: <Timestamp value={entry.last_changed_at} />
                          </p>
                        </>
                      ) : (
                        <span className="text-muted">not documented</span>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
