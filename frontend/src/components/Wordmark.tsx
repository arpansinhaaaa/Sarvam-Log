interface WordmarkProps {
  className?: string;
}

/**
 * The typographic wordmark: bold, lowercase, no decorative mark —
 * the reference site's brand treatment (plain type as the identity).
 */
export function Wordmark({ className }: WordmarkProps) {
  return (
    <span className={`font-semibold lowercase tracking-tight text-ink ${className ?? ""}`}>
      sarvam log
    </span>
  );
}
