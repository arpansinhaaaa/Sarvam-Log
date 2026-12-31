import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  /** Small mono label above the title, e.g. the page's section. Optional. */
  eyebrow?: string;
  description?: ReactNode;
  /** Optional controls row (search box, filters). */
  children?: ReactNode;
}

/**
 * Page title block in the kivi rhythm: a small mono label, a Fraunces
 * headline, then the description. Rendered lowercase by CSS, so the
 * underlying text stays normal case for tests and screen readers.
 */
export function PageHeader({ title, eyebrow, description, children }: PageHeaderProps) {
  return (
    <header className="mb-10">
      {eyebrow ? (
        <p className="flex items-center gap-2 font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
          {eyebrow}
        </p>
      ) : null}
      <h1
        className={`font-display text-4xl font-[460] lowercase tracking-tight text-ink sm:text-5xl ${
          eyebrow ? "mt-2" : ""
        }`}
      >
        {title}
      </h1>
      {description ? (
        <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-muted">{description}</p>
      ) : null}
      {children ? <div className="mt-5">{children}</div> : null}
    </header>
  );
}
