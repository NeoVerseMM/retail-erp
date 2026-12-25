import type { ReactNode } from "react";

export interface FieldAccessibilityInput {
  readonly id?: string;
  readonly generatedId: string;
  readonly helperText?: ReactNode;
  readonly errorText?: ReactNode;
  readonly invalid?: boolean;
  readonly ariaInvalid?: boolean | "false" | "true" | "grammar" | "spelling";
  readonly ariaDescribedBy?: string;
}

export interface FieldAccessibilityState {
  readonly hasError: boolean;
  readonly hasMessage: boolean;
  readonly isInvalid: boolean;
  readonly ariaInvalidValue: boolean | "false" | "true" | "grammar" | "spelling" | undefined;
  readonly messageId: string | undefined;
  readonly describedBy: string | undefined;
  readonly messageContent: ReactNode | undefined;
}

function hasFieldMessageContent(value: ReactNode): boolean {
  if (typeof value === "string") {
    return value.trim().length > 0;
  }

  return value !== null && value !== undefined && typeof value !== "boolean";
}

/**
 * Resolves consistent `aria-invalid`, `aria-describedby`, and normalized
 * message content for `Input`, `Textarea`, and `Select` without altering bare
 * caller layout.
 */
export function resolveFieldAccessibility({
  id,
  generatedId,
  helperText,
  errorText,
  invalid,
  ariaInvalid,
  ariaDescribedBy,
}: FieldAccessibilityInput): FieldAccessibilityState {
  const hasError = hasFieldMessageContent(errorText);
  const hasHelper = hasFieldMessageContent(helperText);
  const hasMessage = hasError || hasHelper;
  const messageContent = hasError ? errorText : hasHelper ? helperText : undefined;
  const isInvalid = Boolean(
    invalid ||
    hasError ||
    (ariaInvalid !== undefined && ariaInvalid !== false && ariaInvalid !== "false"),
  );
  const messageId = hasMessage ? `${id ?? generatedId}-message` : undefined;
  const describedBy = [ariaDescribedBy, messageId].filter(Boolean).join(" ") || undefined;

  return {
    hasError,
    hasMessage,
    isInvalid,
    ariaInvalidValue: isInvalid ? true : ariaInvalid,
    messageId,
    describedBy,
    messageContent,
  };
}

const WRAPPER_LAYOUT_TOKEN_RE =
  /^(?:[a-z0-9-]+:)*(?:flex-(?:1|auto|initial|none|\[[^\]]+\])|grow(?:-(?:0|\[[^\]]+\]))?|shrink(?:-(?:0|\[[^\]]+\]))?|basis-\S+|order-\S+|self-\S+|justify-self-\S+|place-self-\S+|col-(?:auto|span-\S+|start-\S+|end-\S+)|row-(?:auto|span-\S+|start-\S+|end-\S+)|(?:min-|max-)?w-\S+)$/;

export interface SplitFieldLayoutClasses {
  readonly wrapperLayoutClassName: string | undefined;
  readonly controlClassName: string | undefined;
}

/**
 * Splits outer flex/grid/width placement utilities passed via `className` onto
 * the stable outer field wrapper so toggling helper/error messages never
 * remounts the control while preserving caller sizing and flex/grid placement.
 */
export function splitFieldLayoutClasses(className?: string): SplitFieldLayoutClasses {
  if (!className) {
    return { wrapperLayoutClassName: undefined, controlClassName: undefined };
  }

  const wrapperTokens: string[] = [];
  const controlTokens: string[] = [];

  for (const token of className.trim().split(/\s+/)) {
    if (!token) {
      continue;
    }
    if (WRAPPER_LAYOUT_TOKEN_RE.test(token)) {
      wrapperTokens.push(token);
    } else {
      controlTokens.push(token);
    }
  }

  return {
    wrapperLayoutClassName: wrapperTokens.length > 0 ? wrapperTokens.join(" ") : undefined,
    controlClassName: controlTokens.length > 0 ? controlTokens.join(" ") : undefined,
  };
}
