import { describe, expect, it } from "vitest";
import {
  buildQuickCashTenderAmounts,
  computeNegotiatedDiscountPercent,
  deriveCartTotalsState,
  formatCartItemCountLabel,
  nextCheckoutIdempotencyKey,
  resolveDefaultSaleUnit,
  resolveProductUnitPrice,
  stepQuantity,
} from "./pos-helpers";

describe("pos-helpers", () => {
  describe("formatCartItemCountLabel", () => {
    it("formats 0, 1, 2, and 12 items in English", () => {
      expect(formatCartItemCountLabel(0, "item", "items")).toBe("0 items");
      expect(formatCartItemCountLabel(1, "item", "items")).toBe("1 item");
      expect(formatCartItemCountLabel(2, "item", "items")).toBe("2 items");
      expect(formatCartItemCountLabel(12, "item", "items")).toBe("12 items");
    });

    it("formats 0, 1, 2, and 12 items in Myanmar", () => {
      expect(formatCartItemCountLabel(0, "မျိုး", "မျိုး")).toBe("0 မျိုး");
      expect(formatCartItemCountLabel(1, "မျိုး", "မျိုး")).toBe("1 မျိုး");
      expect(formatCartItemCountLabel(2, "မျိုး", "မျိုး")).toBe("2 မျိုး");
      expect(formatCartItemCountLabel(12, "မျိုး", "မျိုး")).toBe("12 မျိုး");
    });
  });

  describe("deriveCartTotalsState", () => {
    it("returns empty when no items are selected", () => {
      expect(
        deriveCartTotalsState({
          itemCount: 0,
          hasPreview: true,
          isFresh: true,
          isCalculating: false,
        }),
      ).toBe("empty");
    });

    it("returns calculated when a fresh server preview matches current inputs", () => {
      expect(
        deriveCartTotalsState({
          itemCount: 2,
          hasPreview: true,
          isFresh: true,
          isCalculating: false,
        }),
      ).toBe("calculated");
    });

    it("returns calculating while awaiting server preview updates", () => {
      expect(
        deriveCartTotalsState({
          itemCount: 1,
          hasPreview: false,
          isFresh: false,
          isCalculating: true,
        }),
      ).toBe("calculating");
    });

    it("returns uncalculated when cart lines exist without any server preview yet", () => {
      expect(
        deriveCartTotalsState({
          itemCount: 1,
          hasPreview: false,
          isFresh: false,
          isCalculating: false,
        }),
      ).toBe("uncalculated");
    });

    it("returns stale when cart lines changed after an earlier server preview", () => {
      expect(
        deriveCartTotalsState({
          itemCount: 2,
          hasPreview: true,
          isFresh: false,
          isCalculating: false,
        }),
      ).toBe("stale");
    });
  });

  describe("stepQuantity", () => {
    it("increments and decrements quantities while clamping minimum to 1", () => {
      expect(stepQuantity("2", 1)).toBe("3");
      expect(stepQuantity("1.5", 1)).toBe("2.5");
      expect(stepQuantity("2", -1)).toBe("1");
      expect(stepQuantity("1", -1)).toBe("1");
      expect(stepQuantity("0.5", -1)).toBe("1");
      expect(stepQuantity("abc", 1)).toBe("1");
    });
  });

  describe("computeNegotiatedDiscountPercent", () => {
    it("computes negotiated percentage discount and ignores non-discounts or invalid inputs", () => {
      expect(computeNegotiatedDiscountPercent("10000", "9500")).toBe("5.0");
      expect(computeNegotiatedDiscountPercent("10000", "10000")).toBeNull();
      expect(computeNegotiatedDiscountPercent("10000", "12000")).toBeNull();
      expect(computeNegotiatedDiscountPercent("10000", "")).toBeNull();
      expect(computeNegotiatedDiscountPercent("0", "0")).toBeNull();
      expect(computeNegotiatedDiscountPercent("10000", "bad")).toBeNull();
    });
  });

  describe("resolveProductUnitPrice", () => {
    const mockProduct = {
      baseUnitId: "unit-meter",
      defaultSellingPrice: "650.00",
      unitConversions: [
        {
          unitId: "unit-roll",
          factorToBase: "90.0",
          defaultUnitPrice: "57000.00",
        },
        {
          unitId: "unit-pack",
          factorToBase: "10.0",
          defaultUnitPrice: null,
        },
      ],
    };

    it("returns base selling price when unitId is baseUnitId or empty", () => {
      expect(resolveProductUnitPrice(mockProduct, "unit-meter")).toBe("650.00");
      expect(resolveProductUnitPrice(mockProduct, "")).toBe("650.00");
    });

    it("returns explicit defaultUnitPrice when configured on conversion unit", () => {
      expect(resolveProductUnitPrice(mockProduct, "unit-roll")).toBe("57000.00");
    });

    it("calculates defaultSellingPrice * factorToBase when conversion defaultUnitPrice is null and respects currencyScale", () => {
      expect(resolveProductUnitPrice(mockProduct, "unit-pack")).toBe("6500.00");
      const yardProduct = {
        baseUnitId: "unit-meter",
        defaultSellingPrice: "1000.00",
        unitConversions: [
          { unitId: "unit-yard", factorToBase: "0.914500", defaultUnitPrice: null },
        ],
      };
      expect(resolveProductUnitPrice(yardProduct, "unit-yard", 0)).toBe("915.00");
      expect(resolveProductUnitPrice(yardProduct, "unit-yard", 2)).toBe("914.50");
    });

    it("falls back to defaultSellingPrice when unitId is unknown or product is undefined", () => {
      expect(resolveProductUnitPrice(mockProduct, "unit-unknown")).toBe("650.00");
      expect(resolveProductUnitPrice(undefined, "unit-meter")).toBe("");
    });

    it("resolves prices cleanly across multi-UOM switches (MTR <-> ROLL <-> BDL and PCS <-> BOX <-> CTN)", () => {
      const wireProduct = {
        baseUnitId: "unit-mtr",
        baseUnitCode: "MTR",
        defaultSellingPrice: "3900.00",
        unitConversions: [
          {
            unitId: "unit-roll",
            unitCode: "ROLL",
            factorToBase: "90.0",
            defaultUnitPrice: "332000.00",
            isDefaultSaleUnit: true,
          },
          {
            unitId: "unit-bdl",
            unitCode: "BDL",
            factorToBase: "450.0",
            defaultUnitPrice: "1594000.00",
            isDefaultSaleUnit: false,
          },
        ],
      };

      expect(resolveProductUnitPrice(wireProduct, "unit-mtr")).toBe("3900.00");
      expect(resolveProductUnitPrice(wireProduct, "unit-roll")).toBe("332000.00");
      expect(resolveProductUnitPrice(wireProduct, "unit-bdl")).toBe("1594000.00");

      const ledProduct = {
        baseUnitId: "unit-pcs",
        baseUnitCode: "PCS",
        defaultSellingPrice: "9600.00",
        unitConversions: [
          {
            unitId: "unit-box",
            unitCode: "BOX",
            factorToBase: "10.0",
            defaultUnitPrice: "91200.00",
            isDefaultSaleUnit: false,
          },
          {
            unitId: "unit-ctn",
            unitCode: "CTN",
            factorToBase: "50.0",
            defaultUnitPrice: "436800.00",
            isDefaultSaleUnit: false,
          },
        ],
      };

      expect(resolveProductUnitPrice(ledProduct, "unit-pcs")).toBe("9600.00");
      expect(resolveProductUnitPrice(ledProduct, "unit-box")).toBe("91200.00");
      expect(resolveProductUnitPrice(ledProduct, "unit-ctn")).toBe("436800.00");
    });
  });

  describe("resolveDefaultSaleUnit", () => {
    it("prefers conversion flagged isDefaultSaleUnit and falls back to base unit", () => {
      const wireProduct = {
        baseUnitId: "unit-mtr",
        baseUnitCode: "MTR",
        defaultSellingPrice: "3900.00",
        unitConversions: [
          {
            unitId: "unit-roll",
            unitCode: "ROLL",
            factorToBase: "90.0",
            defaultUnitPrice: "332000.00",
            isDefaultSaleUnit: true,
          },
        ],
      };
      expect(resolveDefaultSaleUnit(wireProduct)).toEqual({
        unitId: "unit-roll",
        unitCode: "ROLL",
        unitPrice: "332000.00",
      });

      const bulbProduct = {
        baseUnitId: "unit-pcs",
        baseUnitCode: "PCS",
        defaultSellingPrice: "9600.00",
        unitConversions: [
          {
            unitId: "unit-box",
            unitCode: "BOX",
            factorToBase: "10.0",
            defaultUnitPrice: "91200.00",
            isDefaultSaleUnit: false,
          },
        ],
      };
      expect(resolveDefaultSaleUnit(bulbProduct)).toEqual({
        unitId: "unit-pcs",
        unitCode: "PCS",
        unitPrice: "9600.00",
      });

      expect(resolveDefaultSaleUnit(undefined)).toEqual({
        unitId: "",
        unitCode: "",
        unitPrice: "",
      });
    });
  });

  describe("nextCheckoutIdempotencyKey", () => {
    it("reuses key for identical cart signature and mints new key when signature changes", () => {
      let seq = 0;
      const mint = () => `key-${++seq}`;
      const first = nextCheckoutIdempotencyKey(null, "sig-a", null, mint);
      expect(first).toEqual({ key: "key-1", signature: "sig-a" });

      const retry = nextCheckoutIdempotencyKey(first.signature, "sig-a", first.key, mint);
      expect(retry).toEqual({ key: "key-1", signature: "sig-a" });

      const edited = nextCheckoutIdempotencyKey(retry.signature, "sig-b", retry.key, mint);
      expect(edited).toEqual({ key: "key-2", signature: "sig-b" });
    });
  });

  describe("buildQuickCashTenderAmounts", () => {
    it("generates deduplicated exact and rounded-up MMK banknote chips", () => {
      expect(buildQuickCashTenderAmounts("13500", 0)).toEqual([
        "13500",
        "14000",
        "15000",
        "20000",
        "50000",
      ]);
      expect(buildQuickCashTenderAmounts("50000", 0)).toEqual(["50000", "60000", "100000"]);
      expect(buildQuickCashTenderAmounts("100000", 0)).toEqual(["100000"]);
      expect(buildQuickCashTenderAmounts("0", 0)).toEqual([]);
    });
  });
});
