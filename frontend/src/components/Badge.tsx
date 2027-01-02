import type { ReactNode } from "react";

export type Tone = "neutral" | "accent" | "ok" | "warn" | "bad";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "border-line bg-surface-2 text-muted",
  accent: "border-transparent bg-accent text-accent-ink",
  ok: "border-ok/30 bg-ok-soft text-ok",
  warn: "border-warn/30 bg-warn-soft text-warn",
  bad: "border-bad/30 bg-bad-soft text-bad",
};

interface BadgeProps {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}

/** Small factual label (kind, category, status). Never decorative. */
export function Badge({ tone = "neutral", className, children }: BadgeProps) {
  return (
    <span
      className={`pill inline-flex min-h-11 items-center gap-1 rounded-full border px-3.5 py-2 font-mono text-[0.6875rem] font-semibold uppercase leading-none tracking-[0.06em] ${TONE_CLASSES[tone]} ${className ?? ""}`}
    >
      {children}
    </span>
  );
}
