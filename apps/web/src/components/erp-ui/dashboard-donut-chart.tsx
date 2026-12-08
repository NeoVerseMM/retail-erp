"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export interface DonutSliceItem {
  readonly id: string;
  readonly label: string;
  readonly valueDisplay: string;
  readonly secondaryDisplay?: string;
  readonly percent: string;
  readonly numericWeight: number;
  readonly colorVar: string;
  readonly href?: string;
}

interface DashboardDonutChartProps {
  readonly ariaLabel: string;
  readonly slices: readonly DonutSliceItem[];
  readonly centerLabel: string;
  readonly centerValue: string;
  readonly centerUnit?: string;
  readonly emptyLabel: string;
  readonly categoryColumnLabel?: string;
  readonly valueColumnLabel?: string;
  readonly shareColumnLabel?: string;
  readonly testId?: string;
}

interface ComputedDonutSegment extends DonutSliceItem {
  readonly arcLength: number;
  readonly dashOffset: number;
}

const VIEWBOX_SIZE = 160;
const CENTER = VIEWBOX_SIZE / 2;
const RADIUS = 64;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function buildDonutSegments(
  slices: readonly DonutSliceItem[],
  positiveWeightSum: number,
): readonly ComputedDonutSegment[] {
  return slices.reduce<{
    readonly offset: number;
    readonly segments: ComputedDonutSegment[];
  }>(
    (acc, slice) => {
      const share =
        positiveWeightSum > 0 && slice.numericWeight > 0
          ? slice.numericWeight / positiveWeightSum
          : 0;
      const arcLength = share * CIRCUMFERENCE;
      return {
        offset: acc.offset + arcLength,
        segments: [
          ...acc.segments,
          {
            ...slice,
            arcLength,
            dashOffset: -acc.offset,
          },
        ],
      };
    },
    { offset: 0, segments: [] },
  ).segments;
}

export function DashboardDonutChart({
  ariaLabel,
  slices,
  centerLabel,
  centerValue,
  centerUnit,
  emptyLabel,
  categoryColumnLabel = "Category",
  valueColumnLabel = "Value",
  shareColumnLabel = "Share",
  testId,
}: DashboardDonutChartProps) {
  const router = useRouter();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const positiveWeightSum = slices.reduce(
    (sum, slice) => sum + (slice.numericWeight > 0 ? slice.numericWeight : 0),
    0,
  );

  if (slices.length === 0 || positiveWeightSum <= 0) {
    return (
      <p
        data-testid={testId}
        className="erp-surface-subtle erp-type-body rounded-[var(--radius-control-web)] border border-dashed px-4 py-8 text-center text-[var(--text-secondary)]"
      >
        {emptyLabel}
      </p>
    );
  }

  const computedSegments = buildDonutSegments(slices, positiveWeightSum);

  const activeSlice = hoveredId
    ? (computedSegments.find((slice) => slice.id === hoveredId) ?? null)
    : null;

  return (
    <div data-testid={testId} className="@container/donut">
      <div className="flex flex-col gap-3 @[460px]/donut:flex-row @[460px]/donut:items-center @[460px]/donut:gap-3.5">
        <div className="relative mx-auto size-32 shrink-0 @[340px]/donut:size-36 @[460px]/donut:mx-0">
          <svg
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            role="img"
            aria-label={ariaLabel}
            className="size-full -rotate-90"
          >
            <circle
              cx={CENTER}
              cy={CENTER}
              r={RADIUS}
              fill="none"
              stroke="var(--bg-surface-muted)"
              strokeWidth="12"
            />
            {computedSegments.map((seg) => {
              if (seg.arcLength <= 0) {
                return null;
              }
              const dimmed = hoveredId !== null && hoveredId !== seg.id;
              const href = seg.href;
              return (
                <circle
                  key={seg.id}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke={seg.colorVar}
                  strokeWidth={hoveredId === seg.id ? 14 : 12}
                  strokeDasharray={`${seg.arcLength} ${CIRCUMFERENCE}`}
                  strokeDashoffset={seg.dashOffset}
                  strokeLinecap="butt"
                  className={`transition-[opacity,stroke-width,stroke-dasharray,stroke-dashoffset] duration-[var(--motion-normal)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
                    href ? "cursor-pointer" : ""
                  }`}
                  style={{ opacity: dimmed ? 0.35 : 1 }}
                  onMouseEnter={() => setHoveredId(seg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={href ? () => router.push(href) : undefined}
                />
              );
            })}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-5 text-center font-sans">
            <span className="erp-type-caption max-w-full truncate text-[var(--text-muted)]">
              {activeSlice ? activeSlice.label : centerLabel}
            </span>
            <span className="erp-type-body-strong max-w-full text-[var(--text-primary)] tabular-nums">
              {activeSlice ? `${activeSlice.percent}%` : centerValue}
            </span>
            {!activeSlice && centerUnit ? (
              <span className="erp-type-caption max-w-full truncate text-[var(--text-muted)]">
                {centerUnit}
              </span>
            ) : null}
          </div>
        </div>

        <ul className="min-w-0 flex-1 space-y-1">
          {computedSegments.map((seg) => {
            const content = (
              <>
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-[var(--radius-circle)]"
                    style={{ backgroundColor: seg.colorVar }}
                  />
                  <span className="erp-type-table-cell truncate font-medium text-[var(--text-primary)]">
                    {seg.label}
                  </span>
                </div>
                <div className="flex shrink-0 items-baseline gap-1.5 text-right font-sans whitespace-nowrap tabular-nums @[340px]/donut:gap-2">
                  <span className="erp-type-table-cell font-semibold text-[var(--text-primary)]">
                    {seg.valueDisplay}
                  </span>
                  <span className="erp-type-caption w-10 text-right text-[var(--text-muted)]">
                    {seg.percent}%
                  </span>
                </div>
              </>
            );

            if (seg.href) {
              return (
                <li key={seg.id}>
                  <Link
                    href={seg.href}
                    data-testid={testId ? `${testId}-slice-${seg.id}` : undefined}
                    data-erp-control
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onFocus={() => setHoveredId(seg.id)}
                    onBlur={() => setHoveredId(null)}
                    className="flex min-h-[max(2rem,var(--target-size))] items-center justify-between gap-3 rounded-[var(--radius-control-web)] border border-transparent px-2 py-1 transition-colors motion-reduce:transition-none hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
                  >
                    {content}
                  </Link>
                </li>
              );
            }

            return (
              <li key={seg.id}>
                <button
                  type="button"
                  data-testid={testId ? `${testId}-slice-${seg.id}` : undefined}
                  onMouseEnter={() => setHoveredId(seg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(seg.id)}
                  onBlur={() => setHoveredId(null)}
                  className="flex min-h-[max(2rem,var(--target-size))] w-full items-center justify-between gap-3 rounded-[var(--radius-control-web)] px-2 py-1 text-start transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                >
                  {content}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="sr-only">
        <table>
          <caption>{ariaLabel}</caption>
          <thead>
            <tr>
              <th>{categoryColumnLabel}</th>
              <th>{valueColumnLabel}</th>
              <th>{shareColumnLabel}</th>
            </tr>
          </thead>
          <tbody>
            {computedSegments.map((seg) => (
              <tr key={`sr-${seg.id}`}>
                <td>{seg.label}</td>
                <td>{seg.valueDisplay}</td>
                <td>{seg.percent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
