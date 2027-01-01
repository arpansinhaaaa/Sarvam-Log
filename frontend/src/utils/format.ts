/**
 * Formatting helpers. All timestamps are rendered in UTC, human-readable,
 * e.g. "2026-12-22 11:04 UTC" (Rules.md §13).
 */

const pad = (n: number): string => String(n).padStart(2, "0");

/** Format an ISO timestamp as "YYYY-MM-DD HH:mm UTC". Returns "" for null/invalid values. */
export function formatUtc(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`
  );
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Format an ISO timestamp as a UTC calendar date, e.g. "22 December 2026". Returns "" for null/invalid values. */
export function formatUtcDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Truncate long text for previews, appending an ellipsis when cut. */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trimEnd()}…`;
}

/** Relative time for a timestamp, e.g. "2 days ago". Returns "" for null/invalid values. */
export function formatRelative(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const diffMs = now.getTime() - date.getTime();
  const future = diffMs < 0;
  const seconds = Math.round(Math.abs(diffMs) / 1000);
  let label: string;
  if (seconds < 60) label = "just now";
  else if (seconds < 3600) label = `${Math.round(seconds / 60)} min`;
  else if (seconds < 86400) label = `${Math.round(seconds / 3600)} h`;
  else label = `${Math.round(seconds / 86400)} d`;
  if (label === "just now") return label;
  return future ? `in ${label}` : `${label} ago`;
}

/** Dedupe list items by canonical URL + title (+ kind when present). */
export function dedupeByUrl<T extends { url: string; title: string; kind?: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = `${(item.url || item.title).trim().toLowerCase()}|${item.title.trim().toLowerCase()}|${item.kind ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Human label for a summary_kind value ("excerpt" | "generated" | "diff"). */
export function summaryKindLabel(kind: string | null | undefined): string {
  switch (kind) {
    case "excerpt":
      return "Excerpt from the source";
    case "generated":
      return "Generated summary";
    case "diff":
      return "Diff summary";
    default:
      return "Summary";
  }
}
