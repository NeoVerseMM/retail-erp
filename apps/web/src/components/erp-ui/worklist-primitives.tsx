"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { cn } from "@/lib/utils";

/* ============================================================================
 * 1. WorklistTabs — Shopify Polaris / Stripe style underline worklist tab bar
 * ============================================================================ */

export interface WorklistTabItem<T extends string = string> {
  readonly id: T;
  readonly label: string;
  readonly count?: number | string;
  readonly icon?: ReactNode;
  readonly testId?: string;
  readonly tabId?: string;
  readonly controls?: string;
  readonly tabRef?: Ref<HTMLButtonElement>;
}

export interface WorklistTabsProps<T extends string = string> {
  readonly tabs: ReadonlyArray<WorklistTabItem<T>>;
  readonly activeId: T;
  readonly onChange: (id: T) => void;
  readonly ariaLabel: string;
  readonly scrollable?: boolean;
  readonly trailing?: ReactNode;
  readonly className?: string;
}

export function WorklistTabs<T extends string = string>({
  tabs,
  activeId,
  onChange,
  ariaLabel,
  scrollable = false,
  trailing,
  className,
}: WorklistTabsProps<T>) {
  const tablistRef = useRef<HTMLDivElement>(null);
  const hasMeasuredRef = useRef(false);
  const [indicator, setIndicator] = useState<{
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly animate: boolean;
  } | null>(null);

  const syncIndicator = useCallback((shouldAnimate: boolean) => {
    const tablist = tablistRef.current;
    if (!tablist) {
      return;
    }
    const activeTab = tablist.querySelector<HTMLButtonElement>(
      'button[role="tab"][aria-selected="true"]',
    );
    if (!activeTab || activeTab.offsetWidth <= 0) {
      setIndicator(null);
      return;
    }
    setIndicator({
      x: activeTab.offsetLeft,
      y: activeTab.offsetTop + activeTab.offsetHeight - 2,
      w: activeTab.offsetWidth,
      animate: shouldAnimate,
    });
    hasMeasuredRef.current = true;
  }, []);

  useLayoutEffect(() => {
    syncIndicator(hasMeasuredRef.current);
    if (scrollable) {
      const activeTab = tablistRef.current?.querySelector<HTMLButtonElement>(
        'button[role="tab"][aria-selected="true"]',
      );
      if (activeTab && typeof activeTab.scrollIntoView === "function") {
        activeTab.scrollIntoView({ behavior: "auto", block: "nearest", inline: "nearest" });
      }
    }
  }, [activeId, scrollable, syncIndicator, tabs]);

  useEffect(() => {
    const tablist = tablistRef.current;
    if (!tablist || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      syncIndicator(false);
    });
    observer.observe(tablist);
    for (const btn of Array.from(tablist.querySelectorAll('button[role="tab"]'))) {
      observer.observe(btn);
    }
    return () => observer.disconnect();
  }, [syncIndicator, tabs]);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (tabs.length === 0) {
      return;
    }
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex !== null) {
      const target = tabs[nextIndex];
      if (target) {
        event.preventDefault();
        onChange(target.id);
      }
    }
  }

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3",
        className,
      )}
    >
      <div
        ref={tablistRef}
        role="tablist"
        aria-label={ariaLabel}
        className={cn(
          "relative flex min-w-0 items-center gap-x-3.5",
          scrollable
            ? "max-w-full flex-1 flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : "flex-wrap gap-y-0.5",
        )}
      >
        {indicator ? (
          <span
            aria-hidden="true"
            style={{
              width: `${indicator.w}px`,
              transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0)`,
            }}
            className={cn(
              "pointer-events-none absolute top-0 left-0 h-[2px] rounded-[var(--radius-pill)] bg-[var(--accent-interactive)]",
              indicator.animate &&
                "transition-[transform,width] duration-[var(--motion-normal)] ease-[var(--ease-standard)]",
            )}
          />
        ) : null}
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeId;
          return (
            <button
              key={tab.id}
              ref={tab.tabRef}
              id={tab.tabId}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={tab.controls}
              tabIndex={isActive ? 0 : -1}
              data-testid={tab.testId}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                "erp-type-navigation-label relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 py-1.5 whitespace-nowrap transition-[color,transform,scale] duration-[var(--motion-fast)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
                isActive
                  ? cn(
                      "font-semibold text-[var(--text-primary)]",
                      !indicator &&
                        "after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-[var(--radius-pill)] after:bg-[var(--accent-interactive)]",
                    )
                  : "font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              {tab.icon ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex shrink-0 items-center [&>svg]:size-3.5 [&>svg]:shrink-0",
                    isActive ? "text-[var(--accent-interactive)]" : "text-[var(--text-muted)]",
                  )}
                >
                  {tab.icon}
                </span>
              ) : null}
              <span>{tab.label}</span>
              {tab.count !== undefined ? (
                <span
                  className={cn(
                    "erp-type-caption rounded-[var(--radius-pill)] px-1.5 py-px font-medium tabular-nums",
                    isActive
                      ? "bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
                      : "bg-[var(--bg-surface-muted)] text-[var(--text-muted)]",
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {trailing ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 py-1.5">{trailing}</div>
      ) : null}
    </div>
  );
}

/* ============================================================================
 * 2. ContextRail — Compact single-row ledger summary rail (replaces KPI walls)
 * ============================================================================ */

export type ContextRailTone = "neutral" | "success" | "warning" | "danger";

export interface ContextRailItem {
  readonly id: string;
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly tone?: ContextRailTone;
  readonly onClick?: () => void;
  readonly active?: boolean;
  readonly testId?: string;
}

export interface ContextRailProps {
  readonly items: ReadonlyArray<ContextRailItem>;
  readonly trailing?: ReactNode;
  readonly ariaLabel?: string;
  readonly testId?: string;
  readonly className?: string;
}

const RAIL_VALUE_TONE_CLASSES: Record<ContextRailTone, string> = {
  neutral: "text-[var(--text-primary)]",
  success: "text-[var(--status-success-fg)]",
  warning: "text-[var(--status-warning-fg)]",
  danger: "text-[var(--status-danger-fg)]",
};

export function ContextRail({ items, trailing, ariaLabel, testId, className }: ContextRailProps) {
  return (
    <section
      aria-label={ariaLabel}
      data-testid={testId}
      className={cn(
        "erp-surface-card flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-[var(--radius-card)] px-3 py-2",
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
        {items.map((item, idx) => {
          const tone = item.tone ?? "neutral";
          const content = (
            <div className="min-w-0">
              <p className="erp-type-label font-medium text-[var(--text-secondary)]">
                {item.label}
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className={cn("erp-type-financial-amount", RAIL_VALUE_TONE_CLASSES[tone])}>
                  {item.value}
                </span>
                {item.hint ? (
                  <span className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                    {item.hint}
                  </span>
                ) : null}
              </div>
            </div>
          );

          return (
            <div key={item.id} className="flex min-w-0 items-center gap-4">
              {idx > 0 ? (
                <span
                  aria-hidden="true"
                  className="hidden h-6 w-px shrink-0 bg-[var(--border-subtle)] sm:inline-block"
                />
              ) : null}
              {item.onClick ? (
                <button
                  type="button"
                  onClick={item.onClick}
                  aria-pressed={item.active}
                  data-testid={item.testId}
                  className={cn(
                    "min-w-0 cursor-pointer rounded-[var(--radius-control-web)] px-1.5 py-0.5 text-left transition-[background-color,transform,scale] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[var(--bg-surface-muted)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
                    item.active ? "bg-[var(--bg-surface-muted)]" : "",
                  )}
                >
                  {content}
                </button>
              ) : (
                <div data-testid={item.testId} className="min-w-0">
                  {content}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {trailing ? (
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{trailing}</div>
      ) : null}
    </section>
  );
}

/* ============================================================================
 * 3. ExceptionBanner — Single-line actionable strip (replaces stacked aging walls)
 * ============================================================================ */

export interface ExceptionBannerProps {
  readonly tone: "warning" | "danger" | "info";
  readonly title: ReactNode;
  readonly detail?: ReactNode;
  readonly action?: ReactNode;
  readonly testId?: string;
  readonly className?: string;
}

const BANNER_SURFACE_CLASSES: Record<ExceptionBannerProps["tone"], string> = {
  warning:
    "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--text-primary)]",
  danger:
    "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--text-primary)]",
  info: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--text-primary)]",
};

const BANNER_GLYPH_CLASSES: Record<ExceptionBannerProps["tone"], string> = {
  warning: "text-[var(--status-warning-fg)]",
  danger: "text-[var(--status-danger-fg)]",
  info: "text-[var(--status-info-fg)]",
};

function ExceptionGlyph({ tone }: { readonly tone: ExceptionBannerProps["tone"] }) {
  const colorClass = BANNER_GLYPH_CLASSES[tone];
  if (tone === "danger") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
        className={cn("mt-0.5 size-4 shrink-0", colorClass)}
      >
        <path
          fillRule="evenodd"
          d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm-2.22 4.22a.75.75 0 0 1 1.06 0L8 6.94l1.16-1.22a.75.75 0 1 1 1.06 1.06L9.06 8l1.16 1.22a.75.75 0 1 1-1.06 1.06L8 9.06l-1.16 1.22a.75.75 0 1 1-1.06-1.06L6.94 8 5.78 6.78a.75.75 0 0 1 0-1.06Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (tone === "info") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
        className={cn("mt-0.5 size-4 shrink-0", colorClass)}
      >
        <path
          fillRule="evenodd"
          d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm0 3.25a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8ZM7.25 7.5a.75.75 0 0 1 1.5 0v3.25a.75.75 0 0 1-1.5 0V7.5Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      className={cn("mt-0.5 size-4 shrink-0", colorClass)}
    >
      <path
        fillRule="evenodd"
        d="M6.7 2.65c.58-1 2.02-1 2.6 0l5.02 8.7c.58 1-.14 2.25-1.3 2.25H2.98c-1.16 0-1.88-1.25-1.3-2.25l5.02-8.7ZM8 5.25a.75.75 0 0 1 .75.75v2.75a.75.75 0 0 1-1.5 0V6A.75.75 0 0 1 8 5.25Zm0 6.5a.85.85 0 1 0 0-1.7.85.85 0 0 0 0 1.7Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function ExceptionBanner({
  tone,
  title,
  detail,
  action,
  testId,
  className,
}: ExceptionBannerProps) {
  return (
    <div
      role="status"
      data-testid={testId}
      className={cn(
        "erp-enter-subtle flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 rounded-[var(--radius-card)] border px-3 py-1.5",
        BANNER_SURFACE_CLASSES[tone],
        className,
      )}
    >
      <div className="flex min-w-[min(100%,15rem)] basis-60 flex-1 items-start gap-2.5">
        <ExceptionGlyph tone={tone} />
        <p className="erp-type-body min-w-0 text-[var(--text-primary)]">
          <strong className="font-semibold">{title}</strong>
          {detail ? <span className="text-[var(--text-secondary)]"> · {detail}</span> : null}
        </p>
      </div>
      {action ? (
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">{action}</div>
      ) : null}
    </div>
  );
}
