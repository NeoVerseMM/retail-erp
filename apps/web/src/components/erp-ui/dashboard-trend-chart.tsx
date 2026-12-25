"use client";

import { useMemo, useState } from "react";
import { toDecimal } from "@retail-erp/shared-utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatMessage } from "@/i18n/helpers";
import { formatMoneyDisplay } from "@/lib/money";
import {
  aggregateTrendPoints,
  type AggregatedTrendPoint,
  type TrendGranularity,
  type TrendPoint,
} from "./dashboard-chart-helpers";

export type { TrendPoint };

interface DashboardTrendChartProps {
  readonly data: readonly TrendPoint[];
  readonly currency: string;
  readonly scale: number;
  readonly title: string;
  readonly emptyLabel: string;
  readonly salesLabel: string;
  readonly collectionsLabel?: string;
  readonly expensesLabel: string;
  readonly granularity?: TrendGranularity;
  readonly onGranularityChange?: (next: TrendGranularity) => void;
  readonly dailyLabel?: string;
  readonly weeklyLabel?: string;
  readonly monthlyLabel?: string;
  readonly granularityAriaLabel?: string;
  readonly maxLabelTemplate?: string;
  readonly halfLabelTemplate?: string;
  readonly periodColumnLabel?: string;
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 200;
const PAD_LEFT = 14;
const PAD_RIGHT = 14;
const PAD_TOP = 14;
const PAD_BOTTOM = 16;

function safeNum(raw: string): number {
  try {
    return toDecimal(raw).toNumber();
  } catch {
    return 0;
  }
}

function getAxisTickIndices(count: number): readonly number[] {
  if (count <= 0) {
    return [];
  }
  if (count <= 7) {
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

function buildCoordinateSeries(
  points: readonly AggregatedTrendPoint[],
  accessor: (point: AggregatedTrendPoint) => string,
  maxNum: number,
): ReadonlyArray<{ readonly x: number; readonly y: number }> {
  const plotW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const count = points.length;

  return points.map((point, idx) => {
    const x = count === 1 ? CHART_WIDTH / 2 : PAD_LEFT + (idx / (count - 1)) * plotW;
    const val = Math.max(0, safeNum(accessor(point)));
    const ratio = maxNum > 0 ? Math.min(1, val / maxNum) : 0;
    const y = PAD_TOP + plotH * (1 - ratio);
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  });
}

function toPolylinePoints(
  coords: ReadonlyArray<{ readonly x: number; readonly y: number }>,
): string {
  return coords.map((pt) => `${pt.x},${pt.y}`).join(" ");
}

function toAreaPolygonPoints(
  coords: ReadonlyArray<{ readonly x: number; readonly y: number }>,
): string {
  if (coords.length === 0) {
    return "";
  }
  const baseY = CHART_HEIGHT - PAD_BOTTOM;
  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  return `${first.x},${baseY} ${toPolylinePoints(coords)} ${last.x},${baseY}`;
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
  granularity: controlledGranularity,
  onGranularityChange,
  dailyLabel = "Daily",
  weeklyLabel = "Weekly",
  monthlyLabel = "Monthly",
  granularityAriaLabel = "Trend granularity",
  maxLabelTemplate = "Max: {value}",
  halfLabelTemplate = "{value} (50%)",
  periodColumnLabel = "Period",
}: DashboardTrendChartProps) {
  const [internalGranularity, setInternalGranularity] = useState<TrendGranularity>("DAILY");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [showSales, setShowSales] = useState(true);
  const [showCollections, setShowCollections] = useState(true);
  const [showExpenses, setShowExpenses] = useState(true);

  const granularity = controlledGranularity ?? internalGranularity;

  const aggregated = useMemo(() => aggregateTrendPoints(data, granularity), [data, granularity]);

  function handleSelectGranularity(next: TrendGranularity): void {
    setActiveIndex(null);
    if (onGranularityChange) {
      onGranularityChange(next);
    } else {
      setInternalGranularity(next);
    }
  }

  if (aggregated.length === 0) {
    return (
      <p className="erp-surface-subtle erp-type-body rounded-[var(--radius-control)] border border-dashed px-4 py-8 text-center text-[var(--text-secondary)]">
        {emptyLabel}
      </p>
    );
  }

  let maxDecimal = toDecimal("0");
  for (const point of aggregated) {
    const candidates: string[] = [];
    if (showSales) candidates.push(point.netSales);
    if (showCollections && collectionsLabel) candidates.push(point.collectedPayments);
    if (showExpenses) candidates.push(point.expenses);
    if (candidates.length === 0) {
      candidates.push(point.netSales, point.collectedPayments, point.expenses);
    }
    for (const raw of candidates) {
      try {
        const value = toDecimal(raw);
        if (value.gt(maxDecimal)) {
          maxDecimal = value;
        }
      } catch {
        // Ignore invalid decimal entries.
      }
    }
  }

  const resolvedIndex =
    activeIndex !== null && activeIndex < aggregated.length ? activeIndex : aggregated.length - 1;
  const activePoint = aggregated[resolvedIndex];
  const tickIndices = getAxisTickIndices(aggregated.length);
  const maxNum = maxDecimal.toNumber();
  const maxLabel = formatMoneyDisplay(maxDecimal.toFixed(scale), scale, currency);
  const midLabel = formatMoneyDisplay(maxDecimal.div(2).toFixed(scale), scale, currency);

  const salesCoords = buildCoordinateSeries(aggregated, (p) => p.netSales, maxNum);
  const collectionsCoords = buildCoordinateSeries(aggregated, (p) => p.collectedPayments, maxNum);
  const expensesCoords = buildCoordinateSeries(aggregated, (p) => p.expenses, maxNum);
  const plotBottomY = CHART_HEIGHT - PAD_BOTTOM;
  const plotMidY = PAD_TOP + (CHART_HEIGHT - PAD_TOP - PAD_BOTTOM) / 2;

  return (
    <div className="relative space-y-2.5">
      <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-0.5 sm:gap-1">
          <button
            type="button"
            aria-pressed={showSales}
            onClick={() => setShowSales((prev) => !prev)}
            className={`erp-type-label inline-flex min-h-[max(var(--control-height-xs),var(--target-size))] items-center gap-1.5 rounded-[var(--radius-button)] px-2 py-1 whitespace-normal transition-colors duration-[var(--motion-fast)] hover:bg-[var(--bg-surface-muted)] sm:px-2.5 ${
              showSales ? "text-[var(--text-primary)]" : "text-[var(--text-muted)] opacity-55"
            }`}
          >
            <span
              aria-hidden="true"
              className="inline-block size-2 shrink-0 rounded-[var(--radius-circle)] bg-[var(--accent-interactive)]"
            />
            <span>{salesLabel}</span>
          </button>

          {collectionsLabel ? (
            <button
              type="button"
              aria-pressed={showCollections}
              onClick={() => setShowCollections((prev) => !prev)}
              className={`erp-type-label inline-flex min-h-[max(var(--control-height-xs),var(--target-size))] items-center gap-1.5 rounded-[var(--radius-button)] px-2 py-1 whitespace-normal transition-colors duration-[var(--motion-fast)] hover:bg-[var(--bg-surface-muted)] sm:px-2.5 ${
                showCollections
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] opacity-55"
              }`}
            >
              <span
                aria-hidden="true"
                className="inline-block size-2 shrink-0 rounded-[var(--radius-circle)] bg-[var(--accent-teal)]"
              />
              <span>{collectionsLabel}</span>
            </button>
          ) : null}

          <button
            type="button"
            aria-pressed={showExpenses}
            onClick={() => setShowExpenses((prev) => !prev)}
            className={`erp-type-label inline-flex min-h-[max(var(--control-height-xs),var(--target-size))] items-center gap-1.5 rounded-[var(--radius-button)] px-2 py-1 whitespace-normal transition-colors duration-[var(--motion-fast)] hover:bg-[var(--bg-surface-muted)] sm:px-2.5 ${
              showExpenses ? "text-[var(--text-primary)]" : "text-[var(--text-muted)] opacity-55"
            }`}
          >
            <span
              aria-hidden="true"
              className="inline-block size-2 shrink-0 rounded-[var(--radius-circle)] bg-[var(--text-muted)]"
            />
            <span>{expensesLabel}</span>
          </button>
        </div>

        <SegmentedControl<TrendGranularity>
          ariaLabel={granularityAriaLabel}
          size="sm"
          value={granularity}
          onChange={handleSelectGranularity}
          options={[
            { value: "DAILY", label: dailyLabel, testId: "dashboard-trend-granularity-DAILY" },
            { value: "WEEKLY", label: weeklyLabel, testId: "dashboard-trend-granularity-WEEKLY" },
            {
              value: "MONTHLY",
              label: monthlyLabel,
              testId: "dashboard-trend-granularity-MONTHLY",
            },
          ]}
        />
      </div>

      {activePoint ? (
        <div className="erp-type-caption flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-y border-[var(--border-subtle)] py-1.5">
          <span className="erp-type-label text-[var(--text-secondary)] tabular-nums">
            {activePoint.rangeLabel}
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-sans tabular-nums">
            {showSales ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-[var(--radius-pill)] bg-[var(--accent-interactive)]"
                />
                <span>{salesLabel}</span>
                <strong className="font-semibold text-[var(--text-primary)]">
                  {formatMoneyDisplay(activePoint.netSales, scale, currency)}
                </strong>
              </span>
            ) : null}
            {showCollections && collectionsLabel ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-[var(--radius-pill)] bg-[var(--accent-teal)]"
                />
                <span>{collectionsLabel}</span>
                <strong className="font-semibold text-[var(--text-primary)]">
                  {formatMoneyDisplay(activePoint.collectedPayments, scale, currency)}
                </strong>
              </span>
            ) : null}
            {showExpenses ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-[var(--radius-pill)] bg-[var(--text-muted)]"
                />
                <span>{expensesLabel}</span>
                <strong className="font-semibold text-[var(--text-primary)]">
                  {formatMoneyDisplay(activePoint.expenses, scale, currency)}
                </strong>
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div>
        <div className="erp-type-caption mb-1 flex items-center justify-between text-[var(--text-muted)] tabular-nums">
          <span>{formatMessage(halfLabelTemplate, { value: midLabel })}</span>
          <span>{formatMessage(maxLabelTemplate, { value: maxLabel })}</span>
        </div>

        <div className="relative h-40 w-full sm:h-48">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={title}
            className="h-full w-full overflow-visible"
          >
            <defs>
              <linearGradient id="dash-sales-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-interactive)" stopOpacity="0.14" />
                <stop offset="100%" stopColor="var(--accent-interactive)" stopOpacity="0" />
              </linearGradient>
            </defs>

            <line
              x1={PAD_LEFT}
              y1={PAD_TOP}
              x2={CHART_WIDTH - PAD_RIGHT}
              y2={PAD_TOP}
              stroke="var(--border-subtle)"
              strokeOpacity="0.65"
              strokeWidth="1"
            />
            <line
              x1={PAD_LEFT}
              y1={plotMidY}
              x2={CHART_WIDTH - PAD_RIGHT}
              y2={plotMidY}
              stroke="var(--border-subtle)"
              strokeDasharray="4 4"
              strokeOpacity="0.65"
              strokeWidth="1"
            />
            <line
              x1={PAD_LEFT}
              y1={plotBottomY}
              x2={CHART_WIDTH - PAD_RIGHT}
              y2={plotBottomY}
              stroke="var(--border-subtle)"
              strokeWidth="1"
            />

            {salesCoords[resolvedIndex] ? (
              <line
                x1={salesCoords[resolvedIndex]!.x}
                y1={PAD_TOP}
                x2={salesCoords[resolvedIndex]!.x}
                y2={plotBottomY}
                stroke="var(--border-default)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
            ) : null}

            {showSales && salesCoords.length > 1 ? (
              <polygon points={toAreaPolygonPoints(salesCoords)} fill="url(#dash-sales-fill)" />
            ) : null}

            {showExpenses && expensesCoords.length > 0 ? (
              <polyline
                fill="none"
                stroke="var(--text-muted)"
                strokeWidth="1.8"
                strokeDasharray="5 3"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={toPolylinePoints(expensesCoords)}
              />
            ) : null}

            {showCollections && collectionsLabel && collectionsCoords.length > 0 ? (
              <polyline
                fill="none"
                stroke="var(--accent-teal)"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={toPolylinePoints(collectionsCoords)}
              />
            ) : null}

            {showSales && salesCoords.length > 0 ? (
              <polyline
                fill="none"
                stroke="var(--accent-interactive)"
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={toPolylinePoints(salesCoords)}
              />
            ) : null}
          </svg>

          {showExpenses && expensesCoords[resolvedIndex] ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-circle)] border-2 border-[var(--text-muted)] bg-[var(--bg-surface)] transition-[left,top,transform] duration-[var(--motion-micro)] ease-[var(--ease-standard)]"
              style={{
                left: `${(expensesCoords[resolvedIndex]!.x / CHART_WIDTH) * 100}%`,
                top: `${(expensesCoords[resolvedIndex]!.y / CHART_HEIGHT) * 100}%`,
              }}
            />
          ) : null}

          {showCollections && collectionsLabel && collectionsCoords[resolvedIndex] ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-circle)] border-2 border-[var(--accent-teal)] bg-[var(--bg-surface)] transition-[left,top,transform] duration-[var(--motion-micro)] ease-[var(--ease-standard)]"
              style={{
                left: `${(collectionsCoords[resolvedIndex]!.x / CHART_WIDTH) * 100}%`,
                top: `${(collectionsCoords[resolvedIndex]!.y / CHART_HEIGHT) * 100}%`,
              }}
            />
          ) : null}

          {showSales && salesCoords[resolvedIndex] ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-circle)] border-2 border-[var(--bg-surface)] bg-[var(--accent-interactive)] transition-[left,top,transform] duration-[var(--motion-micro)] ease-[var(--ease-standard)]"
              style={{
                left: `${(salesCoords[resolvedIndex]!.x / CHART_WIDTH) * 100}%`,
                top: `${(salesCoords[resolvedIndex]!.y / CHART_HEIGHT) * 100}%`,
              }}
            />
          ) : null}

          <div className="absolute inset-0 flex items-stretch">
            {aggregated.map((point, index) => {
              const summary = `${point.rangeLabel}: ${salesLabel} ${formatMoneyDisplay(
                point.netSales,
                scale,
                currency,
              )}${
                collectionsLabel
                  ? `, ${collectionsLabel} ${formatMoneyDisplay(
                      point.collectedPayments,
                      scale,
                      currency,
                    )}`
                  : ""
              }, ${expensesLabel} ${formatMoneyDisplay(point.expenses, scale, currency)}`;
              return (
                <button
                  key={point.key}
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                  onClick={() => setActiveIndex(index)}
                  title={summary}
                  aria-label={summary}
                  className="erp-chart-bar h-full min-w-0 flex-1 rounded-[var(--radius-xs)] bg-transparent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                />
              );
            })}
          </div>
        </div>

        <div
          aria-hidden="true"
          className="erp-type-caption mt-1.5 flex items-center justify-between gap-1 text-[var(--text-muted)] tabular-nums sm:gap-2"
        >
          {tickIndices.map((idx) => {
            const point = aggregated[idx];
            if (!point) {
              return null;
            }
            return (
              <span key={`tick-${point.key}`} className="whitespace-nowrap">
                {point.label}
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
              <th>{periodColumnLabel}</th>
              <th>{salesLabel}</th>
              {collectionsLabel ? <th>{collectionsLabel}</th> : null}
              <th>{expensesLabel}</th>
            </tr>
          </thead>
          <tbody>
            {aggregated.map((point) => (
              <tr key={`sr-${point.key}`}>
                <td>{point.rangeLabel}</td>
                <td>{formatMoneyDisplay(point.netSales, scale, currency)}</td>
                {collectionsLabel ? (
                  <td>{formatMoneyDisplay(point.collectedPayments, scale, currency)}</td>
                ) : null}
                <td>{formatMoneyDisplay(point.expenses, scale, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
