import type { Citation } from "../types";
import { ExternalLink } from "./ExternalLink";
import { MarkdownText } from "./MarkdownText";
import { Timestamp } from "./Timestamp";

interface CitationCardProps {
  citation: Citation;
}

/**
 * One evidence citation: source title + openable original URL, relevant
 * heading, indexed version and timestamps. Anchored so inline
 * [E#] answer markers can link to it. The evidence chip uses the same
 * saffron treatment as the inline answer marker it answers.
 */
export function CitationCard({ citation }: CitationCardProps) {
  return (
    <li
      id={`citation-${citation.evidence_id}`}
      className="paper scroll-mt-24 rounded-xl border border-paper-line p-4 shadow-soft sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="hl hl-yellow inline font-mono text-xs font-semibold leading-4">
          {citation.evidence_id}
        </span>
        <ExternalLink
          href={citation.url}
          className="font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-ink"
        >
          {citation.source_title}
        </ExternalLink>
      </div>

      {citation.heading ? (
        <p className="mt-2 text-sm text-muted">
          <span className="font-medium text-ink">Section:</span> {citation.heading}
        </p>
      ) : null}

      {citation.snippet ? (
        <blockquote className="mt-2.5 border-l-2 border-line-strong pl-3 text-sm leading-relaxed text-muted">
          <MarkdownText text={citation.snippet} />
        </blockquote>
      ) : null}

      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[0.6875rem] text-faint">
        <div className="flex gap-1.5">
          <dt>Version:</dt>
          <dd>
            {citation.version_number !== null ? `#${citation.version_number}` : "stored version"}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Published:</dt>
          <dd>
            <Timestamp value={citation.publication_date} />
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Indexed:</dt>
          <dd>
            <Timestamp value={citation.indexed_at} />
          </dd>
        </div>
      </dl>
    </li>
  );
}
