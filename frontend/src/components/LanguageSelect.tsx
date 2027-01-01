import { LANGUAGE_CODES, SUPPORTED_LANGUAGES } from "../types";

interface LanguageSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}

/** Selector for the six MVP languages, labels in native scripts. */
export function LanguageSelect({ id, value, onChange }: LanguageSelectProps) {
  const inputId = id ?? "response-language";
  return (
    <label htmlFor={inputId} className="flex items-center gap-2 text-sm text-muted">
      <span className="whitespace-nowrap">Answer in</span>
      <select
        id={inputId}
        name="response_language"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="select-field rounded py-1.5 pl-3 pr-10 font-sans text-sm text-ink"
      >
        {LANGUAGE_CODES.map((code) => (
          <option key={code} value={code}>
            {SUPPORTED_LANGUAGES[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
