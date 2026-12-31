import { useCallback, useState } from "react";
import { motion } from "motion/react";

import { Badge } from "../components/Badge";
import { ExternalLink } from "../components/ExternalLink";
import { MarkdownText } from "../components/MarkdownText";
import { useSeo } from "../components/Seo";
import { PageHeader } from "../components/PageHeader";
import { Pagination } from "../components/Pagination";
import { EmptyMessage, ErrorMessage, ListSkeleton } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { usePagedList } from "../hooks/usePagedList";
import { ApiError, getChange, getChanges } from "../services/api";
import { summaryKindLabel } from "../utils/format";
import type { ChangeDetail, ChangeItem } from "../types";

const PER_PAGE = 20;

interface ChangeRowState {
  open: boolean;
  loading: boolean;
  detail: ChangeDetail | null;
  error: ApiError | null;
}

/** GET /api/changes — detected documentation changes between stored versions. */
export function ChangesPage() {
  useSeo({
    title: "Sarvam AI Changelog — Change Tracker | Sarvam Log",
    description:
      "Track detected changes between stored versions of Sarvam AI documentation — what was added, removed or updated across docs, API references and pricing pages.",
    path: "/changes",
  });

  const fetchPage = useCallback(
    ({ page }: { page: number }) => getChanges({ page, perPage: PER_PAGE }),
    [],
  );
  const list = usePagedList<ChangeItem>(fetchPage, [], "changes");
  const [rows, setRows] = useState<Record<string, ChangeRowState>>({});

  async function toggleDetail(item: ChangeItem) {
    const current = rows[item.id];
    if (current?.open) {
      setRows((prev) => ({ ...prev, [item.id]: { ...prev[item.id], open: false } }));
      return;
    }
    if (current?.detail) {
      setRows((prev) => ({ ...prev, [item.id]: { ...current, open: true } }));
      return;
    }
    setRows((prev) => ({
      ...prev,
      [item.id]: { open: true, loading: true, detail: null, error: null },
    }));
    try {
      const detail = await getChange(item.id);
      setRows((prev) => ({
        ...prev,
        [item.id]: { open: true, loading: false, detail, error: null },
      }));
    } catch (error) {
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError(0, "unknown_error", "The change detail could not be loaded.");
      setRows((prev) => ({
        ...prev,
        [item.id]: { open: true, loading: false, detail: null, error: apiError },
      }));
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Diff log"
        title="Change Tracker"
        description="Changes detected between stored document versions. Old versions are never overwritten, so every change keeps its full trail."
      />

      {list.status === "loading" ? (
        <ListSkeleton rows={6} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title="No document changes have been detected yet."
          hint="When a crawled page changes meaningfully, a new version is recorded here with a summary of what moved between versions."
        />
      ) : (
        <>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface shadow-soft">
            {list.items.map((item, index) => {
              const row = rows[item.id];
              return (
                <motion.li
                  key={item.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.15,
                    ease: [0.16, 1, 0.3, 1],
                    delay: Math.min(index * 0.02, 0.16),
                  }}
                  className="px-5 py-4"
                >
                  <div className="flex flex-wrap items-baseline gap-2">
                    <ExternalLink
                      href={item.url}
                      className="font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                    >
                      {item.document_title}
                    </ExternalLink>
                    <Badge>{item.category}</Badge>
                    <Badge tone="accent">
                      v{item.old_version_number ?? "?"} → v{item.new_version_number}
                    </Badge>
                  </div>

                  {item.change_summary ? (
                    <div className="mt-2 text-sm leading-relaxed text-ink">
                      <span className="text-[0.8125rem] font-semibold lowercase text-ink">
                        {summaryKindLabel(item.summary_kind)}:
                      </span>{" "}
                      <MarkdownText text={item.change_summary} />
                    </div>
                  ) : null}

                  {item.added_headings.length > 0 || item.removed_headings.length > 0 ? (
                    <dl className="mt-2 space-y-1 text-sm">
                      {item.added_headings.length > 0 ? (
                        <div className="flex gap-2">
                          <dt className="font-mono text-xs font-semibold text-ok">+ added</dt>
                          <dd className="text-ok">{item.added_headings.join(", ")}</dd>
                        </div>
                      ) : null}
                      {item.removed_headings.length > 0 ? (
                        <div className="flex gap-2">
                          <dt className="font-mono text-xs font-semibold text-bad">− removed</dt>
                          <dd className="text-bad">{item.removed_headings.join(", ")}</dd>
                        </div>
                      ) : null}
                    </dl>
                  ) : null}

                  <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
                    <span>
                      Detected: <Timestamp value={item.detected_at} />
                    </span>
                    <span>
                      {item.added_lines.length} added / {item.removed_lines.length} removed lines
                    </span>
                    <button
                      type="button"
                      aria-expanded={Boolean(row?.open)}
                      onClick={() => toggleDetail(item)}
                      className="rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink transition-all duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2"
                    >
                      {row?.open ? "Hide excerpt" : "View excerpt"}
                    </button>
                  </p>

                  {row?.open ? (
                    <div className="mt-3 space-y-3 border-l-2 border-line-strong pl-4">
                      {row.loading ? (
                        <p role="status" className="text-sm text-muted">
                          Loading excerpt…
                        </p>
                      ) : row.error ? (
                        <p role="alert" className="text-sm text-bad">
                          {row.error.message}
                        </p>
                      ) : row.detail ? (
                        <>
                          {row.detail.old_content_excerpt ? (
                            <div>
                              <h4 className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
                                Previous version (excerpt)
                              </h4>
                              <pre className="mt-1.5 max-h-64 overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-muted">
                                {row.detail.old_content_excerpt}
                              </pre>
                            </div>
                          ) : null}
                          {row.detail.new_content_excerpt ? (
                            <div>
                              <h4 className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
                                New version (excerpt)
                              </h4>
                              <pre className="mt-1.5 max-h-64 overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-ink">
                                {row.detail.new_content_excerpt}
                              </pre>
                            </div>
                          ) : null}
                          {row.detail.added_lines.length > 0 ? (
                            <div>
                              <h4 className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-ok">
                                Added lines
                              </h4>
                              <pre className="mt-1.5 max-h-64 overflow-x-auto whitespace-pre-wrap rounded-lg border border-ok/30 bg-ok-soft p-3 font-mono text-xs leading-relaxed text-ok">
                                {row.detail.added_lines.map((line) => `+ ${line}`).join("\n")}
                              </pre>
                            </div>
                          ) : null}
                          {row.detail.removed_lines.length > 0 ? (
                            <div>
                              <h4 className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-bad">
                                Removed lines
                              </h4>
                              <pre className="mt-1.5 max-h-64 overflow-x-auto whitespace-pre-wrap rounded-lg border border-bad/30 bg-bad-soft p-3 font-mono text-xs leading-relaxed text-bad">
                                {row.detail.removed_lines.map((line) => `- ${line}`).join("\n")}
                              </pre>
                            </div>
                          ) : null}
                          {!row.detail.old_content_excerpt && !row.detail.new_content_excerpt ? (
                            <p className="text-sm text-muted">
                              No content excerpts are stored for this change.
                            </p>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  ) : null}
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
