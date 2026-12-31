interface SearchInputProps {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}

/** Filtered search box for list pages. Debouncing is handled by the caller. */
export function SearchInput({ id, label, placeholder, value, onChange }: SearchInputProps) {
  return (
    <div className="relative max-w-full sm:max-w-md lg:max-w-xl">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16.5 16.5 4 4" strokeLinecap="round" />
      </svg>
      <input
        id={id}
        type="search"
        value={value}
        placeholder={placeholder ?? label}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded border border-line bg-surface-2 py-2.5 pl-10 pr-3.5 text-sm text-ink transition-colors duration-150 ease-smooth placeholder:text-faint hover:border-line-strong focus:border-accent focus:outline-none focus:shadow-[0_0_0_3px_rgba(168,224,99,0.12)]"
      />
    </div>
  );
}
