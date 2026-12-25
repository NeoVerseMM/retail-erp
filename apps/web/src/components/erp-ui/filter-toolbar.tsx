import { useId, type ReactNode } from "react";
import { SearchInput } from "@/components/ui/search-input";
import { cn } from "@/lib/utils";

interface FilterToolbarProps {
  readonly searchValue?: string;
  readonly onSearchChange?: (value: string) => void;
  readonly searchPlaceholder?: string;
  readonly searchLabel?: string;
  readonly filters?: ReactNode;
  readonly actions?: ReactNode;
  readonly summaryText?: string;
  readonly searchInputId?: string;
  readonly embedded?: boolean;
  readonly className?: string;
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
  embedded = false,
  className,
}: FilterToolbarProps) {
  const generatedId = useId();
  const inputId = searchInputId ?? generatedId;

  return (
    <div
      className={cn(
        "flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between",
        embedded
          ? "border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5"
          : "erp-surface-card rounded-[var(--radius-card)] px-4 py-2.5",
        className,
      )}
    >
      <div className="flex min-w-[min(100%,16rem)] flex-1 flex-wrap items-center gap-2 sm:basis-64">
        {onSearchChange !== undefined ? (
          <search
            aria-label={searchLabel}
            className="w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:max-w-xs sm:flex-1"
          >
            <label htmlFor={inputId} className="sr-only">
              {searchLabel}
            </label>
            <SearchInput
              id={inputId}
              value={searchValue ?? ""}
              onChange={(event) => onSearchChange(event.target.value)}
              onClear={() => onSearchChange("")}
              placeholder={searchPlaceholder}
            />
          </search>
        ) : null}
        {filters}
      </div>

      <div className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-2 sm:justify-end">
        {summaryText ? (
          <span className="erp-surface-subtle erp-type-caption inline-flex min-h-7 min-w-0 max-w-full items-center rounded-[var(--radius-pill)] px-2.5 py-0.5 font-semibold break-words text-[var(--text-secondary)] tabular-nums">
            {summaryText}
          </span>
        ) : null}
        {actions}
      </div>
    </div>
  );
}
