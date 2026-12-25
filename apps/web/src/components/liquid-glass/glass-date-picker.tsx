"use client";

import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { resolveFieldAccessibility } from "@/components/ui/field-accessibility";
import { useI18n } from "@/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import {
  buildMonthGrid,
  computeQuickDateRanges,
  formatDisplayDate,
  formatDisplayDateRange,
  getLongMonthNames,
  getShortMonthNames,
  getTodayIso,
  getWeekdayShortLabels,
  parseIsoDate,
  type DateDisplayLocale,
  type QuickDateRangeKey,
} from "./glass-date-helpers";
import {
  computePopupPosition,
  isKeyboardClick,
  type GlassPopupAlign,
  type GlassPopupTempo,
  type PopupPosition,
} from "./glass-popup-utils";
import { GlassSurface } from "./glass-surface";

interface CalendarPopoverProps {
  readonly mode: "single" | "range";
  readonly open: boolean;
  readonly anchorRef: RefObject<HTMLElement | null>;
  readonly valueSingle?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly onSelectSingle?: (iso: string) => void;
  readonly onSelectRange?: (range: { readonly fromDate: string; readonly toDate: string }) => void;
  readonly clearable?: boolean;
  readonly align?: GlassPopupAlign;
  readonly tempo?: GlassPopupTempo;
  readonly onClose: (restoreFocus?: boolean) => void;
  readonly dialogLabel: string;
}

function GlassCalendarPopover({
  mode,
  open,
  anchorRef,
  valueSingle = "",
  fromDate = "",
  toDate = "",
  onSelectSingle,
  onSelectRange,
  clearable = true,
  align = "start",
  tempo = "quick",
  onClose,
  dialogLabel,
}: CalendarPopoverProps) {
  const { locale, t } = useI18n();
  const displayLocale: DateDisplayLocale = locale === "MY" ? "MY" : "EN";
  const todayIso = useMemo(() => getTodayIso(), []);
  const seedParsed = useMemo(() => {
    const seedIso = mode === "range" ? fromDate || todayIso : valueSingle || todayIso;
    return parseIsoDate(seedIso) ?? parseIsoDate(todayIso) ?? { year: 2026, month: 0, day: 1 };
  }, [fromDate, mode, todayIso, valueSingle]);

  const [viewYear, setViewYear] = useState(seedParsed.year);
  const [viewMonth, setViewMonth] = useState(seedParsed.month);
  const [subView, setSubView] = useState<"days" | "months">("days");
  const [hoverIso, setHoverIso] = useState<string | null>(null);
  const [pos, setPos] = useState<PopupPosition | null>(null);
  const [portalTarget, setPortalTarget] = useState<{
    readonly host: Element | null;
    readonly offsetTop: number;
    readonly offsetLeft: number;
  }>({ host: null, offsetTop: 0, offsetLeft: 0 });
  const [keepMounted, setKeepMounted] = useState(false);

  const popupRef = useRef<HTMLDivElement>(null);
  const rendered = open || keepMounted;

  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => {
        setKeepMounted(true);
        setViewYear(seedParsed.year);
        setViewMonth(seedParsed.month);
        setSubView("days");
        setHoverIso(null);
      });
      return () => window.cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(() => setKeepMounted(false), tempo === "quick" ? 190 : 250);
    return () => window.clearTimeout(timer);
  }, [open, seedParsed.month, seedParsed.year, tempo]);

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
    const menuW = popup?.offsetWidth ?? (mode === "range" ? 436 : 290);
    const menuH = popup?.offsetHeight ?? 325;
    setPos(
      computePopupPosition(anchor, menuW, menuH, {
        side: "bottom",
        align,
        sideOffset: 9,
      }),
    );
  }, [align, anchorRef, mode]);

  useLayoutEffect(() => {
    if (!rendered || !open) {
      return;
    }
    updatePos();
    const frame = window.requestAnimationFrame(updatePos);
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.cancelAnimationFrame(frame);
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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchorRef, onClose, open]);

  const presets = useMemo(() => computeQuickDateRanges(todayIso), [todayIso]);
  const grid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const shortMonths = getShortMonthNames(displayLocale);
  const longMonths = getLongMonthNames(displayLocale);
  const weekdays = getWeekdayShortLabels(displayLocale);

  const presetLabels: Record<QuickDateRangeKey, string> = {
    today: t("common.today"),
    yesterday: t("filters.yesterday"),
    last7Days: t("filters.last7Days"),
    thisMonth: t("filters.thisMonth"),
    lastMonth: t("filters.lastMonth"),
  };

  if (!rendered || typeof document === "undefined") {
    return null;
  }

  const selStart = mode === "range" ? fromDate : valueSingle;
  const selEnd = mode === "range" ? toDate || hoverIso || "" : valueSingle;
  const [lo, hi] =
    selStart && selEnd
      ? selStart <= selEnd
        ? [selStart, selEnd]
        : [selEnd, selStart]
      : [selStart, selStart];

  const handleStep = (delta: number) => {
    if (subView === "months") {
      setViewYear((prev) => prev + delta);
      return;
    }
    const nextMonth = viewMonth + delta;
    if (nextMonth < 0) {
      setViewMonth(11);
      setViewYear((prev) => prev - 1);
    } else if (nextMonth > 11) {
      setViewMonth(0);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth(nextMonth);
    }
  };

  const handleDayClick = (iso: string, restoreFocus: boolean) => {
    if (mode === "single") {
      onSelectSingle?.(iso);
      onClose(restoreFocus);
      return;
    }
    if (!fromDate || (fromDate && toDate)) {
      onSelectRange?.({ fromDate: iso, toDate: "" });
      return;
    }
    const [nextFrom, nextTo] = iso >= fromDate ? [fromDate, iso] : [iso, fromDate];
    onSelectRange?.({ fromDate: nextFrom, toDate: nextTo });
    onClose(restoreFocus);
  };

  const isoReadout =
    mode === "range"
      ? fromDate
        ? `${fromDate}${toDate ? ` → ${toDate}` : " → …"}`
        : "YYYY-MM-DD"
      : valueSingle || "YYYY-MM-DD";

  const portalHost = portalTarget.host ?? document.body;

  return createPortal(
    <div
      ref={popupRef}
      role="dialog"
      aria-label={dialogLabel}
      data-lg-popup="true"
      data-lg-mode="neck"
      data-lg-tempo={tempo}
      data-lg-side={pos?.resolvedSide ?? "bottom"}
      data-open={open ? "true" : "false"}
      style={{
        position: "fixed",
        top: pos ? `${pos.top - portalTarget.offsetTop}px` : "-9999px",
        left: pos ? `${pos.left - portalTarget.offsetLeft}px` : "-9999px",
        zIndex: 75,
      }}
      className="erp-lg-popup erp-lg-host erp-mist-overlay max-h-[min(28rem,calc(100dvh-2rem))] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-[var(--radius-card)] p-3"
    >
      <GlassSurface kind="frosted" radius={18} interactive={false} />
      <div className="relative z-10 flex flex-col gap-2.5 sm:flex-row sm:gap-3">
        {mode === "range" ? (
          <div className="flex flex-wrap gap-1 border-b border-[var(--border-subtle)] pb-2 sm:w-36 sm:shrink-0 sm:flex-col sm:flex-nowrap sm:gap-0.5 sm:border-r sm:border-b-0 sm:pe-3 sm:pb-0">
            <div className="erp-lg-menu-group-label erp-type-caption hidden px-2 pt-1 pb-1.5 font-semibold uppercase sm:block">
              {t("filters.quickRange")}
            </div>
            {presets.map((preset) => {
              const isPresetActive = fromDate === preset.fromDate && toDate === preset.toDate;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectRange?.({ fromDate: preset.fromDate, toDate: preset.toDate });
                    onClose(isKeyboardClick(event));
                  }}
                  className={cn(
                    "erp-type-navigation-label cursor-pointer rounded-[var(--radius-pill)] border px-2.5 py-1 text-start whitespace-normal transition-colors duration-[var(--motion-micro)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] sm:rounded-[var(--radius-control-web)] sm:border-transparent sm:px-2.5 sm:py-1.5",
                    isPresetActive
                      ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] font-medium text-[var(--text-secondary)] hover:bg-[var(--t1-popover-row-hover)] hover:text-[var(--text-primary)] sm:bg-transparent",
                  )}
                >
                  {presetLabels[preset.key]}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="flex w-[262px] max-w-full flex-col gap-2">
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label={t("filters.previousMonth")}
              onClick={() => handleStep(-1)}
              className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--t1-popover-row-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setSubView((prev) => (prev === "months" ? "days" : "months"))}
              className="erp-type-navigation-label inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-[var(--radius-pill)] px-2.5 font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--t1-popover-row-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <span>
                {subView === "months" ? viewYear : `${longMonths[viewMonth] ?? ""} ${viewYear}`}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-3.5 shrink-0 opacity-65 transition-transform duration-[var(--motion-fast)]",
                  subView === "months" && "rotate-180",
                )}
              />
            </button>
            <button
              type="button"
              aria-label={t("filters.nextMonth")}
              onClick={() => handleStep(1)}
              className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--t1-popover-row-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
            </button>
          </div>

          {subView === "months" ? (
            <div className="grid grid-cols-3 gap-1.5 py-1">
              {shortMonths.map((monthLabel, idx) => (
                <button
                  key={monthLabel}
                  type="button"
                  onClick={() => {
                    setViewMonth(idx);
                    setSubView("days");
                  }}
                  className={cn(
                    "erp-type-navigation-label min-h-[2.25rem] cursor-pointer rounded-[var(--radius-md)] border px-1 py-1 font-semibold whitespace-normal transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
                    idx === viewMonth
                      ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
                      : "border-transparent text-[var(--text-primary)] hover:bg-[var(--t1-popover-row-hover)]",
                  )}
                >
                  {monthLabel}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="erp-type-caption grid grid-cols-7 py-0.5 text-center font-semibold text-[var(--text-muted)]">
                {weekdays.map((wd) => (
                  <span key={wd}>{wd}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5">
                {grid.map((cell) => {
                  const isStart = Boolean(lo && cell.iso === lo);
                  const isEnd = Boolean(hi && cell.iso === hi);
                  const isSelected = isStart || isEnd;
                  const inRange =
                    mode === "range" && Boolean(lo && hi && cell.iso > lo && cell.iso < hi);
                  const hasBand = mode === "range" && Boolean(lo && hi && lo !== hi);
                  const isToday = cell.iso === todayIso;

                  return (
                    <div
                      key={cell.iso}
                      className={cn(
                        "erp-dp-cell relative flex h-9 items-center justify-center",
                        inRange && "erp-dp-in-range",
                        hasBand && isStart && "erp-dp-range-start",
                        hasBand && isEnd && "erp-dp-range-end",
                      )}
                    >
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleDayClick(cell.iso, isKeyboardClick(event));
                        }}
                        onMouseEnter={() => {
                          if (mode === "range" && fromDate && !toDate) {
                            setHoverIso(cell.iso);
                          }
                        }}
                        className={cn(
                          "erp-type-table-cell relative z-10 flex size-8 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-transparent font-medium transition-[background-color,color,transform] duration-[var(--motion-micro)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]",
                          cell.isOutside && !isSelected && "text-[var(--text-muted)] opacity-45",
                          !isSelected &&
                            !cell.isOutside &&
                            "text-[var(--text-primary)] hover:bg-[var(--t1-popover-row-hover)]",
                          isToday &&
                            !isSelected &&
                            "border-[var(--accent-soft-border)] font-bold text-[var(--accent-interactive)]",
                          isSelected &&
                            "bg-[var(--accent-primary)] font-bold text-[var(--accent-primary-ink)] shadow-[inset_0_1px_0_rgb(255_255_255/0.28)]",
                        )}
                      >
                        {cell.day}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
            <span className="erp-type-caption truncate font-semibold text-[var(--text-muted)]">
              {isoReadout}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {mode === "single" ? (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectSingle?.(todayIso);
                    onClose(isKeyboardClick(event));
                  }}
                  className="erp-type-label min-h-7 cursor-pointer rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  {t("common.today")}
                </button>
              ) : null}
              {clearable ? (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (mode === "range") {
                      onSelectRange?.({ fromDate: "", toDate: "" });
                    } else {
                      onSelectSingle?.("");
                    }
                    onClose(isKeyboardClick(event));
                  }}
                  className="erp-type-label min-h-7 cursor-pointer rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  {t("filters.clear")}
                </button>
              ) : null}
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(isKeyboardClick(event));
                }}
                className="erp-type-label min-h-7 cursor-pointer rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-2.5 py-0.5 text-[var(--accent-primary-ink)] transition-colors hover:bg-[var(--accent-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                {t("actions.done")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    portalHost,
  );
}

export interface GlassDateRangePickerProps {
  readonly id?: string;
  readonly fromDate: string;
  readonly toDate: string;
  readonly onChange: (range: { readonly fromDate: string; readonly toDate: string }) => void;
  readonly placeholder?: string;
  readonly ariaLabel?: string;
  readonly disabled?: boolean;
  readonly variant?: "pill" | "field";
  readonly align?: GlassPopupAlign;
  readonly className?: string;
  readonly testId?: string;
}

/**
 * Liquid Glass v3.4 single-pill Date Range Picker (`YYYY-MM-DD`).
 * Replaces paired native `<input type="date">` boxes across toolbars and statements with one
 * capsule pill, 1-tap ERP presets, clickable Month/Year jump, and a Quick-tempo frosted calendar.
 */
export function GlassDateRangePicker({
  id,
  fromDate,
  toDate,
  onChange,
  placeholder,
  ariaLabel,
  disabled = false,
  variant = "pill",
  align = "start",
  className,
  testId,
}: GlassDateRangePickerProps) {
  const { locale, t } = useI18n();
  const displayLocale: DateDisplayLocale = locale === "MY" ? "MY" : "EN";
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const isActive = Boolean(fromDate || toDate);
  const resolvedPlaceholder = placeholder ?? t("dashboard.dateRangeAriaLabel");
  const resolvedAriaLabel = ariaLabel ?? t("dashboard.dateRangeAriaLabel");
  const displayLabel = formatDisplayDateRange(fromDate, toDate, displayLocale, resolvedPlaceholder);

  const handleClose = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, []);

  return (
    <span
      ref={wrapperRef}
      data-active={isActive ? "true" : "false"}
      className={cn(
        "erp-picker-trigger erp-input-tactile inline-flex max-w-full min-w-0 items-center border transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-micro)] ease-[var(--ease-standard)]",
        variant === "pill"
          ? cn(
              "min-h-[max(var(--control-height-md),var(--target-size))] rounded-[var(--radius-pill)]",
              isActive
                ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:border-[var(--border-default)]/70",
            )
          : "min-h-[max(var(--control-height-lg),var(--target-size))] w-full rounded-[var(--radius-control-web)] border-[var(--border-default)] bg-[var(--bg-input)] text-[var(--text-primary)] hover:border-[var(--text-muted)]",
        open && "border-[var(--accent-interactive)]",
        disabled && "opacity-50",
        className,
      )}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={resolvedAriaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid={testId}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          "erp-picker-btn inline-flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-[inherit] bg-transparent py-1 ps-3 pe-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed",
          variant === "pill" ? "erp-type-label" : "erp-type-body justify-between",
          isActive && variant === "pill" ? "font-semibold" : "font-medium",
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <Calendar
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0",
              isActive && variant === "pill"
                ? "text-[var(--accent-interactive)]"
                : "text-[var(--text-muted)]",
            )}
          />
          <span
            className={cn(
              "truncate tabular-nums",
              !isActive && variant === "field" && "text-[var(--text-muted)]",
            )}
          >
            {displayLabel}
          </span>
        </span>
        {!isActive ? (
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0 opacity-70 transition-transform duration-[var(--motion-fast)]",
              open && "rotate-180",
            )}
          />
        ) : null}
      </button>

      {isActive && !disabled ? (
        <button
          type="button"
          aria-label={t("filters.clearDates")}
          onClick={(event) => {
            event.stopPropagation();
            onChange({ fromDate: "", toDate: "" });
            setOpen(false);
          }}
          className="erp-compact-hit me-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-circle)] text-current opacity-75 transition-colors hover:bg-[var(--t1-popover-row-hover)] hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <X className="size-3.5 shrink-0" aria-hidden="true" />
        </button>
      ) : null}

      <GlassCalendarPopover
        mode="range"
        open={open}
        anchorRef={wrapperRef}
        fromDate={fromDate}
        toDate={toDate}
        onSelectRange={onChange}
        align={align}
        onClose={handleClose}
        dialogLabel={resolvedAriaLabel}
      />
    </span>
  );
}

export interface GlassDatePickerProps {
  readonly id?: string;
  readonly name?: string;
  readonly value: string;
  readonly onChange: (nextIso: string) => void;
  readonly placeholder?: string;
  readonly prefixLabel?: string;
  readonly ariaLabel?: string;
  readonly variant?: "field" | "pill";
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly clearable?: boolean;
  readonly invalid?: boolean;
  readonly helperText?: ReactNode;
  readonly errorText?: ReactNode;
  readonly align?: GlassPopupAlign;
  readonly className?: string;
  readonly wrapperClassName?: string;
  readonly testId?: string;
}

/**
 * Liquid Glass v3.4 Single-Date Picker (`YYYY-MM-DD`) supporting both ERP form fields
 * (`variant="field"`, matching `<Select>` & `<Input>`) and compact toolbar pills (`variant="pill"`).
 */
export function GlassDatePicker({
  id,
  name,
  value,
  onChange,
  placeholder,
  prefixLabel,
  ariaLabel,
  variant = "field",
  required = false,
  disabled = false,
  clearable = !required,
  invalid,
  helperText,
  errorText,
  align = "start",
  className,
  wrapperClassName,
  testId,
}: GlassDatePickerProps) {
  const { locale, t } = useI18n();
  const displayLocale: DateDisplayLocale = locale === "MY" ? "MY" : "EN";
  const generatedId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const { hasError, hasMessage, isInvalid, messageId, describedBy, messageContent } =
    resolveFieldAccessibility({
      id,
      generatedId,
      helperText,
      errorText,
      invalid,
    });

  const isActive = Boolean(value);
  const resolvedPlaceholder = placeholder ?? t("filters.pickDate");
  const resolvedAriaLabel = ariaLabel ?? t("filters.pickDate");
  const formatted = formatDisplayDate(value, displayLocale);
  const displayText = formatted
    ? prefixLabel
      ? `${prefixLabel} ${formatted}`
      : formatted
    : resolvedPlaceholder;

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
        variant === "pill" ? "inline-flex max-w-full flex-col gap-1.5" : "flex w-full flex-col gap-1.5",
        wrapperClassName,
      )}
    >
      {name ? <input type="hidden" name={name} value={value} required={required} /> : null}
      {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props -- Date picker field trigger exposes form validation state via aria-invalid (.erp-input-tactile[aria-invalid="true"]). */}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={describedBy}
        aria-invalid={isInvalid || undefined}
        data-invalid={isInvalid ? "true" : undefined}
        data-testid={testId}
        data-active={isActive ? "true" : "false"}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          "erp-picker-trigger erp-picker-btn erp-input-tactile inline-flex max-w-full min-w-0 cursor-pointer items-center justify-between gap-2 border transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-micro)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] aria-[invalid=true]:border-[var(--status-danger-fg)] disabled:cursor-not-allowed disabled:opacity-50",
          variant === "pill"
            ? cn(
                "erp-type-label min-h-[max(var(--control-height-md),var(--target-size))] rounded-[var(--radius-pill)] py-1 ps-3 pe-2.5 whitespace-nowrap",
                isActive
                  ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-input)] font-medium text-[var(--text-primary)] hover:border-[var(--border-default)]/70",
              )
            : "erp-type-body min-h-[max(var(--control-height-lg),var(--target-size))] w-full rounded-[var(--radius-control-web)] border-[var(--border-default)] bg-[var(--bg-input)] ps-3 pe-2.5 py-1 text-[var(--text-primary)] hover:border-[var(--text-muted)] data-[invalid=true]:border-[var(--status-danger-fg)]",
          open && !isInvalid && "border-[var(--accent-interactive)]",
          className,
        )}
      >
        <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
          <Calendar
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0",
              variant === "pill" && isActive
                ? "text-[var(--accent-interactive)]"
                : "text-[var(--text-muted)]",
            )}
          />
          <span className={cn("truncate tabular-nums", !isActive && "text-[var(--text-muted)]")}>
            {displayText}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 opacity-70 transition-transform duration-[var(--motion-fast)]",
            open && "rotate-180",
          )}
        />
      </button>

      <GlassCalendarPopover
        mode="single"
        open={open}
        anchorRef={triggerRef}
        valueSingle={value}
        onSelectSingle={onChange}
        clearable={clearable}
        align={align}
        onClose={handleClose}
        dialogLabel={resolvedAriaLabel}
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
