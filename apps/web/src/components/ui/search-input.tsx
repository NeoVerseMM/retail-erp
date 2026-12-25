import * as React from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SearchInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type"
> {
  readonly onClear?: () => void;
  readonly clearLabel?: string;
  readonly containerClassName?: string;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  (
    {
      className,
      containerClassName,
      value,
      onClear,
      clearLabel = "Clear search",
      disabled,
      ...props
    },
    ref,
  ) => {
    const hasValue = typeof value === "string" ? value.length > 0 : Boolean(value);
    const showClear = Boolean(hasValue && onClear && !disabled);

    return (
      <div className={cn("group relative flex w-full min-w-0 items-center", containerClassName)}>
        <Search
          className="erp-search-icon pointer-events-none absolute top-1/2 start-3.5 size-3.5 shrink-0 -translate-y-1/2 text-[var(--text-muted)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] group-focus-within:text-[var(--accent-interactive)]"
          aria-hidden="true"
        />
        <input
          ref={ref}
          type="search"
          value={value}
          disabled={disabled}
          className={cn(
            "erp-search-input erp-search-tactile erp-type-body flex min-h-[max(var(--control-height-md),var(--target-size))] w-full min-w-0 rounded-[var(--radius-search)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] py-1 ps-9 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:border-[var(--border-default)]/55 hover:bg-[color-mix(in_oklab,var(--bg-surface-muted)_76%,var(--bg-surface))] focus-visible:border-[var(--focus-ring)] focus-visible:bg-[var(--bg-input)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50",
            showClear ? "pe-9" : "pe-3",
            className,
          )}
          {...props}
        />
        {showClear ? (
          <span className="absolute top-1/2 end-1.5 inline-flex -translate-y-1/2 items-center justify-center">
            <button
              type="button"
              onClick={onClear}
              aria-label={clearLabel}
              className="erp-compact-hit erp-pin-dot inline-flex size-6 cursor-pointer items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-muted)] transition-[background-color,color,transform,scale,opacity] duration-[var(--motion-micro)] ease-[var(--ease-standard)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <X className="size-3.5 shrink-0" aria-hidden="true" />
            </button>
          </span>
        ) : null}
      </div>
    );
  },
);
SearchInput.displayName = "SearchInput";
