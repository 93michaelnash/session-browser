interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

/**
 * Full-width search input for the top header bar.
 * Parent is responsible for debouncing if needed — this is a pure controlled input.
 */
export function SearchBar({ value, onChange }: SearchBarProps): JSX.Element {
  return (
    <div className="px-4 py-2 bg-gray-800 border-b border-gray-700">
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search projects and sessions…"
        className={[
          'w-full bg-gray-700 text-gray-100 placeholder-gray-500',
          'border border-gray-600 rounded-md px-3 py-1.5 text-sm',
          'focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent',
        ].join(' ')}
        aria-label="Search projects and sessions"
      />
    </div>
  );
}
