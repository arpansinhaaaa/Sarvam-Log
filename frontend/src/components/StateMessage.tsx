import { useEffect, useState, type ReactNode } from "react";

import { ApiError } from "../services/api";

/*
 * Real loading / error / empty states (Rules.md §13): plain, honest text, no
 * fake content. Structure-honest placeholders only — these never invent data.
 */

interface StateMessageProps {
  children: ReactNode;
  className?: string;
}

function Shell({ children, className }: StateMessageProps) {
  return (
    <div
      className={`rounded-xl border border-line bg-surface px-5 py-10 text-center shadow-soft ${className ?? ""}`}
    >
      {children}
    </div>
  );
}

export function ErrorMessage({
  error,
  onRetry,
}: {
  error: ApiError | Error;
  onRetry?: () => void;
}) {
  const isApiError = error instanceof ApiError;
  const detail =
    isApiError && error.status === 429 && error.retryAfterSeconds
      ? ` ${error.message} Retry in about ${error.retryAfterSeconds} seconds.`
      : error.message;
  return (
    <Shell>
      <p role="alert" className="flex items-center justify-center gap-2 text-sm font-medium text-bad">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-bad" aria-hidden="true" />
        {detail || "Something went wrong while loading this page."}
      </p>
      {isApiError && error.requestId ? (
        <p className="mt-1.5 font-mono text-xs text-muted">Request ID: {error.requestId}</p>
      ) : null}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="btn-secondary mt-5"
        >
          Try again
        </button>
      ) : null}
    </Shell>
  );
}

export function EmptyMessage({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Shell>
      <p className="font-display text-base font-[460] text-ink">{title}</p>
      {hint ? <p className="mt-1.5 text-sm text-muted">{hint}</p> : null}
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </Shell>
  );
}

/**
 * Structure-honest placeholder for list pages (Rules.md §13): skeleton rows
 * shaped like the real list — a title bar plus a metadata bar per row, or a
 * column bar layout for tables — never a blob hiding the page structure.
 */
export function ListSkeleton({
  rows = 6,
  columns,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  if (columns) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading results"
        data-testid="list-skeleton"
        className={`rounded-xl border border-line bg-surface shadow-soft ${className ?? ""}`}
      >
        <div className="flex gap-4 border-b border-line bg-surface-2 px-4 py-3">
          {Array.from({ length: columns }, (_, index) => (
            <div key={index} className="skeleton-line h-3 w-24" />
          ))}
        </div>
        <ul className="divide-y divide-line">
          {Array.from({ length: rows }, (_, row) => (
            <li key={row} className="flex gap-4 px-4 py-3.5">
              {Array.from({ length: columns }, (_, column) => (
                <div key={column} className="skeleton-line h-3 w-20" />
              ))}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading results"
      data-testid="list-skeleton"
      className={`space-y-4 ${className ?? ""}`}
    >
      <ul className="space-y-4">
        {Array.from({ length: rows }, (_, row) => (
          <li key={row} className="space-y-2.5 rounded-xl border border-line bg-surface p-5 shadow-soft">
            <div className="skeleton-line h-4 w-1/2" />
            <div className="skeleton-line h-3 w-3/4" />
            <div className="skeleton-line h-2.5 w-1/3" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Answer-shaped skeleton for Ask: matches the paper card so the layout does
 * not jump when the real answer arrives. Screen readers get one announcement. */
export function AnswerSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Searching the indexed knowledge base"
      data-testid="answer-skeleton"
      className="paper rounded-[28px] border border-paper-line p-5 shadow-lift sm:p-6"
    >
      <span className="sr-only">Searching the indexed knowledge base…</span>
      <div className="flex items-center gap-2">
        <div className="skeleton-line h-5 w-28 rounded-full" />
        <div className="skeleton-line h-3 w-48" />
      </div>
      <div className="mt-4 space-y-2.5">
        <div className="skeleton-line h-3 w-11/12" />
        <div className="skeleton-line h-3 w-full" />
        <div className="skeleton-line h-3 w-10/12" />
        <div className="skeleton-line h-3 w-9/12" />
      </div>
      <div className="mt-5 space-y-2">
        <div className="skeleton-line h-3 w-1/3" />
        <div className="skeleton-line h-3 w-2/3" />
      </div>
    </div>
  );
}

/** The stages a chat answer really goes through, in order. */
const DEFAULT_LOADING_STEPS = [
  "checking the knowledge base…",
  "reading the indexed sources…",
  "putting the answer together…",
  "checking the citations…",
];

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  } catch {
    return false; // no matchMedia (very old browsers): just cycle.
  }
}

interface LoadingStepsProps {
  /** Stage messages, shown in order and looped. */
  steps?: string[];
  /** Rotation speed in milliseconds. */
  intervalMs?: number;
  /** The one line screen readers hear; rotations are aria-hidden. */
  announce?: string;
}

/**
 * The ask-loading state: honest stage copy rotates every couple of seconds so
 * the wait reads as progress instead of a frozen screen (Rules.md §13: useful
 * loading states). Accessibility stays deliberate — assistive technology gets
 * a single polite announcement, not a new one per rotation, and users who
 * prefer reduced motion see the first stage without the animation.
 */
export function LoadingSteps({
  steps = DEFAULT_LOADING_STEPS,
  intervalMs = 1500,
  announce = "Searching the indexed knowledge base…",
}: LoadingStepsProps) {
  const [index, setIndex] = useState(0);
  const [reducedMotion] = useState(prefersReducedMotion);

  useEffect(() => {
    if (reducedMotion || steps.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((current) => (current + 1) % steps.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [reducedMotion, steps.length, intervalMs]);

  const visible = reducedMotion || steps.length <= 1 ? steps[0] : steps[index];

  return (
    <Shell>
      <p role="status" aria-busy="true" className="text-sm text-muted">
        <span className="mb-2.5 flex justify-center gap-1" aria-hidden="true">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-faint" />
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-faint [animation-delay:150ms]" />
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-faint [animation-delay:300ms]" />
        </span>
        <span className="sr-only">{announce}</span>
        <span aria-hidden="true">{visible}</span>
      </p>
    </Shell>
  );
}
