import { formatUtc } from "../utils/format";

interface TimestampProps {
  value: string | null | undefined;
  /** Rendered when the backend has no timestamp for this field. */
  fallback?: string;
  className?: string;
}

/** UTC, human-readable timestamp: "2026-12-22 11:04 UTC". */
export function Timestamp({ value, fallback = "not available", className }: TimestampProps) {
  const formatted = formatUtc(value);
  return (
    <time dateTime={value ?? undefined} className={className}>
      {formatted || fallback}
    </time>
  );
}
