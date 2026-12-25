import * as React from "react";
import { cn } from "@/lib/utils";

export interface RadioProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  readonly invalid?: boolean;
}

export const Radio = React.forwardRef<HTMLInputElement, RadioProps>(
  ({ className, invalid, "aria-invalid": ariaInvalid, ...props }, ref) => {
    const isInvalid = Boolean(
      invalid || (ariaInvalid !== undefined && ariaInvalid !== false && ariaInvalid !== "false"),
    );

    return (
      // eslint-disable-next-line jsx-a11y/role-supports-aria-props -- Matches Checkbox invalid contract for standalone radio validation styling
      <input
        ref={ref}
        type="radio"
        aria-invalid={isInvalid ? true : ariaInvalid}
        data-invalid={isInvalid ? "true" : undefined}
        className={cn(
          "erp-radio hover:border-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] aria-[invalid=true]:border-[var(--status-danger-fg)] data-[invalid=true]:border-[var(--status-danger-fg)]",
          className,
        )}
        {...props}
      />
    );
  },
);
Radio.displayName = "Radio";
