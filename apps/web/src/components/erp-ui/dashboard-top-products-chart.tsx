"use client";

import { useMemo, useState } from "react";
import { toDecimal } from "@retail-erp/shared-utils";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { formatMoneyDisplay, formatQuantityDisplay } from "@/lib/money";
import {
  sortTopProducts,
  type TopProductItem,
  type TopProductMetric,
} from "./dashboard-chart-helpers";

interface DashboardTopProductsChartProps {
  readonly products: readonly TopProductItem[];
  readonly currency: string;
  readonly currencyScale: number;
  readonly quantityScale: number;
  readonly formatBilingualName: (
    primary: string,
    secondary?: string | null,
  ) => { readonly primary: string; readonly secondary: string | null };
  readonly headingId: string;
  readonly productLabel: string;
  readonly metricColumnLabel: string;
  readonly revenueLabel: string;
  readonly quantityLabel: string;
  readonly emptyLabel: string;
  readonly metric?: TopProductMetric;
  readonly onMetricChange?: (next: TopProductMetric) => void;
}

function computeLeaderBarPercent(rawVal: string, maxDec: ReturnType<typeof toDecimal>): string {
  try {
    if (!maxDec.gt(0)) {
      return "0";
    }
    const val = toDecimal(rawVal);
    if (val.lte(0)) {
      return "0";
    }
    const pct = val.div(maxDec).mul(100).toDecimalPlaces(1);
    if (pct.gte(100)) {
      return "100";
    }
    return pct.gt(4) ? pct.toFixed(1) : "4";
  } catch {
    return "0";
  }
}

export function DashboardTopProductsChart({
  products,
  currency,
  currencyScale,
  quantityScale,
  formatBilingualName,
  headingId,
  productLabel,
  metricColumnLabel,
  revenueLabel,
  quantityLabel,
  emptyLabel,
  metric: controlledMetric,
  onMetricChange,
}: DashboardTopProductsChartProps) {
  const [internalMetric, setInternalMetric] = useState<TopProductMetric>("revenue");
  const metric = controlledMetric ?? internalMetric;
  const setMetric = onMetricChange ?? setInternalMetric;
  const hideInlineToolbar = controlledMetric !== undefined && onMetricChange !== undefined;

  const sortedProducts = useMemo(() => sortTopProducts(products, metric), [products, metric]);

  if (sortedProducts.length === 0) {
    return (
      <p className="erp-surface-subtle erp-type-body m-4 rounded-[var(--radius-control)] px-4 py-8 text-center text-[var(--text-secondary)]">
        {emptyLabel}
      </p>
    );
  }

  let maxMetricDec = toDecimal("0");
  for (const prod of sortedProducts) {
    try {
      const val = toDecimal(metric === "quantity" ? prod.quantitySold : prod.netRevenue);
      if (val.gt(maxMetricDec)) {
        maxMetricDec = val;
      }
    } catch {
      // Ignore invalid numeric string.
    }
  }

  return (
    <div className="space-y-0">
      {!hideInlineToolbar ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2">
          <span className="erp-type-label text-[var(--text-muted)]">
            {metric === "revenue" ? revenueLabel : quantityLabel}
          </span>
          <SegmentedControl<TopProductMetric>
            ariaLabel={metricColumnLabel}
            size="sm"
            value={metric}
            onChange={setMetric}
            options={[
              {
                value: "revenue",
                label: revenueLabel,
                testId: "top-products-metric-revenue",
              },
              {
                value: "quantity",
                label: quantityLabel,
                testId: "top-products-metric-quantity",
              },
            ]}
          />
        </div>
      ) : null}

      <ResponsiveTableWrapper headingId={headingId} mode="scroll" flush>
        <table className="responsive-table dashboard-compact-table">
          <thead>
            <tr>
              <th scope="col" className="min-w-[160px]">
                {productLabel}
              </th>
              <th scope="col" className="min-w-[110px]">
                {metric === "revenue" ? revenueLabel : quantityLabel}
              </th>
              <th scope="col" className="text-right">
                {metricColumnLabel}
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedProducts.map((prod) => {
              const label = formatBilingualName(prod.name, prod.nameSecondary);
              const activeRaw = metric === "quantity" ? prod.quantitySold : prod.netRevenue;
              const widthPct = computeLeaderBarPercent(activeRaw, maxMetricDec);
              const revenueDisplay = formatMoneyDisplay(prod.netRevenue, currencyScale, currency);
              const qtyDisplay = formatQuantityDisplay(
                prod.quantitySold,
                quantityScale,
                prod.baseUnitName,
              );
              const primaryMetricDisplay = metric === "revenue" ? revenueDisplay : qtyDisplay;
              const secondaryMetricDisplay = metric === "revenue" ? qtyDisplay : revenueDisplay;

              return (
                <tr key={prod.productId}>
                  <td data-label={productLabel} className="min-w-[160px]">
                    <div
                      className={`font-medium text-[var(--text-primary)] ${
                        myanmarScriptClassName(label.primary) ?? ""
                      }`.trim()}
                    >
                      {label.primary}
                    </div>
                    <div className="erp-type-caption mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[var(--text-muted)]">
                      <span className="font-mono">{prod.sku}</span>
                      {label.secondary ? (
                        <span
                          className={`truncate ${
                            myanmarScriptClassName(label.secondary) ?? ""
                          }`.trim()}
                        >
                          {label.secondary}
                        </span>
                      ) : null}
                    </div>
                  </td>

                  <td
                    data-label={metric === "revenue" ? revenueLabel : quantityLabel}
                    className="min-w-[110px]"
                  >
                    <div className="h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className={`h-full rounded-[var(--radius-pill)] transition-[width,background-color] duration-[var(--motion-moderate)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
                          metric === "revenue"
                            ? "bg-[var(--accent-interactive)]"
                            : "bg-[var(--accent-teal)]"
                        }`}
                      />
                    </div>
                  </td>

                  <td
                    data-label={metricColumnLabel}
                    className="text-right font-sans whitespace-nowrap tabular-nums"
                  >
                    <div
                      className={`erp-type-body-strong text-[var(--text-primary)] ${
                        myanmarScriptClassName(primaryMetricDisplay) ?? ""
                      }`.trim()}
                    >
                      {primaryMetricDisplay}
                    </div>
                    <div
                      className={`erp-type-caption text-[var(--text-muted)] tabular-nums ${
                        myanmarScriptClassName(secondaryMetricDisplay) ?? ""
                      }`.trim()}
                    >
                      {secondaryMetricDisplay}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ResponsiveTableWrapper>
    </div>
  );
}
