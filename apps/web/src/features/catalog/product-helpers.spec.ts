import { describe, expect, it } from "vitest";
import {
  buildProductEditDraft,
  computeAvailableQuantity,
  computeBranchStockStatus,
  computeGrossMarginPercent,
  computeProductAvailability,
  HttpStatusError,
  isImageMimeType,
  isNotFoundError,
  isProductEditDirty,
  type ProductDetailRow,
} from "./product-helpers";

const SAMPLE_PRODUCT: ProductDetailRow = {
  id: "00000000-0000-0000-0000-000000000001",
  tenantId: "00000000-0000-0000-0000-000000000002",
  sku: "WIRE-2.5MM",
  barcode: "8851234567890",
  name: "THW Electrical Wire 2.5mm",
  nameSecondary: "ဝါယာကြိုး ၂.၅မမ",
  categoryId: "00000000-0000-0000-0000-000000000003",
  categoryName: "Cables",
  brandId: "00000000-0000-0000-0000-000000000004",
  brandName: "Duwun",
  baseUnitId: "00000000-0000-0000-0000-000000000005",
  baseUnitCode: "MTR",
  baseUnitName: "Meter",
  baseUnitAllowsDecimal: true,
  attachmentId: null,
  attachment: null,
  defaultSellingPrice: "1000.00",
  averageCost: "600.0000",
  taxRate: "5.00",
  isTaxExempt: false,
  reorderLevel: "10.0",
  isActive: true,
  archivedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  unitConversions: [],
  branchBalances: [
    {
      branchId: "b-1",
      branchCode: "MAIN",
      branchName: "Main Shop",
      quantityOnHand: "25.5",
      reservedQuantity: "2.5",
      updatedAt: "2026-01-02T00:00:00.000Z",
    },
  ],
};

describe("product-helpers", () => {
  it("computes exact gross margin percentages and handles zero selling price or cost", () => {
    expect(computeGrossMarginPercent("1000.00", "600.0000")).toBe("40.0");
    expect(computeGrossMarginPercent("1000.00", "0.0000")).toBeNull();
    expect(computeGrossMarginPercent("0.00", "500.0000")).toBeNull();
  });

  it("computes branch stock status, available quantity, and aggregate availability with decimals", () => {
    expect(computeBranchStockStatus("0", "10.0")).toBe("OUT_OF_STOCK");
    expect(computeBranchStockStatus("-1.5", "10.0")).toBe("OUT_OF_STOCK");
    expect(computeBranchStockStatus("10.0", "10.0")).toBe("LOW_STOCK");
    expect(computeBranchStockStatus("10.1", "10.0")).toBe("ACTIVE");
    expect(computeAvailableQuantity("25.5", "2.5")).toBe("23");

    expect(computeProductAvailability(SAMPLE_PRODUCT)).toEqual({
      status: "ACTIVE",
      totalOnHand: "25.5",
      hasBalances: true,
    });
    expect(
      computeProductAvailability({
        ...SAMPLE_PRODUCT,
        branchBalances: [],
      }),
    ).toEqual({
      status: "NEUTRAL",
      totalOnHand: "0",
      hasBalances: false,
    });
  });

  it("detects dirty edit drafts, image MIME types, and 404 HttpStatusError", () => {
    const draft = buildProductEditDraft(SAMPLE_PRODUCT);
    expect(isProductEditDirty(draft, SAMPLE_PRODUCT, undefined)).toBe(false);
    expect(
      isProductEditDirty({ ...draft, defaultSellingPrice: "1200" }, SAMPLE_PRODUCT, undefined),
    ).toBe(true);
    expect(isProductEditDirty(draft, SAMPLE_PRODUCT, "att-1")).toBe(true);

    expect(isImageMimeType("image/png")).toBe(true);
    expect(isImageMimeType("application/pdf")).toBe(false);
    expect(isNotFoundError(new HttpStatusError("Not found", 404))).toBe(true);
    expect(isNotFoundError(new HttpStatusError("Server error", 500))).toBe(false);
  });
});
