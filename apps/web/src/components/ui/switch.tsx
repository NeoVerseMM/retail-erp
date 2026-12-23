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
          "erp-switch group relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-[var(--radius-pill)] border p-0.5 transition-[background-color,border-color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50",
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
            "erp-switch-thumb pointer-events-none block rounded-[var(--radius-pill)]",
            checked ? "erp-switch-thumb-checked" : "erp-switch-thumb-unchecked",
          )}
        />
      </button>
    );
  },
);
Switch.displayName = "Switch";
