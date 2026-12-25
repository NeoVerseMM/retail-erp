"use client";

import { ChevronDown, ListFilter } from "lucide-react";
import { useCallback, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  GlassListboxPortal,
  isCoarsePointer,
  type GlassSelectOption,
} from "@/components/liquid-glass";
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
  const listboxId = `${selectId}-listbox`;
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const triggerButtonRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);

  const active = isFilterDropdownActive(value, defaultValue);
  const selectedOption = options.find((opt) => opt.value === value);
  const myanmarClass = selectedOption ? myanmarScriptClassName(selectedOption.label) : undefined;
  const hasLeadingIcon = showIcon;

  const glassOptions = useMemo<GlassSelectOption[]>(
    () =>
      options.map((opt) => ({
        value: opt.value,
        label: formatFilterDropdownOptionLabel(opt),
        disabled: opt.disabled,
      })),
    [options],
  );

  const handleClose = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerButtonRef.current?.focus({ preventScroll: true });
    }
  }, []);

  const handleGlassSelect = useCallback(
    (nextValue: string) => {
      onChange(nextValue as T);
    },
    [onChange],
  );

  return (
    <div className={cn("inline-flex max-w-full min-w-0 items-center gap-1.5", className)}>
      {label ? (
        <label
          htmlFor={selectId}
          onClick={(event) => {
            event.preventDefault();
            if (!disabled) {
              setOpen((prev) => !prev);
            }
          }}
          className="erp-type-caption shrink-0 font-medium whitespace-nowrap text-[var(--text-secondary)]"
        >
          {label}
        </label>
      ) : null}

      <span className="group relative inline-grid max-w-full min-w-0 flex-1 align-middle">
        {hasLeadingIcon ? (
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none z-10 col-start-1 row-start-1 flex items-center justify-self-start ps-3",
              active ? "text-[var(--accent-interactive)]" : "text-[var(--text-muted)]",
              disabled && "opacity-50",
            )}
          >
            <span className="inline-flex size-3.5 shrink-0 items-center justify-center [&>svg]:block [&>svg]:size-3.5">
              {icon ?? <ListFilter />}
            </span>
          </span>
        ) : null}

        <select
          ref={selectRef}
          id={selectId}
          aria-label={ariaLabel}
          data-testid={testId}
          data-erp-control="true"
          data-active={active ? "true" : "false"}
          data-open={open ? "true" : "false"}
          disabled={disabled}
          tabIndex={-1}
          value={value}
          onChange={(event) => onChange(event.target.value as T)}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={(event) => {
            event.preventDefault();
            event.currentTarget.blur();
            if (!disabled) {
              setOpen((prev) => !prev);
            }
          }}
          onFocus={(event) => {
            event.currentTarget.blur();
            if (!isCoarsePointer()) {
              triggerButtonRef.current?.focus({ preventScroll: true });
            }
          }}
          className={cn(
            "erp-select erp-select-native erp-input-tactile erp-type-label pointer-events-none col-start-1 row-start-1 min-h-[max(var(--control-height-md),var(--target-size))] w-full max-w-full min-w-[8.25rem] truncate rounded-[var(--radius-pill)] border py-1 pe-7 transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-micro)] ease-[var(--ease-standard)] disabled:cursor-not-allowed disabled:opacity-50",
            hasLeadingIcon ? "ps-8" : "ps-3",
            active
              ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)]"
              : cn(
                  "border-[var(--border-subtle)] bg-[var(--bg-input)] font-medium text-[var(--text-primary)]",
                  !disabled && "group-hover:border-[var(--border-default)]/70",
                ),
            open && "border-[var(--accent-interactive)]",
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
            "pointer-events-none z-10 col-start-1 row-start-1 flex items-center justify-self-end pe-2.5",
            active ? "text-[var(--accent-interactive)]" : "text-[var(--text-secondary)]",
            disabled && "opacity-50",
          )}
        >
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 transition-transform duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
              open && "rotate-180",
            )}
          />
        </span>

        {/* Transparent interactive trigger above the native <select> prevents iOS/Android OS pickers */}
        <button
          ref={triggerButtonRef}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listboxId}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!disabled) {
              setOpen((prev) => !prev);
            }
          }}
          onKeyDown={(event) => {
            if (
              !disabled &&
              (event.key === " " || event.key === "Enter" || event.key === "ArrowDown")
            ) {
              event.preventDefault();
              setOpen(true);
            }
          }}
          className="col-start-1 row-start-1 z-20 h-full w-full cursor-pointer appearance-none rounded-[var(--radius-pill)] border-0 bg-transparent p-0 touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:cursor-not-allowed"
        >
          <span className="sr-only">{ariaLabel}</span>
        </button>

        <GlassListboxPortal
          open={open}
          anchorRef={triggerButtonRef}
          options={glassOptions}
          selectedValue={value}
          onSelect={handleGlassSelect}
          onClose={handleClose}
          align="start"
          tempo="quick"
          ariaLabel={ariaLabel}
          listboxId={listboxId}
        />
      </span>
    </div>
  );
}
