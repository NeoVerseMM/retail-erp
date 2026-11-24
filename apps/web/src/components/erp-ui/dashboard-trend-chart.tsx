"use client";

import { useState } from "react";
import { toDecimal } from "@retail-erp/shared-utils";
import { formatMoneyDisplay } from "@/lib/money";

export interface TrendPoint {
  readonly date: string;
  readonly netSales: string;
  readonly collectedPayments?: string;
  readonly expenses?: string;
}

interface DashboardTrendChartProps {
  readonly data: readonly TrendPoint[];
  readonly currency: string;
  readonly scale: number;
  readonly title: string;
  readonly emptyLabel: string;
  readonly salesLabel: string;
  readonly collectionsLabel?: string;
  readonly expensesLabel: string;
}

function barHeightPercent(valueStr: string, maxDec: ReturnType<typeof toDecimal>): string {
  try {
    if (!maxDec.gt(0)) {
      return "0";
    }
    const val = toDecimal(valueStr);
    if (val.lte(0)) {
      return "0";
    }
    const pct = val.div(maxDec).mul(100).toDecimalPlaces(1);
    if (pct.gte(100)) {
      return "100";
    }
    return pct.gt(2) ? pct.toFixed(1) : "2";
  } catch {
    return "0";
  }
}

function getAxisTickIndices(count: number): readonly number[] {
  if (count <= 0) {
    return [];
  }
  if (count <= 10) {
    return Array.from({ length: count }, (_, idx) => idx);
  }
  const segments = 5;
  const indices = new Set<number>([0]);
  for (let step = 1; step < segments; step += 1) {
    indices.add(Math.round((step * (count - 1)) / segments));
  }
  indices.add(count - 1);
  return Array.from(indices).sort((a, b) => a - b);
}

export function DashboardTrendChart({
  data,
  currency,
  scale,
  title,
  emptyLabel,
  salesLabel,
  collectionsLabel,
  expensesLabel,
}: DashboardTrendChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <p className="erp-surface-subtle rounded-[var(--radius-control)] border border-dashed px-4 py-8 text-center text-xs text-[var(--text-secondary)]">
        {emptyLabel}
      </p>
    );
  }

  let maxDecimal = toDecimal("0");
  for (const point of data) {
    for (const raw of [point.netSales, point.collectedPayments ?? "0", point.expenses ?? "0"]) {
      try {
        const value = toDecimal(raw);
        if (value.gt(maxDecimal)) {
          maxDecimal = value;
        }
      } catch {
        // Ignore non-numeric entries.
      }
    }
  }

  const activePoint = activeIndex !== null ? data[activeIndex] : data[data.length - 1];
  const tickIndices = getAxisTickIndices(data.length);
  const maxLabel = formatMoneyDisplay(maxDecimal.toFixed(scale), scale, currency);
  const midLabel = formatMoneyDisplay(maxDecimal.div(2).toFixed(scale), scale, currency);

  return (
    <div className="relative space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block size-2 rounded-[var(--radius-xs)] bg-[var(--accent-primary)] dark:bg-[var(--accent-interactive)]" />
            {salesLabel}
          </span>
          {collectionsLabel ? (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="inline-block size-2 rounded-[var(--radius-xs)] bg-[var(--status-success-fg)]" />
              {collectionsLabel}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block size-2 rounded-[var(--radius-xs)] bg-[var(--status-warning-fg)]" />
            {expensesLabel}
          </span>
        </div>

        {activePoint ? (
          <span className="font-medium text-[var(--text-primary)] tabular-nums">
            {activePoint.date}: {formatMoneyDisplay(activePoint.netSales, scale, currency)}
            {collectionsLabel && activePoint.collectedPayments
              ? ` · ${collectionsLabel}: ${formatMoneyDisplay(activePoint.collectedPayments, scale, currency)}`
              : ""}
            {activePoint.expenses
              ? ` · ${expensesLabel}: ${formatMoneyDisplay(activePoint.expenses, scale, currency)}`
              : ""}
          </span>
        ) : null}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--text-muted)] tabular-nums">
          <span>{midLabel} (50%)</span>
          <span className="font-mono">Max: {maxLabel}</span>
        </div>

        <div
          className="relative flex h-48 w-full items-end gap-0.5 overflow-hidden border-t border-b border-[var(--border-default)]"
          role="img"
          aria-label={title}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--border-subtle)]"
          />

          {data.map((point, index) => {
            const salesHeight = barHeightPercent(point.netSales, maxDecimal);
            const collectionsHeight = barHeightPercent(point.collectedPayments ?? "0", maxDecimal);
            const expenseHeight = barHeightPercent(point.expenses ?? "0", maxDecimal);
            const isSelected = activeIndex === index;
            const summary = `${point.date}: ${salesLabel} ${formatMoneyDisplay(point.netSales, scale, currency)}${
              collectionsLabel && point.collectedPayments
                ? `, ${collectionsLabel} ${formatMoneyDisplay(point.collectedPayments, scale, currency)}`
                : ""
            }${
              point.expenses
                ? `, ${expensesLabel} ${formatMoneyDisplay(point.expenses, scale, currency)}`
                : ""
            }`;

            return (
              <button
                key={point.date}
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onClick={() => setActiveIndex(index)}
                title={summary}
                aria-label={summary}
                className={`erp-chart-bar group relative z-10 flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 rounded-t-[var(--radius-xs)] px-px transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] ${
                  isSelected ? "bg-[var(--accent-soft-bg)]" : "hover:bg-[var(--accent-soft-bg)]"
                }`}
              >
                <div
                  style={{ height: `${salesHeight}%` }}
                  className={`w-full max-w-2 rounded-t-[var(--radius-xs)] bg-[var(--accent-primary)] transition-opacity group-hover:opacity-85 dark:bg-[var(--accent-interactive)] ${
                    salesHeight === "0" ? "opacity-0" : ""
                  }`}
                />
                {collectionsLabel && point.collectedPayments !== undefined ? (
                  <div
                    style={{ height: `${collectionsHeight}%` }}
                    className={`w-full max-w-2 rounded-t-[var(--radius-xs)] bg-[var(--status-success-fg)] opacity-85 transition-opacity group-hover:opacity-100 ${
                      collectionsHeight === "0" ? "opacity-0" : ""
                    }`}
                  />
                ) : null}
                {point.expenses !== undefined ? (
                  <div
                    style={{ height: `${expenseHeight}%` }}
                    className={`w-full max-w-2 rounded-t-[var(--radius-xs)] bg-[var(--status-warning-fg)] opacity-85 transition-opacity group-hover:opacity-100 ${
                      expenseHeight === "0" ? "opacity-0" : ""
                    }`}
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        <div
          aria-hidden="true"
          className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)] tabular-nums"
        >
          {tickIndices.map((idx) => {
            const point = data[idx];
            if (!point) {
              return null;
            }
            return (
              <span key={`tick-${point.date}`} className="whitespace-nowrap">
                {point.date.slice(5)}
              </span>
            );
          })}
        </div>
      </div>

      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th>Date</th>
              <th>{salesLabel}</th>
              {collectionsLabel ? <th>{collectionsLabel}</th> : null}
              <th>{expensesLabel}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((point) => (
              <tr key={`sr-${point.date}`}>
                <td>{point.date}</td>
                <td>{formatMoneyDisplay(point.netSales, scale, currency)}</td>
                {collectionsLabel ? (
                  <td>{formatMoneyDisplay(point.collectedPayments ?? "0", scale, currency)}</td>
                ) : null}
                <td>{formatMoneyDisplay(point.expenses ?? "0", scale, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
