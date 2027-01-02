import type { ReactElement, ReactNode } from "react";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

import { CopyButton } from "./CopyButton";
import { ExternalLink } from "./ExternalLink";

interface MarkdownProps {
  /** The Markdown source (GFM: tables, strikethrough, task lists, autolinks). */
  children: string;
  /** Article typography: paragraph rhythm and list spacing for AI answers. */
  article?: boolean;
  className?: string;
}

/** Recovers the raw text of rendered Markdown nodes (for Copy buttons). */
function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (typeof node === "object" && "props" in node) {
    return nodeText((node as ReactElement<{ children?: ReactNode }>).props.children);
  }
  return "";
}

const LINK_CLASS =
  "font-medium text-accent-text underline decoration-accent/40 underline-offset-2 transition-colors duration-150 ease-smooth hover:decoration-accent";

/**
 * Links keep their tab semantics by destination: external http(s) opens in a
 * new tab, in-page anchors (citations) stay in this tab, and sanitized-away
 * schemes (react-markdown strips javascript: and friends) render as plain
 * text rather than a dead link.
 */
function MarkdownLink({ href, children }: { href?: string; children?: ReactNode }) {
  if (!href) return <>{children}</>;
  if (/^https?:\/\//i.test(href)) {
    return (
      <ExternalLink href={href} className={LINK_CLASS}>
        {children}
      </ExternalLink>
    );
  }
  return (
    <a href={href} className={LINK_CLASS}>
      {children}
    </a>
  );
}

/** One fenced code block: language label, copy control, scrollable body. */
function CodeBlock({ children }: { children?: ReactNode }) {
  const first = Array.isArray(children) ? children[0] : children;
  const codeElement = first as ReactElement<{ className?: string }> | undefined;
  const language = /language-([\w+-]+)/.exec(codeElement?.props?.className ?? "")?.[1];
  const code = nodeText(children);

  return (
    <div className="my-5 overflow-hidden rounded-lg border border-line bg-surface-2">
      <div className="flex items-center justify-between border-b border-line px-3.5 py-1.5">
        <span className="font-mono text-[0.6875rem] lowercase text-faint">{language ?? "code"}</span>
        <CopyButton text={code} label={language ? `Copy ${language} code` : "Copy code"} />
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const COMPONENTS: Components = {
  a: MarkdownLink,
  pre: CodeBlock,
  code: ({ children }) => (
    <code className="rounded border border-line bg-surface-2 px-1 py-0.5 font-mono text-[0.8125rem] text-ink">
      {children}
    </code>
  ),
  // Headings are capped (Rules.md §13: no oversized display type inside answers).
  h1: ({ children }) => (
    <h1 className="font-display text-xl font-[460] tracking-tight text-ink">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="font-display text-lg font-[460] tracking-tight text-ink">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="font-display text-base font-[460] tracking-tight text-ink">{children}</h3>
  ),
  h4: ({ children }) => (
    <h4 className="font-display text-sm font-[460] tracking-tight text-ink">{children}</h4>
  ),
  h5: ({ children }) => (
    <h5 className="text-sm font-semibold text-ink">{children}</h5>
  ),
  h6: ({ children }) => (
    <h6 className="text-sm font-semibold text-ink">{children}</h6>
  ),
  // Tables scroll horizontally instead of breaking the layout on small screens.
  table: ({ children }) => (
    <div className="my-5 overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-surface-2">{children}</thead>,
  th: ({ children }) => (
    <th className="border-b border-line px-3 py-2 text-left align-bottom font-semibold text-ink">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-line px-3 py-2 align-top text-ink">{children}</td>
  ),
  hr: () => <hr className="my-5 border-line" />,
};

/**
 * The single Markdown renderer for the whole app (AI answers and text
 * extracted from indexed sources). A proper parser — remark with GFM for
 * tables, autolinks and strikethrough, plus hard line breaks — never a
 * regex patch. Every element is styled from the design tokens, so light and
 * dark themes both render correctly; URLs pass react-markdown's sanitizer,
 * and only http/https links open a new tab.
 */
export function Markdown({ children, article = false, className }: MarkdownProps) {
  return (
    <div
      className={
        article
          ? // Token overrides keep prose colours theme-correct in dark mode;
            // break-words stops long URLs or tokens from overflowing on mobile.
            "prose prose-sm max-w-none break-words prose-headings:text-ink prose-p:text-ink prose-li:text-ink prose-strong:text-ink prose-blockquote:text-muted prose-blockquote:border-line " +
            (className ?? "")
          : className ?? ""
      }
    >
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
