import * as React from "react";
import { cn } from "@/lib/utils";

export interface SwitchProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "role" | "aria-checked" | "onClick"
> {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ checked, onCheckedChange, disabled = false, className, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          "erp-switch group relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-[var(--radius-pill)] border p-0.5 transition-[background-color,border-color,transform,scale] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50",
          checked
            ? "erp-switch-checked border-transparent bg-[var(--accent-primary)]"
            : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]",
          className,
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none block size-4 rounded-[var(--radius-circle)] shadow-xs transition-[transform,width] duration-[var(--motion-fast)] ease-[var(--ease-standard)] group-enabled:group-active:w-[1.125rem] motion-reduce:transition-none motion-reduce:group-enabled:group-active:w-4",
            checked
              ? "translate-x-5 group-enabled:group-active:translate-x-[1.125rem] motion-reduce:group-enabled:group-active:translate-x-5 bg-[var(--accent-primary-ink)]"
              : "translate-x-0.5 bg-[var(--text-secondary)]",
          )}
        />
      </button>
    );
  },
);
Switch.displayName = "Switch";
