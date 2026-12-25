"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GlassSurface } from "@/components/liquid-glass";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly testId?: string;
}

export interface SegmentedControlProps<T extends string> {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly ariaLabel: string;
  readonly size?: "sm" | "md";
  readonly className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hasMeasuredRef = useRef(false);
  const [gliding, setGliding] = useState(false);
  const [animateThumb, setAnimateThumb] = useState(false);

  const syncThumb = useCallback((shouldAnimate: boolean) => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const activeButton = container.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!activeButton || activeButton.offsetWidth <= 0) {
      setGliding(false);
      return;
    }
    container.style.setProperty("--seg-x", `${activeButton.offsetLeft}px`);
    container.style.setProperty("--seg-w", `${activeButton.offsetWidth}px`);
    setGliding(true);
    if (shouldAnimate) {
      setAnimateThumb(true);
    }
    hasMeasuredRef.current = true;
  }, []);

  useLayoutEffect(() => {
    syncThumb(hasMeasuredRef.current);
  }, [options, size, syncThumb, value]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      syncThumb(false);
    });
    observer.observe(container);
    for (const child of Array.from(container.querySelectorAll("button"))) {
      observer.observe(child);
    }
    return () => observer.disconnect();
  }, [options, syncThumb]);

  const sizeClass =
    size === "sm"
      ? "erp-type-caption min-h-[max(var(--control-height-sm),var(--target-size))] px-2.5 py-1"
      : "erp-type-navigation-label min-h-[max(var(--control-height-md),var(--target-size))] px-3 py-1.5";

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel}
      data-gliding={gliding ? "true" : undefined}
      data-animate={animateThumb ? "true" : undefined}
      data-seg-size={size}
      className={cn("erp-segmented max-w-full shrink-0", className)}
    >
      {gliding ? (
        <span aria-hidden="true" className="erp-segmented-thumb erp-lg-host">
          <GlassSurface kind="lens" />
        </span>
      ) : null}
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            data-testid={option.testId}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex cursor-pointer items-center justify-center rounded-[var(--radius-pill)] transition-[background-color,color,transform,scale] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
              sizeClass,
              myanmarScriptClassName(option.label),
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
