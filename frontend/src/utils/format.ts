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

/** Truncate long text for previews, appending an ellipsis when cut. */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trimEnd()}…`;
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
