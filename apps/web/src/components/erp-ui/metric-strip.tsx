import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type MetricStripTone = "neutral" | "accent" | "success" | "warning" | "danger";

export interface MetricStripItem {
  readonly id?: string;
  readonly label: string;
  readonly value: ReactNode;
  readonly detail?: ReactNode;
  readonly tone?: MetricStripTone;
  readonly icon?: ReactNode;
  readonly href?: string;
  readonly onClick?: () => void;
  readonly active?: boolean;
  readonly testId?: string;
}

interface MetricStripProps {
  readonly items: readonly MetricStripItem[];
  readonly columnsClassName?: string;
  readonly className?: string;
  readonly ariaLabel?: string;
  readonly bare?: boolean;
}

const TONE_INDICATOR_CLASSES: Record<MetricStripTone, string> = {
  neutral: "bg-[var(--border-default)]",
  accent: "bg-[var(--accent-interactive)]",
  success: "bg-[var(--status-success-fg)]",
  warning: "bg-[var(--status-warning-fg)]",
  danger: "bg-[var(--status-danger-fg)]",
};

const TONE_VALUE_CLASSES: Record<MetricStripTone, string> = {
  neutral: "text-[var(--text-primary)]",
  accent: "text-[var(--text-primary)]",
  success: "text-[var(--status-success-fg)]",
  warning: "text-[var(--status-warning-fg)]",
  danger: "text-[var(--status-danger-fg)]",
};

function MetricCellBody({ item }: { readonly item: MetricStripItem }) {
  const tone = item.tone ?? "neutral";
  const showIndicator = tone !== "neutral" || item.active;

  return (
    <div className="relative flex min-w-0 items-start justify-between gap-2">
      {showIndicator ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-y-0.5 -start-3.5 w-[3px] rounded-[var(--radius-pill)]",
            TONE_INDICATOR_CLASSES[item.active && tone === "neutral" ? "accent" : tone],
          )}
        />
      ) : null}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="truncate text-[11px] font-medium text-[var(--text-muted)]">{item.label}</p>
        <p
          className={cn(
            "truncate text-base font-semibold tracking-tight tabular-nums sm:text-lg",
            TONE_VALUE_CLASSES[tone],
          )}
        >
          {item.value}
        </p>
        {item.detail ? (
          <p className="truncate text-[11px] text-[var(--text-secondary)]">{item.detail}</p>
        ) : null}
      </div>
      {item.icon ? (
        <span className="mt-0.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true">
          {item.icon}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Unified hairline-divided operational summary band avoiding repetitive
 * grids of separate bordered boxes while surfacing status counts and totals cleanly.
 */
export function MetricStrip({
  items,
  columnsClassName = "grid-cols-2 lg:grid-cols-4",
  className,
  ariaLabel,
  bare = false,
}: MetricStripProps) {
  return (
    <section
      aria-label={ariaLabel}
      className={cn(
        bare
          ? "min-w-0 overflow-hidden text-[var(--text-primary)]"
          : "erp-surface-card min-w-0 overflow-hidden rounded-[var(--radius-card)] text-[var(--text-primary)]",
        className,
      )}
    >
      <div
        className={cn(
          "grid divide-y divide-[var(--border-subtle)] sm:divide-x sm:divide-y-0",
          columnsClassName,
        )}
      >
        {items.map((item, idx) => {
          const cellClass = cn(
            "min-w-0 px-3.5 py-2.5 text-left transition-colors",
            item.active
              ? "bg-[var(--bg-surface-muted)]"
              : item.href || item.onClick
                ? "hover:bg-[var(--bg-surface-muted)]"
                : "",
          );

          if (item.href) {
            return (
              <Link
                key={item.id ?? `${item.label}-${idx}`}
                href={item.href}
                data-testid={item.testId}
                className={cellClass}
              >
                <MetricCellBody item={item} />
              </Link>
            );
          }

          if (item.onClick) {
            return (
              <button
                key={item.id ?? `${item.label}-${idx}`}
                type="button"
                data-testid={item.testId}
                aria-pressed={item.active}
                onClick={item.onClick}
                className={cellClass}
              >
                <MetricCellBody item={item} />
              </button>
            );
          }

          return (
            <div
              key={item.id ?? `${item.label}-${idx}`}
              data-testid={item.testId}
              className={cellClass}
            >
              <MetricCellBody item={item} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
