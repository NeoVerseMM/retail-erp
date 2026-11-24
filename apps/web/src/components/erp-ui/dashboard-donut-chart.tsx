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
  readonly emptyLabel: string;
  readonly testId?: string;
}

interface ComputedDonutSegment extends DonutSliceItem {
  readonly arcLength: number;
  readonly dashOffset: number;
}

const RADIUS = 52;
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
  emptyLabel,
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
        className="erp-surface-subtle rounded-[var(--radius-control)] border border-dashed px-4 py-8 text-center text-xs text-[var(--text-secondary)]"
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
      <div className="flex flex-col gap-3 @[480px]/donut:flex-row @[480px]/donut:items-center">
        <div className="relative mx-auto size-32 shrink-0 @[480px]/donut:size-36">
          <svg
            viewBox="0 0 136 136"
            role="img"
            aria-label={ariaLabel}
            className="size-full -rotate-90"
          >
            <circle
              cx="68"
              cy="68"
              r={RADIUS}
              fill="none"
              stroke="var(--bg-surface-muted)"
              strokeWidth="16"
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
                  cx="68"
                  cy="68"
                  r={RADIUS}
                  fill="none"
                  stroke={seg.colorVar}
                  strokeWidth={hoveredId === seg.id ? 18 : 16}
                  strokeDasharray={`${seg.arcLength} ${CIRCUMFERENCE}`}
                  strokeDashoffset={seg.dashOffset}
                  strokeLinecap="butt"
                  className={href ? "cursor-pointer" : undefined}
                  style={{ opacity: dimmed ? 0.35 : 1, transition: "opacity 150ms ease" }}
                  onMouseEnter={() => setHoveredId(seg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={href ? () => router.push(href) : undefined}
                />
              );
            })}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
            <span className="max-w-full truncate text-[10px] font-medium text-[var(--text-muted)]">
              {activeSlice ? activeSlice.label : centerLabel}
            </span>
            <span className="max-w-full truncate font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
              {activeSlice ? `${activeSlice.percent}%` : centerValue}
            </span>
          </div>
        </div>

        <ul className="min-w-0 flex-1 space-y-1">
          {computedSegments.map((seg) => {
            const content = (
              <>
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-[var(--radius-circle)]"
                    style={{ backgroundColor: seg.colorVar }}
                  />
                  <span className="text-xs leading-snug font-medium text-[var(--text-primary)]">
                    {seg.label}
                  </span>
                </div>
                <div className="flex shrink-0 items-baseline gap-2 text-right font-mono whitespace-nowrap tabular-nums">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {seg.valueDisplay}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">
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
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onFocus={() => setHoveredId(seg.id)}
                    onBlur={() => setHoveredId(null)}
                    className="flex min-h-8 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-[var(--radius-control-web)] border border-transparent px-2 py-1 transition-colors hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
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
                  className="flex min-h-8 w-full flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-[var(--radius-control-web)] px-2 py-1 text-start transition-colors hover:bg-[var(--bg-surface-muted)]"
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
              <th>Category</th>
              <th>Value</th>
              <th>Share</th>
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
