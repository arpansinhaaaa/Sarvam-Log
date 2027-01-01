import { formatRelative, formatUtc } from "../utils/format";

interface TimestampProps {
  value: string | null | undefined;
  /** Rendered when the backend has no timestamp for this field. */
  fallback?: string;
  /** Also show a relative label, e.g. "2 d ago". */
  relative?: boolean;
  className?: string;
}

/** UTC, human-readable timestamp: "2026-12-22 11:04 UTC". */
export function Timestamp({ value, fallback = "not available", relative = false, className }: TimestampProps) {
  const formatted = formatUtc(value);
  const rel = relative ? formatRelative(value) : "";
  return (
    <time dateTime={value ?? undefined} className={className}>
      {formatted ? (rel ? `${formatted} (${rel})` : formatted) : fallback}
    </time>
  );
}
