"use client";

import { Check, ChevronDown } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { resolveFieldAccessibility } from "@/components/ui/field-accessibility";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { cn } from "@/lib/utils";
import {
  computePopupPosition,
  handlePopupListKeyDown,
  isCoarsePointer,
  isKeyboardClick,
  useLiquidNeckCanvas,
  type GlassPopupAlign,
  type GlassPopupTempo,
  type PopupPosition,
} from "./glass-popup-utils";
import { GlassSurface } from "./glass-surface";

export interface GlassSelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly group?: string;
}

export interface GlassListboxPortalProps {
  readonly open: boolean;
  readonly anchorRef: RefObject<HTMLElement | null>;
  readonly options: readonly GlassSelectOption[];
  readonly selectedValue: string;
  readonly onSelect: (value: string) => void;
  readonly onClose: (restoreFocus?: boolean) => void;
  readonly align?: GlassPopupAlign;
  readonly matchWidth?: boolean;
  readonly tempo?: GlassPopupTempo;
  readonly ariaLabel?: string;
  readonly listboxId?: string;
}

/**
 * Shared Liquid Glass v3.4 Stretch-and-Snap Listbox Portal (Quick tempo: `230ms` open /
 * `185ms` close). Used both by standalone `GlassSelect` and by our progressively enhanced
 * `<Select>` & `<FilterDropdown>` components so every select in the ERP renders the same
 * frosted optical menu without clipping or breaking native form/E2E contracts.
 */
export function GlassListboxPortal({
  open,
  anchorRef,
  options,
  selectedValue,
  onSelect,
  onClose,
  align = "start",
  matchWidth = false,
  tempo = "quick",
  ariaLabel,
  listboxId,
}: GlassListboxPortalProps) {
  const popupRef = useRef<HTMLDivElement>(null);
  const neckRef = useRef<HTMLCanvasElement>(null);
  const [pos, setPos] = useState<PopupPosition | null>(null);
  const [portalTarget, setPortalTarget] = useState<{
    readonly host: Element | null;
    readonly offsetTop: number;
    readonly offsetLeft: number;
  }>({ host: null, offsetTop: 0, offsetLeft: 0 });
  const [keepMounted, setKeepMounted] = useState(false);
  const rendered = open || keepMounted;

  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => setKeepMounted(true));
      return () => window.cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(() => setKeepMounted(false), tempo === "quick" ? 190 : 250);
    return () => window.clearTimeout(timer);
  }, [open, tempo]);

  const updatePos = useCallback(() => {
    const anchor = anchorRef.current;
    const popup = popupRef.current;
    if (!anchor) {
      return;
    }
    const hostDialog = anchor.closest("dialog");
    if (hostDialog && getComputedStyle(hostDialog).transform !== "none") {
      const dialogRect = hostDialog.getBoundingClientRect();
      setPortalTarget({
        host: hostDialog,
        offsetTop: dialogRect.top,
        offsetLeft: dialogRect.left,
      });
    } else {
      setPortalTarget({ host: hostDialog, offsetTop: 0, offsetLeft: 0 });
    }
    const menuW = popup?.offsetWidth ?? Math.max(anchor.offsetWidth, 200);
    const menuH = popup?.offsetHeight ?? Math.min(options.length * 36 + 16, 288);
    setPos(
      computePopupPosition(anchor, menuW, menuH, {
        side: "bottom",
        align,
        sideOffset: 9,
        matchWidth,
      }),
    );
  }, [align, anchorRef, matchWidth, options.length]);

  useLayoutEffect(() => {
    if (!rendered || !open) {
      return;
    }
    updatePos();
    const raf = window.requestAnimationFrame(() => {
      updatePos();
      if (!isCoarsePointer()) {
        const selected =
          popupRef.current?.querySelector<HTMLElement>(
            '[role="option"][aria-selected="true"]:not([disabled])',
          ) ?? popupRef.current?.querySelector<HTMLElement>('[role="option"]:not([disabled])');
        selected?.focus({ preventScroll: true });
      }
    });
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [open, rendered, updatePos]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popupRef.current?.contains(target) || anchorRef.current?.contains(target)) {
        return;
      }
      onClose(false);
    };
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onDocumentKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onDocumentKeyDown);
    };
  }, [anchorRef, onClose, open]);

  useLiquidNeckCanvas(neckRef, open, pos?.anchorWidth ?? 160, tempo);

  if (!rendered || typeof document === "undefined") {
    return null;
  }

  const portalHost = portalTarget.host ?? document.body;

  return createPortal(
    <>
      {pos && pos.resolvedSide === "bottom" ? (
        <canvas
          ref={neckRef}
          aria-hidden="true"
          style={{
            position: "fixed",
            top: `${pos.anchorBottom - portalTarget.offsetTop}px`,
            left: `${pos.anchorLeft - portalTarget.offsetLeft}px`,
            width: `${Math.max(60, Math.min(pos.anchorWidth, 260))}px`,
            height: "10px",
            zIndex: 69,
            pointerEvents: "none",
          }}
        />
      ) : null}
      <div
        ref={popupRef}
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        data-lg-popup="true"
        data-lg-mode="neck"
        data-lg-tempo={tempo}
        data-lg-side={pos?.resolvedSide ?? "bottom"}
        data-open={open ? "true" : "false"}
        onKeyDown={(event) => handlePopupListKeyDown(event, popupRef.current, () => onClose(true))}
        style={{
          position: "fixed",
          top: pos ? `${pos.top - portalTarget.offsetTop}px` : "-9999px",
          left: pos ? `${pos.left - portalTarget.offsetLeft}px` : "-9999px",
          minWidth: pos && pos.minWidth > 0 ? `${pos.minWidth}px` : "12.5rem",
          zIndex: 70,
        }}
        className="erp-lg-popup erp-lg-host erp-mist-overlay max-h-[min(18rem,calc(100dvh-2rem))] max-w-[min(22rem,calc(100vw-1rem))] overflow-y-auto rounded-[var(--radius-card)] p-1.5"
      >
        <GlassSurface kind="frosted" radius={18} interactive={false} />
        <div className="relative z-10 flex flex-col gap-0.5">
          {options.map((opt, idx) => {
            const isSelected = opt.value === selectedValue;
            const prevGroup = idx > 0 ? options[idx - 1]?.group : undefined;
            const showGroup = Boolean(opt.group && opt.group !== prevGroup);
            return (
              <div key={`${opt.group ?? ""}:${opt.value}:${idx}`}>
                {showGroup ? (
                  <div className="erp-lg-menu-group-label erp-type-caption px-2.5 pt-1.5 pb-1 font-semibold uppercase">
                    {opt.group}
                  </div>
                ) : null}
                <button
                  type="button"
                  role="option"
                  disabled={opt.disabled}
                  aria-selected={isSelected}
                  style={{ "--lg-i": idx } as CSSProperties}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (opt.disabled) return;
                    onSelect(opt.value);
                    onClose(isKeyboardClick(event));
                  }}
                  className={cn(
                    "erp-lg-menu-item erp-type-navigation-label flex min-h-[34px] w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] px-2.5 py-1.5 text-left transition-colors duration-[var(--motion-micro)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40",
                    isSelected
                      ? "font-semibold text-[var(--accent-interactive)]"
                      : "font-medium text-[var(--text-primary)]",
                  )}
                >
                  <span
                    className={cn("min-w-0 flex-1 truncate", myanmarScriptClassName(opt.label))}
                  >
                    {opt.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-flex size-4 shrink-0 items-center justify-center"
                  >
                    {isSelected ? (
                      <Check
                        className="size-3.5 shrink-0 text-[var(--accent-interactive)]"
                        strokeWidth={2.25}
                      />
                    ) : null}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </>,
    portalHost,
  );
}

export interface GlassSelectProps {
  readonly id?: string;
  readonly name?: string;
  readonly label?: string;
  readonly ariaLabel?: string;
  readonly placeholder?: string;
  readonly value: string;
  readonly options: readonly GlassSelectOption[];
  readonly onValueChange: (nextValue: string) => void;
  readonly variant?: "field" | "pill";
  readonly active?: boolean;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  readonly align?: GlassPopupAlign;
  readonly tempo?: GlassPopupTempo;
  readonly invalid?: boolean;
  readonly "aria-invalid"?: boolean | "false" | "true" | "grammar" | "spelling";
  readonly "aria-describedby"?: string;
  readonly helperText?: ReactNode;
  readonly errorText?: ReactNode;
  readonly className?: string;
  readonly testId?: string;
}

/**
 * Standalone Liquid Glass v3.4 `GlassSelect` with Stretch-and-Snap Quick listbox,
 * optional form submission via hidden `<input name>`, and optical icon-text alignment.
 */
export function GlassSelect({
  id,
  name,
  label,
  ariaLabel,
  placeholder = "Select...",
  value,
  options,
  onValueChange,
  variant = "field",
  active = false,
  icon,
  disabled = false,
  align = "start",
  tempo = "quick",
  invalid,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  helperText,
  errorText,
  className,
  testId,
}: GlassSelectProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const listboxId = `${triggerId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const {
    hasError,
    hasMessage,
    isInvalid,
    ariaInvalidValue,
    messageId,
    describedBy,
    messageContent,
  } = resolveFieldAccessibility({
    id: triggerId,
    generatedId,
    helperText,
    errorText,
    invalid,
    ariaInvalid,
    ariaDescribedBy,
  });

  const selectedOption = options.find((opt) => opt.value === value);
  const displayLabel = selectedOption?.label ?? placeholder;

  const handleClose = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, []);

  return (
    <div
      className={cn(
        "min-w-0",
        variant === "field"
          ? "w-full space-y-1.5"
          : hasMessage
            ? "inline-flex flex-col gap-1.5"
            : "inline-flex",
        className,
      )}
    >
      {label ? (
        <label htmlFor={triggerId} className="erp-type-label block text-[var(--text-secondary)]">
          {label}
        </label>
      ) : null}

      {name ? <input type="hidden" name={name} value={value} /> : null}

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel ?? label}
        aria-invalid={ariaInvalidValue}
        aria-describedby={describedBy}
        disabled={disabled}
        data-invalid={isInvalid ? "true" : undefined}
        data-testid={testId}
        data-active={active ? "true" : "false"}
        onClick={(event) => {
          event.stopPropagation();
          if (!disabled) {
            setOpen((prev) => !prev);
          }
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "erp-picker-trigger erp-picker-btn erp-input-tactile relative inline-flex max-w-full min-w-0 cursor-pointer touch-manipulation items-center justify-between transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-micro)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] aria-[invalid=true]:border-[var(--status-danger-fg)] disabled:cursor-not-allowed disabled:opacity-50",
          variant === "pill"
            ? cn(
                "erp-type-label min-h-[max(var(--control-height-md),var(--target-size))] gap-1.5 rounded-[var(--radius-pill)] border ps-3 pe-2.5 py-1",
                active
                  ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-input)] font-medium text-[var(--text-primary)] hover:border-[var(--border-default)]",
              )
            : "erp-type-body min-h-[max(var(--control-height-lg),var(--target-size))] w-full gap-2 rounded-[var(--radius-control-web)] border border-[var(--border-default)] bg-[var(--bg-input)] ps-3 pe-2.5 py-1 text-[var(--text-primary)] hover:border-[var(--text-muted)]",
          open && !isInvalid && "border-[var(--accent-interactive)]",
        )}
      >
        <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
          {icon ? (
            <span
              aria-hidden="true"
              className="inline-flex size-3.5 shrink-0 items-center justify-center [&>svg]:block [&>svg]:size-3.5 [&>svg]:shrink-0"
            >
              {icon}
            </span>
          ) : null}
          <span className={cn("truncate", myanmarScriptClassName(displayLabel))}>
            {displayLabel}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 opacity-75 transition-transform duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
            open && "rotate-180",
          )}
        />
      </button>

      <GlassListboxPortal
        open={open}
        anchorRef={triggerRef}
        options={options}
        selectedValue={value}
        onSelect={onValueChange}
        onClose={handleClose}
        align={align}
        matchWidth={variant === "field"}
        tempo={tempo}
        ariaLabel={ariaLabel ?? label}
        listboxId={listboxId}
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
}
