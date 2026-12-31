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
import { getUpdates } from "../services/api";
import { summaryKindLabel } from "../utils/format";
import { UPDATE_CATEGORIES, type UpdateCategory, type UpdateItem } from "../types";

const PER_PAGE = 20;

const CATEGORY_LABELS: Record<UpdateCategory, string> = {
  all: "All",
  blog: "Blog",
  documentation: "Documentation",
  api_reference: "API reference",
  model_doc: "Model docs",
  pricing: "Pricing",
  legal: "Legal",
  github: "GitHub",
  github_release: "GitHub releases",
  changelog: "Changelog",
};

/** GET /api/updates — chronological feed of newly indexed and changed documents. */
export function UpdatesPage() {
  useSeo({
    title: "What's New — Sarvam AI Updates & Changelog | Sarvam Log",
    description:
      "Newly discovered and recently changed Sarvam AI content — documentation updates, API changes, model releases, blog posts and changelogs, detected by an automated documentation crawler.",
    path: "/updates",
  });

  const [category, setCategory] = useState<UpdateCategory>("all");

  const fetchPage = useCallback(
    ({ page }: { page: number }) => getUpdates({ page, perPage: PER_PAGE, category }),
    [category],
  );
  const list = usePagedList<UpdateItem>(fetchPage, [category], "updates");

  return (
    <div>
      <PageHeader
        eyebrow="Timeline"
        title="What's New"
        description="Newly discovered and recently changed Sarvam AI content, detected by the knowledge crawler. Summaries are labelled by how they were produced."
      >
        <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
          {UPDATE_CATEGORIES.map((value) => {
            const active = category === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(value)}
                className={`rounded-full px-3 py-1 text-xs font-medium lowercase transition-colors duration-150 ease-smooth ${
                  active
                    ? "bg-accent text-accent-ink"
                    : "text-muted hover:text-ink"
                }`}
              >
                {CATEGORY_LABELS[value]}
              </button>
            );
          })}
        </div>
      </PageHeader>

      {list.status === "loading" ? (
        <ListSkeleton rows={6} />
      ) : list.status === "error" && list.error ? (
        <ErrorMessage error={list.error} onRetry={list.reload} />
      ) : list.items.length === 0 ? (
        <EmptyMessage
          title={
            category === "all"
              ? "No updates have been detected yet."
              : `No ${CATEGORY_LABELS[category]} updates have been detected yet.`
          }
          hint="The crawler has not recorded new or changed content in this category. Nothing is shown here until a real update is indexed."
        />
      ) : (
        <>
          {/* Timeline: saffron dots mark newly indexed pages, indigo dots mark changes. */}
          <ul className="relative space-y-7 border-l border-line pl-6">
            {list.items.map((item, index) => (
              <motion.li
                key={item.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.15,
                  ease: [0.16, 1, 0.3, 1],
                  delay: Math.min(index * 0.02, 0.16),
                }}
                className="relative"
              >
                <span
                  aria-hidden="true"
                  className={`absolute -left-[31px] top-[0.15rem] h-3.5 w-3.5 rounded-full border-[3px] border-canvas ${
                    item.kind === "new" ? "bg-accent" : "bg-blue"
                  }`}
                />
                <div className="flex flex-wrap items-baseline gap-2">
                  <ExternalLink
                    href={item.url}
                    className="font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
                  >
                    {item.title}
                  </ExternalLink>
                  <Badge tone={item.kind === "new" ? "accent" : "neutral"}>
                    {item.kind === "new" ? "new" : "changed"}
                  </Badge>
                  <Badge>{item.category}</Badge>
                </div>

                {item.summary ? (
                  <div className="mt-2 text-sm leading-relaxed text-ink">
                    <span className="text-[0.8125rem] font-semibold lowercase text-ink">
                      {summaryKindLabel(item.summary_kind)}:
                    </span>{" "}
                    <MarkdownText text={item.summary} />
                  </div>
                ) : null}

                <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
                  <span>Source: {item.source_title}</span>
                  <span>
                    Detected: <Timestamp value={item.detected_at} />
                  </span>
                  {item.publication_date ? (
                    <span>
                      Published: <Timestamp value={item.publication_date} />
                    </span>
                  ) : null}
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
