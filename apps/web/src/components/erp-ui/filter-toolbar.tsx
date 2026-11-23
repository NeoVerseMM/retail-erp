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
    <div className="erp-surface-card flex flex-col gap-2 rounded-[var(--radius-card)] px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {onSearchChange !== undefined ? (
          <search aria-label={searchLabel} className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <label htmlFor={inputId} className="sr-only">
              {searchLabel}
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              id={inputId}
              type="search"
              value={searchValue ?? ""}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={searchPlaceholder}
              className="min-h-8 h-8 w-full rounded-[var(--radius-control-web)] border border-[var(--border-default)] bg-[var(--bg-input)] pr-7 pl-8 text-xs text-[var(--text-primary)] transition-colors placeholder:text-[var(--text-muted)] hover:border-[var(--text-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:text-[13px]"
            />
            {searchValue ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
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
          <span className="erp-surface-subtle rounded-[var(--radius-control-web)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
            {summaryText}
          </span>
        ) : null}
        {actions}
      </div>
    </div>
  );
}
