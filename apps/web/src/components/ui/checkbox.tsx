import * as React from "react";
import { cn } from "@/lib/utils";

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  readonly invalid?: boolean;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, invalid, "aria-invalid": ariaInvalid, ...props }, ref) => {
    const isInvalid = Boolean(
      invalid || (ariaInvalid !== undefined && ariaInvalid !== false && ariaInvalid !== "false"),
    );

    return (
      <input
        ref={ref}
        type="checkbox"
        aria-invalid={isInvalid ? true : ariaInvalid}
        className={cn(
          "erp-checkbox hover:border-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] aria-[invalid=true]:border-[var(--status-danger-fg)] motion-reduce:transition-none",
          className,
        )}
        {...props}
      />
    );
  },
);
Checkbox.displayName = "Checkbox";
