interface WordmarkProps {
  className?: string;
  /** "nav" is the larger navbar wordmark; "footer" is the default; "lg" is the compact 404 size. */
  size?: "footer" | "nav" | "lg";
}

const SIZE_CLASS = {
  footer: "text-[1.5rem]",
  nav: "text-[1.6rem]",
  lg: "text-lg",
} as const;

/**
 * The typographic wordmark: Fraunces display, lowercase, no decorative mark.
 * Sarvam Log's own identity in the kivi type system (not kivi's logo).
 */
export function Wordmark({ className, size = "footer" }: WordmarkProps) {
  return (
    <span
      className={`font-display ${SIZE_CLASS[size]} font-[460] lowercase tracking-tight text-ink ${className ?? ""}`}
    >
      sarvam log
    </span>
  );
}
