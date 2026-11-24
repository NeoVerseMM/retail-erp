import * as React from "react";
import { ChevronDown } from "lucide-react";
import { SELECT_FIELD_CLASSNAME } from "@/components/responsive-table";
import { cn } from "@/lib/utils";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  readonly containerClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, containerClassName, children, disabled, ...props }, ref) => {
    const hasExplicitWidth = /(?:^|\s)(?:[a-z0-9-]+:)?w-(?!full\b)/.test(className ?? "");

    return (
      <span
        className={cn(
          "erp-select-shell relative inline-grid max-w-full min-w-0 align-middle",
          !hasExplicitWidth && "w-full",
          containerClassName,
        )}
      >
        <select
          ref={ref}
          disabled={disabled}
          className={cn(
            SELECT_FIELD_CLASSNAME,
            "erp-select-native col-start-1 row-start-1",
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <span
          aria-hidden="true"
          className={cn(
            "erp-select-chevron pointer-events-none col-start-1 row-start-1 m-[1px] ms-0 flex items-center justify-end justify-self-end self-stretch rounded-e-[calc(var(--radius-control-web)-1px)] pe-2.5 ps-4 text-[var(--text-secondary)]",
            disabled && "opacity-50",
          )}
        >
          <ChevronDown className="size-3.5 shrink-0" />
        </span>
      </span>
    );
  },
);
Select.displayName = "Select";
