import type { ReactNode } from "react";

export interface ActiveFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

interface ListingToolbarProps {
  children: ReactNode;
  /** Active filters shown as removable chips with a Clear all action. */
  activeFilters?: ActiveFilterChip[];
  onClearAll?: () => void;
  /** Result count or summary line, e.g. "12 entries". */
  resultCount?: ReactNode;
}

/**
 * Sticky filter bar shared by the listing pages: controls stay reachable while
 * scrolling, active filters are visible as chips, and the result count sits in
 * the same bar so the current view is always clear.
 */
export function ListingToolbar({
  children,
  activeFilters = [],
  onClearAll,
  resultCount,
}: ListingToolbarProps) {
  return (
    <div className="sticky top-20 z-30 mb-6 rounded-xl border border-line bg-canvas/95 p-3 shadow-soft backdrop-blur-sm sm:p-4">
      <div className="space-y-3">
        {children}
        {activeFilters.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
            {activeFilters.map((filter) => (
              <button
                key={filter.key}
                type="button"
                onClick={filter.onRemove}
                className="pill inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface-2 px-4 py-2.5 text-xs font-medium text-ink transition-colors duration-150 ease-smooth hover:border-line-strong"
              >
                {filter.label}
                <span aria-hidden="true" className="text-faint">
                  ×
                </span>
                <span className="sr-only">Remove filter</span>
              </button>
            ))}
            {onClearAll ? (
              <button
                type="button"
                onClick={onClearAll}
                className="pill inline-flex min-h-11 items-center rounded-full px-4 py-2.5 text-xs font-medium text-accent-text underline decoration-line-strong underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent"
              >
                Clear all
              </button>
            ) : null}
          </div>
        ) : null}
        {resultCount ? <p className="text-sm text-muted">{resultCount}</p> : null}
      </div>
    </div>
  );
}
