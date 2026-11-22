"use client";

import { useState } from "react";
import { toDecimal } from "@retail-erp/shared-utils";
import { formatMoneyDisplay } from "@/lib/money";

export interface TrendPoint {
  readonly date: string;
  readonly netSales: string;
  readonly expenses?: string;
}

interface DashboardTrendChartProps {
  readonly data: readonly TrendPoint[];
  readonly currency: string;
  readonly scale: number;
  readonly title: string;
  readonly emptyLabel: string;
  readonly salesLabel: string;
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
  expensesLabel,
}: DashboardTrendChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
        {emptyLabel}
      </p>
    );
  }

  let maxDecimal = toDecimal("0");
  for (const point of data) {
    for (const raw of [point.netSales, point.expenses ?? "0"]) {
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

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block size-2.5 rounded-xs bg-sky-600 dark:bg-sky-400" />
            {salesLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block size-2.5 rounded-xs bg-amber-500 dark:bg-amber-400" />
            {expensesLabel}
          </span>
        </div>

        {activePoint ? (
          <span className="font-medium text-slate-900 tabular-nums dark:text-slate-100">
            {activePoint.date}: {formatMoneyDisplay(activePoint.netSales, scale, currency)}
            {activePoint.expenses
              ? ` · ${expensesLabel}: ${formatMoneyDisplay(activePoint.expenses, scale, currency)}`
              : ""}
          </span>
        ) : null}
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 pt-2.5 pb-2 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="mb-1 flex items-center justify-end">
          <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
            Max: {maxLabel}
          </span>
        </div>

        <div
          className="relative flex h-44 w-full items-end gap-0.5 overflow-hidden border-b border-slate-300 dark:border-slate-700"
          role="img"
          aria-label={title}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-slate-300/75 dark:border-slate-700/75"
          />

          {data.map((point, index) => {
            const salesHeight = barHeightPercent(point.netSales, maxDecimal);
            const expenseHeight = barHeightPercent(point.expenses ?? "0", maxDecimal);
            const isSelected = activeIndex === index;
            const summary = `${point.date}: ${salesLabel} ${formatMoneyDisplay(point.netSales, scale, currency)}${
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
                className={`erp-chart-bar group relative z-10 flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 rounded-t px-px transition-colors focus-visible:outline-none ${
                  isSelected
                    ? "bg-sky-100/70 dark:bg-sky-950/60"
                    : "hover:bg-slate-200/50 dark:hover:bg-slate-800/60"
                }`}
              >
                <div
                  style={{ height: `${salesHeight}%` }}
                  className={`w-full max-w-2.5 rounded-t-xs bg-sky-600 transition-opacity group-hover:opacity-90 dark:bg-sky-400 ${
                    salesHeight === "0" ? "opacity-0" : ""
                  }`}
                />
                {point.expenses !== undefined ? (
                  <div
                    style={{ height: `${expenseHeight}%` }}
                    className={`w-full max-w-2.5 rounded-t-xs bg-amber-500 transition-opacity group-hover:opacity-90 dark:bg-amber-400 ${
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
          className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums dark:text-slate-300"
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

      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>{salesLabel}</th>
            <th>{expensesLabel}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((point) => (
            <tr key={`sr-${point.date}`}>
              <td>{point.date}</td>
              <td>{formatMoneyDisplay(point.netSales, scale, currency)}</td>
              <td>{formatMoneyDisplay(point.expenses ?? "0", scale, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
