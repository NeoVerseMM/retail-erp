import * as React from "react";
import {
  resolveFieldAccessibility,
  splitFieldLayoutClasses,
} from "@/components/ui/field-accessibility";
import { cn } from "@/lib/utils";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  readonly helperText?: React.ReactNode;
  readonly errorText?: React.ReactNode;
  readonly invalid?: boolean;
  readonly wrapperClassName?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      className,
      wrapperClassName,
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
    const { wrapperLayoutClassName, controlClassName } = splitFieldLayoutClasses(className);

    return (
      <div
        className={cn(
          "min-w-0 w-full",
          hasMessage && "space-y-1.5",
          wrapperLayoutClassName,
          wrapperClassName,
        )}
      >
        <textarea
          ref={ref}
          id={id}
          aria-invalid={ariaInvalidValue}
          aria-describedby={describedBy}
          className={cn(
            "erp-input-tactile erp-type-body flex min-h-[5rem] w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-input)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:border-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] aria-[invalid=true]:border-[var(--status-danger-fg)] disabled:cursor-not-allowed disabled:opacity-50",
            controlClassName,
          )}
          {...props}
        />
        {hasMessage ? (
          <p
            id={messageId}
            className={cn(
              "erp-type-helper-text",
              hasError ? "text-[var(--status-danger-fg)]" : "text-[var(--text-muted)]",
            )}
          >
            {messageContent}
          </p>
        ) : null}
      </div>
    );
  },
);
Textarea.displayName = "Textarea";
