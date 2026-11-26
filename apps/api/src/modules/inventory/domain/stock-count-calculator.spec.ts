import { describe, expect, it } from "vitest";
import {
  computeCountLineVariance,
  parseCountedUnitQuantity,
  rankCycleCountCandidates,
} from "./stock-count-calculator.js";

describe("stock-count-calculator", () => {
  it("accepts zero and positive 4-dp quantities while rejecting negative or excessive precision", () => {
    expect(parseCountedUnitQuantity("0", false).toString()).toBe("0");
    expect(parseCountedUnitQuantity("3.25", true).toString()).toBe("3.25");
    expect(parseCountedUnitQuantity("1.1255", true).toString()).toBe("1.1255");

    expect(() => parseCountedUnitQuantity("-1", true)).toThrowError(/cannot be negative/i);
    expect(() => parseCountedUnitQuantity("1.5", false)).toThrowError(/does not allow fractional/i);
    expect(() => parseCountedUnitQuantity("1.12345", true)).toThrowError(
      /cannot have more than 4/i,
    );
  });

  it("computes exact 10-dp variance and 2-dp valuation impact", () => {
    const res = computeCountLineVariance({
      countedBaseQuantity: "2.9718",
      systemQuantitySnapshot: "5.0000000000",
      unitCostSnapshot: "1000.0000",
    });
    expect(res).toEqual({
      varianceBaseQuantity: "-2.0282",
      varianceValue: "-2028.20",
      hasVariance: true,
    });

    const exactMatch = computeCountLineVariance({
      countedBaseQuantity: "5",
      systemQuantitySnapshot: "5.0000",
      unitCostSnapshot: "1000.0000",
    });
    expect(exactMatch).toEqual({
      varianceBaseQuantity: "0.0000",
      varianceValue: "0.00",
      hasVariance: false,
    });
  });

  it("ranks high-value, fast-moving, and mismatched SKUs ahead of low-priority items", () => {
    const ranked = rankCycleCountCandidates(
      [
        {
          productId: "p-slow",
          sku: "CLIP-1",
          name: "Cable Clip",
          nameSecondary: null,
          categoryName: "Clips",
          baseUnitCode: "PCS",
          quantityOnHand: "20.0000",
          averageCost: "50.0000",
          movementCount30d: 0,
          mismatchCount90d: 0,
          lastCountedAt: new Date("2026-11-25T00:00:00Z"),
          daysSinceLastCount: 1,
        },
        {
          productId: "p-top",
          sku: "THW-2.5",
          name: "Copper Wire",
          nameSecondary: null,
          categoryName: "Wires",
          baseUnitCode: "MTR",
          quantityOnHand: "500.0000",
          averageCost: "1200.0000",
          movementCount30d: 18,
          mismatchCount90d: 2,
          lastCountedAt: null,
          daysSinceLastCount: null,
        },
        {
          productId: "p-mismatch",
          sku: "SW-01",
          name: "Wall Switch",
          nameSecondary: null,
          categoryName: "Switches",
          baseUnitCode: "PCS",
          quantityOnHand: "10.0000",
          averageCost: "2000.0000",
          movementCount30d: 4,
          mismatchCount90d: 3,
          lastCountedAt: null,
          daysSinceLastCount: null,
        },
      ],
      2,
    );

    expect(ranked).toHaveLength(2);
    expect(ranked[0]?.productId).toBe("p-top");
    expect(ranked[0]?.priorityReasons).toEqual(
      expect.arrayContaining(["HIGH_VALUE", "FAST_MOVING", "FREQUENT_MISMATCH", "OVERDUE_COUNT"]),
    );
    expect(ranked[1]?.productId).toBe("p-mismatch");
    expect(ranked[1]?.priorityReasons).toContain("FREQUENT_MISMATCH");
  });
});
