import { Markdown } from "./Markdown";
import type { Citation } from "../types";

/** Inline citation markers, e.g. "[E1]". */
const MARKER_PATTERN = /\[(E[0-9]+)\]/g;

interface AnswerTextProps {
  answer: string;
  citations: Citation[];
}

/**
 * Renders the answer as Markdown (GFM: headings, lists, tables, fenced code)
 * and turns the model's inline [E#] citation markers into links to the
 * matching citation card. Markers without a matching citation are rendered
 * verbatim rather than hidden or invented.
 */
export function AnswerText({ answer, citations }: AnswerTextProps) {
  const evidenceIds = new Set(citations.map((citation) => citation.evidence_id));
  // A matched marker becomes real Markdown link syntax before parsing, so it
  // survives inside tables, lists and code-free prose alike. An unmatched
  // marker keeps its literal "[E#]" text.
  const markdown = answer.replace(MARKER_PATTERN, (match, id: string) =>
    evidenceIds.has(id) ? `[${id}](#citation-${id})` : match,
  );

  return <Markdown article>{markdown}</Markdown>;
}
