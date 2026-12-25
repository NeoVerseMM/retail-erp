"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import {
  GlassListboxPortal,
  isCoarsePointer,
  type GlassSelectOption,
} from "@/components/liquid-glass";
import { SELECT_FIELD_CLASSNAME } from "@/components/responsive-table";
import {
  resolveFieldAccessibility,
  splitFieldLayoutClasses,
} from "@/components/ui/field-accessibility";
import { cn } from "@/lib/utils";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  readonly containerClassName?: string;
  readonly wrapperClassName?: string;
  readonly helperText?: React.ReactNode;
  readonly errorText?: React.ReactNode;
  readonly invalid?: boolean;
}

function collectSelectLabelNodes(
  selectEl: HTMLSelectElement | null,
  ariaLabelledBy?: string,
): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  if (ariaLabelledBy && typeof document !== "undefined") {
    for (const token of ariaLabelledBy.trim().split(/\s+/)) {
      if (!token) {
        continue;
      }
      const el = document.getElementById(token);
      if (el) {
        nodes.push(el);
      }
    }
  }
  if (nodes.length === 0 && selectEl?.labels) {
    for (const label of Array.from(selectEl.labels)) {
      nodes.push(label);
    }
  }
  return nodes;
}

function readSelectAccessibleLabel(
  selectEl: HTMLSelectElement | null,
  ariaLabel?: string,
  ariaLabelledBy?: string,
): string | undefined {
  const explicitLabel = ariaLabel?.trim();
  if (explicitLabel) {
    return explicitLabel;
  }
  const resolved = collectSelectLabelNodes(selectEl, ariaLabelledBy)
    .map((node) => (node.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");
  return resolved || undefined;
}

function readOptionsFromSelect(selectEl: HTMLSelectElement | null): GlassSelectOption[] {
  if (!selectEl) {
    return [];
  }
  const result: GlassSelectOption[] = [];
  for (const child of Array.from(selectEl.children)) {
    if (child.tagName === "OPTGROUP") {
      const group = (child as HTMLOptGroupElement).label;
      for (const opt of Array.from(child.children)) {
        if (opt.tagName === "OPTION") {
          const optEl = opt as HTMLOptionElement;
          result.push({
            value: optEl.value,
            label: optEl.label || optEl.textContent?.trim() || optEl.value,
            disabled: optEl.disabled,
            group,
          });
        }
      }
    } else if (child.tagName === "OPTION") {
      const optEl = child as HTMLOptionElement;
      result.push({
        value: optEl.value,
        label: optEl.label || optEl.textContent?.trim() || optEl.value,
        disabled: optEl.disabled,
      });
    }
  }
  return result;
}

function setNativeSelectValue(selectEl: HTMLSelectElement, nextValue: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  if (descriptor?.set) {
    descriptor.set.call(selectEl, nextValue);
  } else {
    selectEl.value = nextValue;
  }
  selectEl.dispatchEvent(new Event("change", { bubbles: true }));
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
      onClick,
      onFocus,
      onMouseDown,
      onKeyDown,
      "aria-invalid": ariaInvalid,
      "aria-describedby": ariaDescribedBy,
      "aria-label": ariaLabel,
      "aria-labelledby": ariaLabelledBy,
      ...props
    },
    forwardedRef,
  ) => {
    const generatedId = React.useId();
    const listboxId = `${id ?? generatedId}-listbox`;
    const internalRef = React.useRef<HTMLSelectElement | null>(null);
    const triggerButtonRef = React.useRef<HTMLButtonElement | null>(null);
    const [open, setOpen] = React.useState(false);
    const [menuOptions, setMenuOptions] = React.useState<GlassSelectOption[]>([]);
    const [activeValue, setActiveValue] = React.useState<string>("");
    const [resolvedLabel, setResolvedLabel] = React.useState<string | undefined>(
      () => ariaLabel?.trim() || undefined,
    );

    const setMergedRef = React.useCallback(
      (node: HTMLSelectElement | null) => {
        internalRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef],
    );

    const syncAccessibleLabel = React.useCallback(() => {
      setResolvedLabel(readSelectAccessibleLabel(internalRef.current, ariaLabel, ariaLabelledBy));
    }, [ariaLabel, ariaLabelledBy]);

    React.useEffect(() => {
      syncAccessibleLabel();
      if (ariaLabel?.trim() || typeof MutationObserver === "undefined") {
        return;
      }
      const labelNodes = collectSelectLabelNodes(internalRef.current, ariaLabelledBy);
      if (labelNodes.length === 0) {
        return;
      }
      const observer = new MutationObserver(syncAccessibleLabel);
      for (const node of labelNodes) {
        observer.observe(node, {
          characterData: true,
          childList: true,
          subtree: true,
        });
      }
      return () => observer.disconnect();
    }, [ariaLabel, ariaLabelledBy, id, syncAccessibleLabel]);

    const openGlassMenu = React.useCallback(() => {
      const el = internalRef.current;
      if (!el || disabled) {
        return;
      }
      syncAccessibleLabel();
      setMenuOptions(readOptionsFromSelect(el));
      setActiveValue(el.value);
      setOpen(true);
    }, [disabled, syncAccessibleLabel]);

    const toggleGlassMenu = React.useCallback(() => {
      if (disabled) {
        return;
      }
      if (open) {
        setOpen(false);
      } else {
        openGlassMenu();
      }
    }, [disabled, open, openGlassMenu]);

    const handleClose = React.useCallback((restoreFocus = false) => {
      setOpen(false);
      if (restoreFocus) {
        triggerButtonRef.current?.focus({ preventScroll: true });
      }
    }, []);

    const handleGlassSelect = React.useCallback((nextValue: string) => {
      const el = internalRef.current;
      if (!el) {
        return;
      }
      setActiveValue(nextValue);
      if (el.value !== nextValue) {
        setNativeSelectValue(el, nextValue);
      }
    }, []);

    const { wrapperLayoutClassName, controlClassName } = splitFieldLayoutClasses(className);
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

    return (
      <div
        className={cn(
          "min-w-0 w-full",
          hasMessage && "space-y-1.5",
          containerClassName,
          wrapperLayoutClassName,
          wrapperClassName,
        )}
      >
        <span className="erp-select-shell group relative inline-grid w-full max-w-full min-w-0 align-middle">
          <select
            ref={setMergedRef}
            id={id}
            disabled={disabled}
            tabIndex={-1}
            aria-invalid={ariaInvalidValue}
            aria-describedby={describedBy}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            data-open={open ? "true" : "false"}
            onMouseDown={(event) => {
              onMouseDown?.(event);
              event.preventDefault();
            }}
            onClick={(event) => {
              onClick?.(event);
              if (!event.defaultPrevented && !disabled) {
                event.preventDefault();
                event.currentTarget.blur();
                toggleGlassMenu();
              }
            }}
            onFocus={(event) => {
              onFocus?.(event);
              event.currentTarget.blur();
              if (!isCoarsePointer()) {
                triggerButtonRef.current?.focus({ preventScroll: true });
              }
            }}
            onKeyDown={onKeyDown}
            className={cn(
              SELECT_FIELD_CLASSNAME,
              "erp-select-native pointer-events-none col-start-1 row-start-1",
              !disabled && "group-hover:border-[var(--text-muted)]",
              open && "border-[var(--accent-interactive)]",
              controlClassName,
            )}
            {...props}
          >
            {children}
          </select>
          <span
            aria-hidden="true"
            className={cn(
              "erp-select-chevron pointer-events-none z-10 col-start-1 row-start-1 m-[1px] ms-0 flex items-center justify-end justify-self-end self-stretch rounded-e-[calc(var(--radius-control-web)-1px)] pe-2.5 ps-4 text-[var(--text-secondary)]",
              disabled && "opacity-50",
            )}
          >
            <ChevronDown
              className={cn(
                "size-3.5 shrink-0 transition-transform duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
                open && "rotate-180",
              )}
            />
          </span>

          {/* Transparent interactive trigger above the native <select> prevents iOS/Android OS pickers */}
          <button
            ref={triggerButtonRef}
            type="button"
            disabled={disabled}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-describedby={describedBy}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              toggleGlassMenu();
            }}
            onKeyDown={(event) => {
              if (
                !disabled &&
                (event.key === " " || event.key === "Enter" || event.key === "ArrowDown")
              ) {
                event.preventDefault();
                openGlassMenu();
              }
            }}
            className="col-start-1 row-start-1 z-20 h-full w-full cursor-pointer appearance-none rounded-[var(--radius-control-web)] border-0 bg-transparent p-0 touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:cursor-not-allowed"
          >
            <span className="sr-only">{resolvedLabel ?? "Select option"}</span>
          </button>

          <GlassListboxPortal
            open={open}
            anchorRef={triggerButtonRef}
            options={menuOptions}
            selectedValue={activeValue}
            onSelect={handleGlassSelect}
            onClose={handleClose}
            align="start"
            matchWidth
            tempo="quick"
            ariaLabel={resolvedLabel}
            listboxId={listboxId}
          />
        </span>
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
Select.displayName = "Select";
