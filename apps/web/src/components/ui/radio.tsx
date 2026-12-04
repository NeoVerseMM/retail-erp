import * as React from "react";
import { cn } from "@/lib/utils";

export interface RadioProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  readonly invalid?: boolean;
}

export const Radio = React.forwardRef<HTMLInputElement, RadioProps>(
  ({ className, invalid, ...props }, ref) => {
    return (
      <input
        ref={ref}
        type="radio"
        data-invalid={invalid ? "true" : undefined}
        className={cn(
          "erp-radio hover:border-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] data-[invalid=true]:border-[var(--status-danger-fg)] motion-reduce:transition-none",
          className,
        )}
        {...props}
      />
    );
  },
);
Radio.displayName = "Radio";
