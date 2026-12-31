import { LANGUAGE_CODES, SUPPORTED_LANGUAGES } from "../types";

interface LanguageSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}

function ChevronIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
      className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-faint"
    >
      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Selector for the six MVP languages, labels in native scripts. */
export function LanguageSelect({ id, value, onChange }: LanguageSelectProps) {
  const inputId = id ?? "response-language";
  return (
    <label htmlFor={inputId} className="flex items-center gap-2 text-sm text-muted">
      <span className="whitespace-nowrap">Answer in</span>
      <span className="relative inline-flex">
        <select
          id={inputId}
          name="response_language"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="cursor-pointer appearance-none rounded border border-line bg-surface-2 py-1.5 pl-3 pr-8 font-sans text-sm text-ink transition-colors duration-150 ease-smooth hover:border-line-strong focus:border-accent focus:outline-none"
        >
          {LANGUAGE_CODES.map((code) => (
            <option key={code} value={code}>
              {SUPPORTED_LANGUAGES[code]}
            </option>
          ))}
        </select>
        <ChevronIcon />
      </span>
    </label>
  );
}
