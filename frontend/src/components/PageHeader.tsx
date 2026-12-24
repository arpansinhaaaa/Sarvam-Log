import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  /** Small lowercase label above the title, e.g. the page's section. Optional. */
  eyebrow?: string;
  description?: ReactNode;
  /** Optional controls row (search box, filters). */
  children?: ReactNode;
}

/**
 * Page title block in the reference site's rhythm: a small muted label, a
 * bold lowercase heading, then the description. Rendered lowercase by CSS,
 * so the underlying text stays normal case for tests and screen readers.
 */
export function PageHeader({ title, eyebrow, description, children }: PageHeaderProps) {
  return (
    <header className="mb-10">
      {eyebrow ? <p className="text-sm font-medium lowercase text-muted">{eyebrow}</p> : null}
      <h1
        className={`font-display text-2xl font-semibold lowercase tracking-tight text-ink sm:text-[2rem] ${
          eyebrow ? "mt-1.5" : ""
        }`}
      >
        {title}
      </h1>
      {description ? (
        <p className="mt-2.5 max-w-xl text-[0.9375rem] leading-relaxed text-muted">{description}</p>
      ) : null}
      {children ? <div className="mt-5">{children}</div> : null}
    </header>
  );
}
