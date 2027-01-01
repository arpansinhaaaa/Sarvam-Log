export interface TocItem {
  id: string;
  label: string;
}

/** In-page table of contents with anchor links for long fine-print pages. */
export function Toc({ items }: { items: TocItem[] }) {
  return (
    <nav aria-label="On this page" className="mb-8 rounded-xl border border-line bg-surface-2 p-4">
      <p className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
        On this page
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
        {items.map((item) => (
          <li key={item.id}>
            <a href={`#${item.id}`} className="hl-link">
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
