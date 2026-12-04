import * as React from "react";
import { ChevronDown } from "lucide-react";
import { SELECT_FIELD_CLASSNAME } from "@/components/responsive-table";
import { resolveFieldAccessibility } from "@/components/ui/field-accessibility";
import { cn } from "@/lib/utils";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  readonly containerClassName?: string;
  readonly wrapperClassName?: string;
  readonly helperText?: React.ReactNode;
  readonly errorText?: React.ReactNode;
  readonly invalid?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      className,
      containerClassName,
      wrapperClassName,
      children,
      disabled,
      helperText,
      errorText,
      invalid,
      id,
      "aria-invalid": ariaInvalid,
      "aria-describedby": ariaDescribedBy,
      ...props
    },
    ref,
  ) => {
    const generatedId = React.useId();
    const hasExplicitWidth = /(?:^|\s)(?:[a-z0-9-]+:)?w-(?!full\b)/.test(className ?? "");
    const { hasError, hasMessage, ariaInvalidValue, messageId, describedBy, messageContent } =
      resolveFieldAccessibility({
        id,
        generatedId,
        helperText,
        errorText,
        invalid,
        ariaInvalid,
        ariaDescribedBy,
      });

    const selectShell = (
      <span
        className={cn(
          "erp-select-shell relative inline-grid max-w-full min-w-0 align-middle",
          !hasExplicitWidth && "w-full",
          containerClassName,
        )}
      >
        <select
          ref={ref}
          id={id}
          disabled={disabled}
          aria-invalid={ariaInvalidValue}
          aria-describedby={describedBy}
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

    if (!hasMessage) {
      return selectShell;
    }

    return (
      <div className={cn("min-w-0 space-y-1", wrapperClassName)}>
        {selectShell}
        <p
          id={messageId}
          className={cn(
            "erp-type-helper-text",
            hasError ? "text-[var(--status-danger-fg)]" : "text-[var(--text-muted)]",
          )}
        >
          {messageContent}
        </p>
      </div>
    );
  },
);
Select.displayName = "Select";
