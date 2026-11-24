"use client";

import { useMemo, useState } from "react";
import { toDecimal } from "@retail-erp/shared-utils";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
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
}: DashboardTopProductsChartProps) {
  const [metric, setMetric] = useState<TopProductMetric>("revenue");

  const sortedProducts = useMemo(() => sortTopProducts(products, metric), [products, metric]);

  if (sortedProducts.length === 0) {
    return (
      <p className="erp-surface-subtle m-4 rounded-[var(--radius-control)] border border-dashed px-4 py-8 text-center text-xs text-[var(--text-secondary)]">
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">
          {metric === "revenue" ? revenueLabel : quantityLabel}
        </span>
        <div role="group" aria-label={metricColumnLabel} className="erp-segmented shrink-0">
          <button
            type="button"
            data-testid="top-products-metric-revenue"
            aria-pressed={metric === "revenue"}
            onClick={() => setMetric("revenue")}
            className={`rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
              metric === "revenue"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
            }`}
          >
            {revenueLabel}
          </button>
          <button
            type="button"
            data-testid="top-products-metric-quantity"
            aria-pressed={metric === "quantity"}
            onClick={() => setMetric("quantity")}
            className={`rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
              metric === "quantity"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
            }`}
          >
            {quantityLabel}
          </button>
        </div>
      </div>

      <ResponsiveTableWrapper headingId={headingId} mode="scroll" flush>
        <table className="responsive-table dashboard-compact-table">
          <thead>
            <tr>
              <th scope="col" className="min-w-[160px]">
                {productLabel}
              </th>
              <th scope="col" className="min-w-[120px]">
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

              return (
                <tr key={prod.productId}>
                  <td data-label={productLabel} className="min-w-[160px]">
                    <div className="font-medium text-[var(--text-primary)]">{label.primary}</div>
                    {label.secondary ? (
                      <div className="text-xs text-[var(--text-muted)]">{label.secondary}</div>
                    ) : null}
                    <div className="erp-surface-subtle mt-0.5 inline-block rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap text-[var(--text-secondary)]">
                      {prod.sku}
                    </div>
                  </td>

                  <td
                    data-label={metric === "revenue" ? revenueLabel : quantityLabel}
                    className="min-w-[120px]"
                  >
                    <div className="h-2.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className={`h-full rounded-[var(--radius-pill)] ${
                          metric === "revenue"
                            ? "bg-[var(--accent-interactive)]"
                            : "bg-[var(--accent-teal)]"
                        }`}
                      />
                    </div>
                  </td>

                  <td
                    data-label={metricColumnLabel}
                    className="text-right whitespace-nowrap tabular-nums"
                  >
                    <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                      {metric === "revenue" ? revenueDisplay : qtyDisplay}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)]">
                      {metric === "revenue" ? qtyDisplay : revenueDisplay}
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
