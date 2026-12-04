"use client";

import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly testId?: string;
}

export interface SegmentedControlProps<T extends string> {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly ariaLabel: string;
  readonly size?: "sm" | "md";
  readonly className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  const sizeClass =
    size === "sm" ? "erp-type-caption px-2.5 py-0.5" : "erp-type-navigation-label px-3 py-1";

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("erp-segmented max-w-full shrink-0", className)}
    >
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            data-testid={option.testId}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-[var(--radius-pill)] transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
              sizeClass,
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
