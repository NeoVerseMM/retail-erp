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
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900 dark:shadow-none">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
        {onSearchChange !== undefined ? (
          <search aria-label={searchLabel} className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <label htmlFor={inputId} className="sr-only">
              {searchLabel}
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <input
              id={inputId}
              type="search"
              value={searchValue ?? ""}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={searchPlaceholder}
              className="h-9 w-full rounded-md border border-slate-300 bg-white pr-8 pl-8 text-sm text-slate-900 transition-colors placeholder:text-slate-400 hover:border-slate-400 focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:outline-none dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-500 dark:focus-visible:ring-sky-400"
            />
            {searchValue ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1.5 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </search>
        ) : null}
        {filters}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end">
        {summaryText ? (
          <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
            {summaryText}
          </span>
        ) : null}
        {actions}
      </div>
    </div>
  );
}
