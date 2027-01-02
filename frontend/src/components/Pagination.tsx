interface PaginationProps {
  page: number;
  perPage: number;
  total: number;
  /** Optional unit for grouped lists, e.g. "groups". */
  itemLabel?: string;
  onPageChange: (page: number) => void;
}

/** Previous / next pagination with an honest total count. */
export function Pagination({ page, perPage, total, itemLabel, onPageChange }: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / perPage));
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);

  const buttonClass =
    "min-h-11 rounded-full border border-line bg-surface px-4 py-2.5 font-medium text-ink transition-all duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:bg-surface";

  return (
    <nav
      aria-label="Pagination"
      className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-sm text-muted"
    >
      <p className="tabular-nums">{`Showing ${from}–${to} of ${total}${itemLabel ? ` ${itemLabel}` : ""}`}</p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className={buttonClass}
        >
          Previous
        </button>
        <span className="tabular-nums">{`Page ${page} of ${pageCount}`}</span>
        <button
          type="button"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
          className={buttonClass}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
