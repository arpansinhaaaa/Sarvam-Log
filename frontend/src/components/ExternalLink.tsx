import type { AnchorHTMLAttributes } from "react";

/** Link to an original source document; opens in a new tab safely. */
export function ExternalLink({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a target="_blank" rel="noopener noreferrer" {...props}>
      {children}
    </a>
  );
}
