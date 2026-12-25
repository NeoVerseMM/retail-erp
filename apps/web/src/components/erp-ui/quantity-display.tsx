"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { DEFAULT_QUANTITY_DISPLAY_SCALE } from "@/lib/money";
import { cn } from "@/lib/utils";
import { buildQuantityDisplayModel, type QuantityDisplayModel } from "./quantity-display-helpers";

export { buildQuantityDisplayModel, type QuantityDisplayModel };

export interface QuantityDisplayProps {
  readonly value: string;
  readonly scale?: number;
  readonly unitCode?: string;
  readonly showPositiveSign?: boolean;
  readonly className?: string;
}

export function QuantityDisplay({
  value,
  scale = DEFAULT_QUANTITY_DISPLAY_SCALE,
  unitCode,
  showPositiveSign = false,
  className,
}: QuantityDisplayProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const popoverId = useId();
  const model = buildQuantityDisplayModel(value, scale, unitCode, showPositiveSign);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleOutside(event: MouseEvent): void {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  if (!model.hasExtraPrecision) {
    return <span className={cn("font-sans tabular-nums", className)}>{model.displayText}</span>;
  }

  return (
    <span
      ref={containerRef}
      className={cn("relative inline-flex items-center gap-1 font-sans tabular-nums", className)}
    >
      <span>{model.displayText}</span>
      <button
        type="button"
        aria-label={`${t("common.inspectFullPrecision")}: ${model.exactText}`}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        title={`${t("common.exactStoredValue")}: ${model.exactText}`}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="erp-compact-hit erp-type-label inline-flex min-h-[1.25rem] min-w-[1.25rem] items-center justify-center rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-1 py-0.5 leading-snug text-[var(--accent-interactive)] transition-colors duration-[var(--motion-fast)] hover:border-[var(--accent-interactive)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      >
        ≈
      </button>
      {open ? (
        <span
          id={popoverId}
          role="status"
          onClick={(event) => event.stopPropagation()}
          className="erp-type-caption absolute right-0 top-full z-30 mt-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left whitespace-nowrap text-[var(--text-primary)] shadow-md"
        >
          <span className="text-[var(--text-muted)]">{t("common.exactStoredValue")}: </span>
          <span className="font-sans font-semibold tabular-nums">{model.exactText}</span>
        </span>
      ) : null}
    </span>
  );
}
