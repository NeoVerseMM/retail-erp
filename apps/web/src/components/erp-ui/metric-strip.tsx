import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type MetricStripTone =
  "neutral" | "accent" | "success" | "warning" | "danger" | "loyalty" | "teal";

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

const TONE_VALUE_CLASSES: Record<MetricStripTone, string> = {
  neutral: "text-[var(--text-primary)]",
  accent: "text-[var(--text-primary)]",
  success: "text-[var(--status-success-fg)]",
  warning: "text-[var(--status-warning-fg)]",
  danger: "text-[var(--status-danger-fg)]",
  loyalty: "text-[var(--text-primary)]",
  teal: "text-[var(--text-primary)]",
};

const TONE_ICON_CLASSES: Record<MetricStripTone, string> = {
  neutral: "text-[var(--text-muted)]",
  accent:
    "inline-flex size-6 items-center justify-center rounded-[7px] bg-[color-mix(in_oklab,var(--icon-signal-info)_14%,transparent)] text-[var(--icon-signal-info)]",
  success:
    "inline-flex size-6 items-center justify-center rounded-[7px] bg-[color-mix(in_oklab,var(--icon-signal-success)_14%,transparent)] text-[var(--icon-signal-success)]",
  warning:
    "inline-flex size-6 items-center justify-center rounded-[7px] bg-[color-mix(in_oklab,var(--icon-signal-warning)_15%,transparent)] text-[var(--icon-signal-warning)]",
  danger:
    "inline-flex size-6 items-center justify-center rounded-[7px] bg-[color-mix(in_oklab,var(--icon-signal-danger)_13%,transparent)] text-[var(--icon-signal-danger)]",
  loyalty:
    "inline-flex size-6 items-center justify-center rounded-[7px] bg-[color-mix(in_oklab,var(--icon-signal-purple)_14%,transparent)] text-[var(--icon-signal-purple)]",
  teal: "inline-flex size-6 items-center justify-center rounded-[7px] bg-[color-mix(in_oklab,var(--icon-signal-teal)_14%,transparent)] text-[var(--icon-signal-teal)]",
};

const TONE_DOT_CLASSES: Record<MetricStripTone, string> = {
  neutral: "",
  accent: "bg-[var(--icon-signal-info)]",
  success: "bg-[var(--icon-signal-success)]",
  warning: "bg-[var(--icon-signal-warning)]",
  danger: "bg-[var(--icon-signal-danger)]",
  loyalty: "bg-[var(--icon-signal-purple)]",
  teal: "bg-[var(--icon-signal-teal)]",
};

function MetricCellBody({
  item,
  interactive,
}: {
  readonly item: MetricStripItem;
  readonly interactive: boolean;
}) {
  const tone = item.tone ?? "neutral";
  const showStatusDot = !item.icon && (tone === "warning" || tone === "danger");

  return (
    <div className="min-w-0 space-y-1">
      <div className="flex min-w-0 items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {showStatusDot ? (
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 shrink-0 rounded-[var(--radius-pill)]",
                TONE_DOT_CLASSES[tone],
              )}
            />
          ) : null}
          <p className="erp-type-label line-clamp-2 break-words font-medium text-[var(--text-secondary)]">
            {item.label}
          </p>
        </div>
        {item.icon ? (
          <span
            className={cn("shrink-0 [&>svg]:size-3.5", TONE_ICON_CLASSES[tone])}
            aria-hidden="true"
          >
            {item.icon}
          </span>
        ) : interactive ? (
          <ArrowUpRight
            className="size-3.5 shrink-0 text-[var(--text-muted)] opacity-0 transition-opacity duration-[var(--motion-fast)] group-hover:opacity-100 motion-reduce:transition-none"
            aria-hidden="true"
          />
        ) : null}
      </div>
      <div
        className={cn(
          "erp-metric-value flex min-w-0 items-baseline gap-1 tracking-tight",
          TONE_VALUE_CLASSES[tone],
        )}
      >
        <span className="min-w-0">{item.value}</span>
      </div>
      {item.detail ? (
        <div
          className={cn(
            "erp-type-caption min-w-0 text-[var(--text-muted)]",
            typeof item.detail === "string" ? "line-clamp-2 break-words" : undefined,
          )}
        >
          {item.detail}
        </div>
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
      <div className={cn("grid gap-px bg-[var(--border-subtle)]", columnsClassName)}>
        {items.map((item, idx) => {
          const interactive = Boolean(item.href || item.onClick);
          const cellClass = cn(
            "erp-metric-cell @container/metric group min-w-0 px-2.5 py-2 text-left transition-colors duration-[var(--motion-fast)] motion-reduce:transition-none sm:px-3.5 sm:py-2.5",
            item.active
              ? "bg-[var(--bg-surface-muted)]"
              : interactive
                ? "bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]/60"
                : "bg-[var(--bg-surface)]",
          );

          if (item.href) {
            return (
              <Link
                key={item.id ?? `${item.label}-${idx}`}
                href={item.href}
                data-testid={item.testId}
                className={cellClass}
              >
                <MetricCellBody item={item} interactive />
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
                <MetricCellBody item={item} interactive />
              </button>
            );
          }

          return (
            <div
              key={item.id ?? `${item.label}-${idx}`}
              data-testid={item.testId}
              className={cellClass}
            >
              <MetricCellBody item={item} interactive={false} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
