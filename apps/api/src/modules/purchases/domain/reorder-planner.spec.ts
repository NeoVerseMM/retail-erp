import { describe, expect, it } from "vitest";
import { planReorderSuggestions, type ReorderCandidateInput } from "./reorder-planner.js";

function makeCandidate(overrides: Partial<ReorderCandidateInput> = {}): ReorderCandidateInput {
  return {
    branchId: "branch-1",
    branchCode: "MAIN",
    branchName: "Main Shop",
    branchNameSecondary: null,
    productId: "prod-1",
    sku: "WIRE-2.5MM",
    productName: "THW Electrical Wire 2.5mm",
    productNameSecondary: null,
    baseUnitId: "unit-mtr",
    baseUnitCode: "MTR",
    baseUnitAllowsDecimal: true,
    purchaseUnitId: "unit-roll",
    purchaseUnitCode: "ROLL",
    purchaseUnitAllowsDecimal: false,
    purchaseUnitConversionFactor: "90.000000",
    quantityOnHand: "40.0000",
    reservedQuantity: "10.0000",
    openOnOrderBaseQuantity: "0.0000",
    reorderLevel: "100.0000",
    averageCost: "500.0000",
    preferredSupplier: {
      supplierId: "sup-1",
      supplierCode: "SUP-001",
      supplierName: "Yangon Electrical",
      supplierProductCode: "YEW-25",
      lastPurchasePrice: "550.0000",
      leadTimeDays: 3,
      isPreferred: true,
    },
    ...overrides,
  };
}

describe("reorder-planner", () => {
  it("converts base shortfall into discrete default purchase units and base unit price into purchase unit cost", () => {
    // available = 40 - 10 = 30 MTR; target = 2 * 100 = 200 MTR; need = 170 MTR
    // purchase unit = ROLL (90 MTR, discrete) -> ceil(170 / 90) = 2 ROLL (= 180 MTR)
    // lastPurchasePrice = 550.0000/MTR * 90 = 49,500.00/ROLL -> lineTotal = 99,000.00
    const result = planReorderSuggestions([makeCandidate()], { currencyScale: 2 });

    expect(result.summary).toEqual({
      totalLowStockItems: 1,
      readyToOrderItems: 1,
      missingSupplierItems: 0,
      coveredByOpenPoItems: 0,
      supplierGroupCount: 1,
      estimatedTotalAmount: "99000.00",
    });

    expect(result.groups).toHaveLength(1);
    const item = result.groups[0]!.items[0]!;
    expect(item.availableQuantity).toBe("30.0000");
    expect(item.shortfallQuantity).toBe("70.0000");
    expect(item.suggestedUnitCode).toBe("ROLL");
    expect(item.suggestedOrderQuantity).toBe("2.0000");
    expect(item.suggestedBaseQuantity).toBe("180.0000");
    expect(item.suggestedUnitCost).toBe("49500.00");
    expect(item.estimatedLineTotal).toBe("99000.00");
  });

  it("excludes items already covered by open POs unless includeCovered is true", () => {
    const covered = makeCandidate({
      quantityOnHand: "30.0000",
      reservedQuantity: "0.0000",
      openOnOrderBaseQuantity: "90.0000", // projected = 120 > reorderLevel 100
    });

    const excluded = planReorderSuggestions([covered]);
    expect(excluded.summary.totalLowStockItems).toBe(0);
    expect(excluded.groups).toHaveLength(0);

    const included = planReorderSuggestions([covered], { includeCovered: true });
    expect(included.summary.coveredByOpenPoItems).toBe(1);
    expect(included.coveredItems[0]?.status).toBe("COVERED_BY_OPEN_PO");
    expect(included.coveredItems[0]?.suggestedOrderQuantity).toBe("0.0000");
  });

  it("separates missing-supplier products into unassignedItems and falls back to averageCost", () => {
    const missing = makeCandidate({
      productId: "prod-2",
      sku: "SW-001",
      purchaseUnitId: null,
      purchaseUnitCode: null,
      purchaseUnitAllowsDecimal: null,
      purchaseUnitConversionFactor: null,
      baseUnitAllowsDecimal: false,
      quantityOnHand: "2.0000",
      reservedQuantity: "0.0000",
      reorderLevel: "10.0000",
      averageCost: "1200.0000",
      preferredSupplier: null,
    });

    const result = planReorderSuggestions([missing]);
    expect(result.summary.missingSupplierItems).toBe(1);
    expect(result.summary.readyToOrderItems).toBe(0);
    expect(result.unassignedItems).toHaveLength(1);
    expect(result.unassignedItems[0]).toMatchObject({
      sku: "SW-001",
      status: "MISSING_SUPPLIER",
      suggestedOrderQuantity: "18.0000",
      suggestedUnitCost: "1200.00",
      estimatedLineTotal: "21600.00",
    });
  });
});
