import Link from "next/link";
import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle } from "lucide-react";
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

const TONE_VALUE_CLASSES: Record<MetricStripTone, string> = {
  neutral: "text-[var(--text-primary)]",
  accent: "text-[var(--text-primary)]",
  success: "text-[var(--status-success-fg)]",
  warning: "text-[var(--status-warning-fg)]",
  danger: "text-[var(--status-danger-fg)]",
};

function MetricCellBody({ item }: { readonly item: MetricStripItem }) {
  const tone = item.tone ?? "neutral";
  const showToneIcon = tone === "warning" || tone === "danger";

  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex min-w-0 items-center justify-between gap-1.5">
        <p className="truncate text-[11px] leading-tight font-medium text-[var(--text-muted)]">
          {item.label}
        </p>
        {item.icon ? (
          <span className="shrink-0 text-[var(--text-muted)] [&>svg]:size-3.5" aria-hidden="true">
            {item.icon}
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "erp-metric-value flex items-center gap-1 tracking-tight",
          TONE_VALUE_CLASSES[tone],
        )}
      >
        {showToneIcon ? (
          tone === "danger" ? (
            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
          )
        ) : null}
        <span className="min-w-0">{item.value}</span>
      </p>
      {item.detail ? (
        <p className="truncate text-[11px] leading-tight text-[var(--text-secondary)]">
          {item.detail}
        </p>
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
          const cellClass = cn(
            "erp-metric-cell min-w-0 px-2.5 py-1.5 text-left transition-colors sm:px-3 sm:py-2",
            item.active
              ? "bg-[var(--bg-surface-muted)]"
              : item.href || item.onClick
                ? "bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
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
