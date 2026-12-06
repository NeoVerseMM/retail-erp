import * as React from "react";
import { resolveFieldAccessibility } from "@/components/ui/field-accessibility";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  readonly helperText?: React.ReactNode;
  readonly errorText?: React.ReactNode;
  readonly invalid?: boolean;
  readonly wrapperClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      wrapperClassName,
      type = "text",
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

    const inputElement = (
      <input
        id={id}
        type={type}
        aria-invalid={ariaInvalidValue}
        aria-describedby={describedBy}
        className={cn(
          "erp-input-tactile erp-type-body flex min-h-[max(2rem,var(--target-size))] w-full border border-[var(--border-default)] bg-[var(--bg-input)] py-1 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:border-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] aria-[invalid=true]:border-[var(--status-danger-fg)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
          type === "search"
            ? "erp-search-input rounded-[var(--radius-search)] px-3.5"
            : "rounded-[var(--radius-control-web)] px-3",
          className,
        )}
        ref={ref}
        {...props}
      />
    );

    if (!hasMessage) {
      return inputElement;
    }

    return (
      <div className={cn("min-w-0 space-y-1", wrapperClassName)}>
        {inputElement}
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
Input.displayName = "Input";
