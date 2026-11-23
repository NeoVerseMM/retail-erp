import { useId, type ReactNode } from "react";
import { Search, X } from "lucide-react";

interface FilterToolbarProps {
  readonly searchValue?: string;
  readonly onSearchChange?: (value: string) => void;
  readonly searchPlaceholder?: string;
  readonly searchLabel?: string;
  readonly filters?: ReactNode;
  readonly actions?: ReactNode;
  readonly summaryText?: string;
  readonly searchInputId?: string;
}

export function FilterToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search...",
  searchLabel = "Search records",
  filters,
  actions,
  summaryText,
  searchInputId,
}: FilterToolbarProps) {
  const generatedId = useId();
  const inputId = searchInputId ?? generatedId;

  return (
    <div className="erp-glass-card flex flex-col gap-2 rounded-xl px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {onSearchChange !== undefined ? (
          <search aria-label={searchLabel} className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <label htmlFor={inputId} className="sr-only">
              {searchLabel}
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <input
              id={inputId}
              type="search"
              value={searchValue ?? ""}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={searchPlaceholder}
              className="min-h-8 h-8 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-input)] pr-7 pl-8 text-xs text-slate-900 backdrop-blur-xs transition-colors placeholder:text-slate-400 hover:border-blue-500/60 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none sm:text-[13px] dark:text-slate-100 dark:placeholder:text-slate-400 dark:hover:border-blue-400/60 dark:focus-visible:ring-blue-400"
            />
            {searchValue ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 transition-colors hover:bg-blue-500/10 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-blue-400/15 dark:hover:text-slate-100"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </search>
        ) : null}
        {filters}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
        {summaryText ? (
          <span className="erp-glass-subtle rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-700 tabular-nums dark:text-slate-200">
            {summaryText}
          </span>
        ) : null}
        {actions}
      </div>
    </div>
  );
}
