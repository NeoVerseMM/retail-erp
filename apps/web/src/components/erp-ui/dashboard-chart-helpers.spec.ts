import { describe, expect, it } from "vitest";
import {
  aggregateTrendPoints,
  buildPaymentMixSlices,
  computeInventoryHealth,
  sortTopProducts,
} from "./dashboard-chart-helpers";

describe("dashboard-chart-helpers", () => {
  it("aggregates daily trend points cleanly across daily, weekly, and monthly views", () => {
    const sample = [
      {
        date: "2026-10-30",
        netSales: "10000.00",
        collectedPayments: "8000.00",
        expenses: "1500.00",
      },
      {
        date: "2026-10-31",
        netSales: "5000.00",
        collectedPayments: "5000.00",
        expenses: "500.00",
      },
      {
        date: "2026-11-02",
        netSales: "22500.00",
        collectedPayments: "15000.00",
        expenses: "2000.00",
      },
    ];

    const daily = aggregateTrendPoints(sample, "DAILY");
    expect(daily).toHaveLength(3);
    expect(daily[0]?.rangeLabel).toBe("2026-10-30");

    // 2026-10-30 (Fri) and 2026-10-31 (Sat) share ISO week starting 2026-10-26 (Mon);
    // 2026-11-02 (Mon) starts the next ISO week.
    const weekly = aggregateTrendPoints(sample, "WEEKLY");
    expect(weekly).toHaveLength(2);
    expect(weekly[0]?.date).toBe("2026-10-26");
    expect(weekly[0]?.netSales).toBe("15000.00");
    expect(weekly[0]?.collectedPayments).toBe("13000.00");
    expect(weekly[0]?.expenses).toBe("2000.00");
    expect(weekly[1]?.date).toBe("2026-11-02");
    expect(weekly[1]?.netSales).toBe("22500.00");

    const monthly = aggregateTrendPoints(sample, "MONTHLY");
    expect(monthly).toHaveLength(2);
    expect(monthly[0]?.date).toBe("2026-10");
    expect(monthly[0]?.netSales).toBe("15000.00");
    expect(monthly[1]?.date).toBe("2026-11");
    expect(monthly[1]?.netSales).toBe("22500.00");
  });

  it("normalizes canonical payment mix slices and calculates percentages via exact Decimal math", () => {
    const result = buildPaymentMixSlices(
      [
        { method: "CASH", amount: "750000.00", count: 12 },
        { method: "BANK_TRANSFER", amount: "250000.00", count: 4 },
      ],
      (method) => method,
    );

    expect(result.totalAmount).toBe("1000000.00");
    expect(result.totalCount).toBe(16);
    expect(result.slices).toHaveLength(4);
    expect(result.slices[0]?.percent).toBe("75.0");
    expect(result.slices[1]?.percent).toBe("25.0");
    expect(result.slices[2]?.amount).toBe("0.00");
    expect(result.slices[3]?.amount).toBe("0.00");
  });

  it("assigns distinct design token colors to active MMQR and KPAY payment slices", () => {
    const result = buildPaymentMixSlices(
      [
        { method: "CASH", amount: "500000.00", count: 5 },
        { method: "MMQR", amount: "300000.00", count: 3 },
        { method: "KPAY", amount: "200000.00", count: 2 },
      ],
      (method) => method,
    );

    const mmqrSlice = result.slices.find((s) => s.method === "MMQR");
    const kpaySlice = result.slices.find((s) => s.method === "KPAY");
    expect(mmqrSlice?.colorVar).toBe("var(--accent-primary)");
    expect(mmqrSlice?.percent).toBe("30.0");
    expect(kpaySlice?.colorVar).toBe("var(--status-success-fg)");
    expect(kpaySlice?.percent).toBe("20.0");
  });

  it("hides disabled zero-revenue payment methods while retaining disabled methods with historical revenue", () => {
    const result = buildPaymentMixSlices(
      [
        { method: "CASH", amount: "70000.00", count: 7 },
        { method: "CARD", amount: "30000.00", count: 3 },
      ],
      (method) => (method === "BANK_TRANSFER" ? "AYA Pay" : method),
      (method) => method !== "MMQR" && method !== "CARD",
    );

    // MMQR is disabled with 0 revenue -> hidden; CARD is disabled with 30,000 revenue -> retained; BANK_TRANSFER enabled -> custom label
    expect(result.slices.map((s) => s.method)).not.toContain("MMQR");
    expect(result.slices.find((s) => s.method === "CARD")?.amount).toBe("30000.00");
    expect(result.slices.find((s) => s.method === "BANK_TRANSFER")?.label).toBe("AYA Pay");
  });

  it("reconciles normal, low stock, and out of stock SKU buckets against totalSkus", () => {
    const health = computeInventoryHealth({
      totalSkus: 20,
      lowStockCount: 6,
      rows: [
        { quantityOnHand: "0.0" },
        { quantityOnHand: "-2.0" },
        { quantityOnHand: "5.0" },
        { quantityOnHand: "100.0" },
      ],
    });

    expect(health.outOfStockCount).toBe(2);
    expect(health.lowStockCount).toBe(4);
    expect(health.normalCount).toBe(14);
    expect(health.normalPercent).toBe("70.0");
    expect(health.lowStockPercent).toBe("20.0");
    expect(health.outOfStockPercent).toBe("10.0");
  });

  it("sorts top products cleanly by revenue or quantity sold", () => {
    const items = [
      {
        productId: "p1",
        sku: "SKU-1",
        name: "High Price Bulb",
        nameSecondary: null,
        baseUnitName: "PCS",
        quantitySold: "5.0",
        netRevenue: "250000.00",
      },
      {
        productId: "p2",
        sku: "SKU-2",
        name: "Bulk Cable",
        nameSecondary: null,
        baseUnitName: "MTR",
        quantitySold: "180.0",
        netRevenue: "120000.00",
      },
    ];

    expect(sortTopProducts(items, "revenue").map((p) => p.productId)).toEqual(["p1", "p2"]);
    expect(sortTopProducts(items, "quantity").map((p) => p.productId)).toEqual(["p2", "p1"]);
  });
});
