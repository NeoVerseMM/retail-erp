"use client";

import { ChevronDown, ListFilter } from "lucide-react";
import { useId, type ReactNode } from "react";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { cn } from "@/lib/utils";
import {
  formatFilterDropdownOptionLabel,
  isFilterDropdownActive,
  type FilterDropdownOption,
} from "./filter-dropdown-helpers";

export {
  formatFilterDropdownOptionLabel,
  isFilterDropdownActive,
  type FilterDropdownOption,
} from "./filter-dropdown-helpers";

export interface FilterDropdownProps<T extends string = string> {
  readonly id?: string;
  readonly ariaLabel: string;
  readonly label?: string;
  readonly value: T;
  readonly defaultValue?: T;
  readonly options: readonly FilterDropdownOption<T>[];
  readonly onChange: (nextValue: T) => void;
  readonly icon?: ReactNode;
  readonly showIcon?: boolean;
  readonly disabled?: boolean;
  readonly testId?: string;
  readonly className?: string;
  readonly selectClassName?: string;
}

export function FilterDropdown<T extends string = string>({
  id,
  ariaLabel,
  label,
  value,
  defaultValue,
  options,
  onChange,
  icon,
  showIcon = true,
  disabled = false,
  testId,
  className,
  selectClassName,
}: FilterDropdownProps<T>) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const active = isFilterDropdownActive(value, defaultValue);
  const selectedOption = options.find((opt) => opt.value === value);
  const myanmarClass = selectedOption ? myanmarScriptClassName(selectedOption.label) : undefined;
  const hasLeadingIcon = showIcon;

  return (
    <div className={cn("inline-flex max-w-full min-w-0 items-center gap-1.5", className)}>
      {label ? (
        <label
          htmlFor={selectId}
          className="erp-type-caption shrink-0 font-medium whitespace-nowrap text-[var(--text-secondary)]"
        >
          {label}
        </label>
      ) : null}

      <span className="relative inline-grid max-w-full min-w-0 flex-1 align-middle">
        {hasLeadingIcon ? (
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none z-10 col-start-1 row-start-1 flex items-center justify-self-start ps-2.5",
              active ? "text-[var(--accent-interactive)]" : "text-[var(--text-muted)]",
              disabled && "opacity-50",
            )}
          >
            {icon ?? <ListFilter className="size-3.5 shrink-0" />}
          </span>
        ) : null}

        <select
          id={selectId}
          aria-label={ariaLabel}
          data-testid={testId}
          data-erp-control="true"
          data-active={active ? "true" : "false"}
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value as T)}
          className={cn(
            "erp-select erp-select-native erp-input-tactile erp-type-label col-start-1 row-start-1 h-8 min-h-[max(2rem,var(--target-size))] w-full max-w-full min-w-[8.25rem] cursor-pointer truncate rounded-[var(--radius-control-web)] border py-1 pe-7 transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
            hasLeadingIcon ? "ps-7" : "ps-2.5",
            active
              ? "border-[var(--accent-interactive)]/50 bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)]"
              : "border-[var(--border-default)] bg-[var(--bg-input)] font-medium text-[var(--text-primary)] hover:border-[var(--text-muted)]",
            myanmarClass,
            selectClassName,
          )}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {formatFilterDropdownOptionLabel(option)}
            </option>
          ))}
        </select>

        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none z-10 col-start-1 row-start-1 flex items-center justify-self-end pe-2",
            active ? "text-[var(--accent-interactive)]" : "text-[var(--text-secondary)]",
            disabled && "opacity-50",
          )}
        >
          <ChevronDown className="size-3.5 shrink-0" />
        </span>
      </span>
    </div>
  );
}
