import { addMoney, compareDecimal, MONEY_SCALE, toDecimal } from "@retail-erp/shared-utils";

export type TrendGranularity = "DAILY" | "WEEKLY" | "MONTHLY";

export interface TrendPoint {
  readonly date: string;
  readonly netSales: string;
  readonly collectedPayments?: string;
  readonly expenses?: string;
}

export interface AggregatedTrendPoint {
  readonly key: string;
  readonly date: string;
  readonly label: string;
  readonly rangeLabel: string;
  readonly netSales: string;
  readonly collectedPayments: string;
  readonly expenses: string;
}

export interface PaymentMixInput {
  readonly method: string;
  readonly amount: string;
  readonly count: number;
}

export interface PaymentMixSlice {
  readonly method: string;
  readonly label: string;
  readonly amount: string;
  readonly count: number;
  readonly percent: string;
  readonly colorVar: string;
}

export interface InventoryHealthInputRow {
  readonly quantityOnHand: string;
  readonly isLowStock?: boolean;
}

export interface InventoryHealthSummary {
  readonly totalSkus: number;
  readonly normalCount: number;
  readonly lowStockCount: number;
  readonly outOfStockCount: number;
  readonly normalPercent: string;
  readonly lowStockPercent: string;
  readonly outOfStockPercent: string;
}

export type TopProductMetric = "revenue" | "quantity";

export interface TopProductItem {
  readonly productId: string;
  readonly sku: string;
  readonly name: string;
  readonly nameSecondary?: string | null;
  readonly baseUnitName: string;
  readonly quantitySold: string;
  readonly netRevenue: string;
}

const EXTRA_PAYMENT_METHOD_COLORS: Readonly<Record<string, string>> = {
  MMQR: "var(--accent-primary)",
  KPAY: "var(--status-success-fg)",
};

const CANONICAL_PAYMENT_METHOD_COLORS: ReadonlyArray<{
  readonly method: string;
  readonly colorVar: string;
}> = [
  { method: "CASH", colorVar: "var(--accent-teal)" },
  { method: "BANK_TRANSFER", colorVar: "var(--accent-interactive)" },
  { method: "CARD", colorVar: "var(--status-info-fg)" },
  { method: "CREDIT_NOTE", colorVar: "var(--status-warning-fg)" },
];

function safeDecimal(raw: string | undefined): ReturnType<typeof toDecimal> {
  if (!raw) {
    return toDecimal("0");
  }
  try {
    return toDecimal(raw);
  } catch {
    return toDecimal("0");
  }
}

function getIsoWeekMonday(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return dateStr;
  }
  const dayOffset = (parsed.getUTCDay() + 6) % 7;
  parsed.setUTCDate(parsed.getUTCDate() - dayOffset);
  return parsed.toISOString().slice(0, 10);
}

/**
 * Aggregates chronological daily backend trend points into daily, ISO-weekly
 * (Monday start), or calendar-monthly buckets using fixed-point decimal math.
 */
export function aggregateTrendPoints(
  points: readonly TrendPoint[],
  granularity: TrendGranularity,
): readonly AggregatedTrendPoint[] {
  if (points.length === 0) {
    return [];
  }

  const ordered = [...points].sort((a, b) => a.date.localeCompare(b.date));

  if (granularity === "DAILY") {
    return ordered.map((point) => ({
      key: point.date,
      date: point.date,
      label: point.date.slice(5),
      rangeLabel: point.date,
      netSales: safeDecimal(point.netSales).toFixed(MONEY_SCALE),
      collectedPayments: safeDecimal(point.collectedPayments).toFixed(MONEY_SCALE),
      expenses: safeDecimal(point.expenses).toFixed(MONEY_SCALE),
    }));
  }

  const buckets = new Map<
    string,
    {
      readonly key: string;
      firstDate: string;
      lastDate: string;
      netSales: string;
      collectedPayments: string;
      expenses: string;
    }
  >();

  for (const point of ordered) {
    const key = granularity === "WEEKLY" ? getIsoWeekMonday(point.date) : point.date.slice(0, 7);
    const existing = buckets.get(key);
    const salesVal = safeDecimal(point.netSales).toFixed(MONEY_SCALE);
    const collectionsVal = safeDecimal(point.collectedPayments).toFixed(MONEY_SCALE);
    const expensesVal = safeDecimal(point.expenses).toFixed(MONEY_SCALE);

    if (!existing) {
      buckets.set(key, {
        key,
        firstDate: point.date,
        lastDate: point.date,
        netSales: salesVal,
        collectedPayments: collectionsVal,
        expenses: expensesVal,
      });
    } else {
      existing.lastDate = point.date;
      existing.netSales = addMoney(existing.netSales, salesVal, MONEY_SCALE);
      existing.collectedPayments = addMoney(
        existing.collectedPayments,
        collectionsVal,
        MONEY_SCALE,
      );
      existing.expenses = addMoney(existing.expenses, expensesVal, MONEY_SCALE);
    }
  }

  return Array.from(buckets.values()).map((bucket) => ({
    key: bucket.key,
    date: bucket.key,
    label: granularity === "WEEKLY" ? bucket.key.slice(5) : bucket.key,
    rangeLabel:
      granularity === "MONTHLY"
        ? bucket.key
        : bucket.firstDate === bucket.lastDate
          ? bucket.firstDate
          : `${bucket.firstDate.slice(5)} → ${bucket.lastDate.slice(5)}`,
    netSales: bucket.netSales,
    collectedPayments: bucket.collectedPayments,
    expenses: bucket.expenses,
  }));
}

/**
 * Normalizes backend payment-method totals across the 4 primary POS tender
 * channels (Cash, KBZPay / WavePay, Card, Shop Credit) plus any extra active
 * backend tender channels, computing exact share percentages.
 */
export function buildPaymentMixSlices(
  paymentMix: readonly PaymentMixInput[],
  resolveMethodLabel: (method: string) => string,
  isMethodEnabled?: (method: string) => boolean,
): {
  readonly totalAmount: string;
  readonly totalCount: number;
  readonly slices: readonly PaymentMixSlice[];
} {
  const aggregatedByMethod = new Map<string, { amount: string; count: number }>();
  let totalAmount = "0.00";
  let totalCount = 0;

  for (const item of paymentMix) {
    const dec = safeDecimal(item.amount);
    const safeAmount = dec.gt(0) ? dec.toFixed(MONEY_SCALE) : "0.00";
    const existing = aggregatedByMethod.get(item.method);
    if (existing) {
      existing.amount = addMoney(existing.amount, safeAmount, MONEY_SCALE);
      existing.count += item.count;
    } else {
      aggregatedByMethod.set(item.method, { amount: safeAmount, count: item.count });
    }
    totalAmount = addMoney(totalAmount, safeAmount, MONEY_SCALE);
    totalCount += item.count;
  }

  const totalDec = safeDecimal(totalAmount);
  if (!totalDec.gt(0)) {
    return {
      totalAmount: "0.00",
      totalCount,
      slices: [],
    };
  }

  const slices: PaymentMixSlice[] = [];
  const seen = new Set<string>();

  for (const canonical of CANONICAL_PAYMENT_METHOD_COLORS) {
    seen.add(canonical.method);
    const entry = aggregatedByMethod.get(canonical.method) ?? { amount: "0.00", count: 0 };
    if (isMethodEnabled && !isMethodEnabled(canonical.method) && !safeDecimal(entry.amount).gt(0)) {
      continue;
    }
    const percent = safeDecimal(entry.amount).div(totalDec).mul(100).toDecimalPlaces(1).toFixed(1);
    slices.push({
      method: canonical.method,
      label: resolveMethodLabel(canonical.method),
      amount: entry.amount,
      count: entry.count,
      percent,
      colorVar: canonical.colorVar,
    });
  }

  for (const [method, entry] of aggregatedByMethod.entries()) {
    if (seen.has(method) || !safeDecimal(entry.amount).gt(0)) {
      continue;
    }
    const percent = safeDecimal(entry.amount).div(totalDec).mul(100).toDecimalPlaces(1).toFixed(1);
    slices.push({
      method,
      label: resolveMethodLabel(method),
      amount: entry.amount,
      count: entry.count,
      percent,
      colorVar: EXTRA_PAYMENT_METHOD_COLORS[method] ?? "var(--text-muted)",
    });
  }

  return { totalAmount, totalCount, slices };
}

function formatSharePercent(count: number, total: number): string {
  if (total <= 0 || count <= 0) {
    return "0.0";
  }
  return toDecimal(String(count)).div(String(total)).mul(100).toDecimalPlaces(1).toFixed(1);
}

/**
 * Derives mutually exclusive Normal, Low Stock, and Out of Stock SKU buckets
 * directly from `/api/v1/reports/inventory-valuation` summary and rows so all
 * three categories reconcile cleanly to `totalSkus`.
 */
export function computeInventoryHealth(input: {
  readonly totalSkus: number;
  readonly lowStockCount: number;
  readonly rows: readonly InventoryHealthInputRow[];
}): InventoryHealthSummary {
  const safeTotal = Math.max(0, input.totalSkus);
  const clampedLowTotal = Math.min(safeTotal, Math.max(0, input.lowStockCount));

  let rawOutCount = 0;
  for (const row of input.rows) {
    if (compareDecimal(safeDecimal(row.quantityOnHand), "0") <= 0) {
      rawOutCount += 1;
    }
  }

  const outOfStockCount = Math.min(clampedLowTotal, rawOutCount);
  const lowStockCount = Math.max(0, clampedLowTotal - outOfStockCount);
  const normalCount = Math.max(0, safeTotal - clampedLowTotal);

  return {
    totalSkus: safeTotal,
    normalCount,
    lowStockCount,
    outOfStockCount,
    normalPercent: formatSharePercent(normalCount, safeTotal),
    lowStockPercent: formatSharePercent(lowStockCount, safeTotal),
    outOfStockPercent: formatSharePercent(outOfStockCount, safeTotal),
  };
}

/**
 * Sorts backend top-product items by exact revenue or quantity sold without
 * converting financial strings to floating-point numbers.
 */
export function sortTopProducts<T extends TopProductItem>(
  products: readonly T[],
  metric: TopProductMetric,
): readonly T[] {
  return [...products].sort((left, right) => {
    const primaryCmp =
      metric === "quantity"
        ? compareDecimal(safeDecimal(right.quantitySold), safeDecimal(left.quantitySold))
        : compareDecimal(safeDecimal(right.netRevenue), safeDecimal(left.netRevenue));
    if (primaryCmp !== 0) {
      return primaryCmp;
    }
    const secondaryCmp =
      metric === "quantity"
        ? compareDecimal(safeDecimal(right.netRevenue), safeDecimal(left.netRevenue))
        : compareDecimal(safeDecimal(right.quantitySold), safeDecimal(left.quantitySold));
    if (secondaryCmp !== 0) {
      return secondaryCmp;
    }
    return left.name.localeCompare(right.name);
  });
}
