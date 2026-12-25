import { describe, expect, it } from "vitest";
import type { CounterDrawerOccupancy } from "@/features/cash/cash-helpers";
import {
  buildQuickCashTenderAmounts,
  computeNegotiatedDiscountPercent,
  deriveCartTotalsState,
  evaluateCartStockIssues,
  evaluatePosDrawerSaleGate,
  fetchRemainingPagesInChunks,
  formatCartItemCountLabel,
  isStockZeroOrLess,
  nextCheckoutIdempotencyKey,
  resolveDefaultSaleUnit,
  resolvePosStockPillDisplay,
  resolveProductAvailableStock,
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

  describe("evaluatePosDrawerSaleGate", () => {
    const baseOccupancy: CounterDrawerOccupancy = {
      state: "ALL_CLOSED",
      ownSession: null,
      primaryOtherSession: null,
      otherOpenSessions: [],
      openDrawerSessions: [],
      activeDrawerCount: 1,
      freeDrawerCount: 1,
      pendingHandover: null,
      canOpenNewSession: true,
    };

    it("does not report blocked while session query is loading", () => {
      const gate = evaluatePosDrawerSaleGate({
        occupancy: baseOccupancy,
        todayBusinessDate: "2026-12-01",
        isLoading: true,
      });
      expect(gate.blocked).toBe(false);
      expect(gate.reason).toBeNull();
    });

    it("blocks sales when cash drawer is closed", () => {
      const gate = evaluatePosDrawerSaleGate({
        occupancy: baseOccupancy,
        todayBusinessDate: "2026-12-01",
        isLoading: false,
      });
      expect(gate.blocked).toBe(true);
      expect(gate.reason).toBe("DRAWER_CLOSED");
    });

    it("allows sales when cashier has an open session for today", () => {
      const gate = evaluatePosDrawerSaleGate({
        occupancy: {
          ...baseOccupancy,
          state: "OWN_SESSION_OPEN",
          ownSession: {
            id: "sess-1",
            sessionNumber: "CSH-2026-00010",
            businessDate: "2026-12-01",
          } as CounterDrawerOccupancy["ownSession"],
          canOpenNewSession: false,
        },
        todayBusinessDate: "2026-12-01",
        isLoading: false,
      });
      expect(gate.blocked).toBe(false);
      expect(gate.reason).toBeNull();
    });

    it("blocks sales with STALE_SESSION_DATE when open session is from a prior business date", () => {
      const gate = evaluatePosDrawerSaleGate({
        occupancy: {
          ...baseOccupancy,
          state: "OWN_SESSION_OPEN",
          ownSession: {
            id: "sess-old",
            sessionNumber: "CSH-2026-00009",
            businessDate: "2026-11-30",
          } as CounterDrawerOccupancy["ownSession"],
          canOpenNewSession: false,
        },
        todayBusinessDate: "2026-12-01",
        isLoading: false,
      });
      expect(gate.blocked).toBe(true);
      expect(gate.reason).toBe("STALE_SESSION_DATE");
      expect(gate.sessionBusinessDate).toBe("2026-11-30");
      expect(gate.sessionNumber).toBe("CSH-2026-00009");
    });

    it("blocks sales with OCCUPIED_BY_OTHER, PENDING_HANDOVER, and NO_DRAWER_CONFIGURED", () => {
      expect(
        evaluatePosDrawerSaleGate({
          occupancy: {
            ...baseOccupancy,
            state: "OCCUPIED_NO_FREE_DRAWER",
            primaryOtherSession: {
              cashierName: "Ma Hnin",
              sessionNumber: "CSH-2026-00011",
            } as CounterDrawerOccupancy["primaryOtherSession"],
          },
          todayBusinessDate: "2026-12-01",
          isLoading: false,
        }),
      ).toMatchObject({
        blocked: true,
        reason: "OCCUPIED_BY_OTHER",
        occupiedByName: "Ma Hnin",
        occupiedSessionNumber: "CSH-2026-00011",
      });

      expect(
        evaluatePosDrawerSaleGate({
          occupancy: {
            ...baseOccupancy,
            state: "PENDING_HANDOVER",
            pendingHandover: {
              cashierName: "Ko Kyaw",
              sessionNumber: "CSH-2026-00008",
            } as CounterDrawerOccupancy["pendingHandover"],
          },
          todayBusinessDate: "2026-12-01",
          isLoading: false,
        }),
      ).toMatchObject({
        blocked: true,
        reason: "PENDING_HANDOVER",
        occupiedByName: "Ko Kyaw",
        occupiedSessionNumber: "CSH-2026-00008",
      });

      expect(
        evaluatePosDrawerSaleGate({
          occupancy: { ...baseOccupancy, state: "NO_DRAWER_CONFIGURED", activeDrawerCount: 0 },
          todayBusinessDate: "2026-12-01",
          isLoading: false,
        }),
      ).toMatchObject({
        blocked: true,
        reason: "NO_DRAWER_CONFIGURED",
      });
    });
  });

  describe("resolveProductAvailableStock & evaluateCartStockIssues", () => {
    const prodA = {
      id: "prod-a",
      sku: "WIRE-2.5",
      baseUnitId: "unit-mtr",
      baseUnitCode: "MTR",
      unitConversions: [{ unitId: "unit-roll", factorToBase: "90.0" }],
    };
    const prodZero = {
      id: "prod-zero",
      sku: "MCB-0",
      baseUnitId: "unit-pcs",
      baseUnitCode: "PCS",
    };

    it("resolves net available stock (onHand - reserved) and flags 0 stock", () => {
      const avail = resolveProductAvailableStock({
        branchStock: { quantityOnHand: "10.0000", reservedQuantity: "10.0000" },
        stockReady: true,
      });
      expect(avail).toBe("0.0000");
      expect(isStockZeroOrLess(avail)).toBe(true);
      expect(resolveProductAvailableStock({ stockReady: true })).toBe("0.0000");
      expect(resolveProductAvailableStock({ stockReady: false })).toBeNull();
    });

    it("blocks cart with 0 on-hand stock product and multi-UOM cumulative overflow", () => {
      const productMap = new Map([
        [prodA.id, prodA],
        [prodZero.id, prodZero],
      ]);
      const branchStockMap = new Map([
        [prodA.id, { quantityOnHand: "100.0000", reservedQuantity: "0.0000", baseUnitCode: "MTR" }],
        [
          prodZero.id,
          { quantityOnHand: "0.0000", reservedQuantity: "0.0000", baseUnitCode: "PCS" },
        ],
      ]);

      // 1 ROLL (90 MTR) + 15 MTR = 105 MTR > 100 MTR available; plus 1 PCS of 0-stock product
      const result = evaluateCartStockIssues({
        lines: [
          { productId: prodA.id, unitId: "unit-roll", quantity: "1" },
          { productId: prodA.id, unitId: "unit-mtr", quantity: "15" },
          { productId: prodZero.id, unitId: "unit-pcs", quantity: "1" },
        ],
        productMap,
        branchStockMap,
        stockReady: true,
      });

      expect(result.hasBlockingIssue).toBe(true);
      expect(result.issues).toHaveLength(2);
      expect(result.issuesByProductId.get(prodA.id)).toMatchObject({
        kind: "INSUFFICIENT_STOCK",
        availableBaseQty: "100.0000",
        requestedBaseQty: "105.0000",
      });
      expect(result.issuesByProductId.get(prodZero.id)).toMatchObject({
        kind: "OUT_OF_STOCK",
        availableBaseQty: "0.0000",
        requestedBaseQty: "1.0000",
      });
    });

    it("passes cleanly when cumulative base quantities are within available branch stock", () => {
      const productMap = new Map([[prodA.id, prodA]]);
      const branchStockMap = new Map([
        [prodA.id, { quantityOnHand: "100.0000", reservedQuantity: "5.0000", baseUnitCode: "MTR" }],
      ]);

      const result = evaluateCartStockIssues({
        lines: [
          { productId: prodA.id, unitId: "unit-roll", quantity: "1" },
          { productId: prodA.id, unitId: "unit-mtr", quantity: "5" },
        ],
        productMap,
        branchStockMap,
        stockReady: true,
      });

      expect(result.hasBlockingIssue).toBe(false);
      expect(result.issues).toHaveLength(0);
    });
  });

  describe("fetchRemainingPagesInChunks", () => {
    it("fetches pages 2..capped in bounded sequential chunks and reports truncation above maxPages", async () => {
      const batches: number[][] = [];
      let active = 0;
      let maxActive = 0;

      const result = await fetchRemainingPagesInChunks<number>({
        totalPages: 30,
        maxPages: 10,
        chunkSize: 4,
        fetchPage: async (page) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await Promise.resolve();
          active -= 1;
          if (batches.length === 0 || batches[batches.length - 1]!.length >= 4) {
            batches.push([page]);
          } else {
            batches[batches.length - 1]!.push(page);
          }
          return [page * 10];
        },
      });

      expect(maxActive).toBeLessThanOrEqual(4);
      expect(result.isTruncated).toBe(true);
      expect(result.items).toEqual([20, 30, 40, 50, 60, 70, 80, 90, 100]);
      expect(batches).toEqual([[2, 3, 4, 5], [6, 7, 8, 9], [10]]);
    });

    it("propagates errors instead of swallowing failed pages", async () => {
      await expect(
        fetchRemainingPagesInChunks<number>({
          totalPages: 4,
          chunkSize: 2,
          fetchPage: async (page) => {
            if (page === 3) {
              throw new Error("Page 3 failed");
            }
            return [page];
          },
        }),
      ).rejects.toThrow("Page 3 failed");
    });
  });

  describe("resolvePosStockPillDisplay", () => {
    it("returns null when stock is not ready", () => {
      expect(
        resolvePosStockPillDisplay({
          compactStockQty: null,
          isOutOfStock: false,
          isLowStock: false,
          stockUnitCode: "PCS",
          saleUnitCode: "PCS",
          stockOutCueLabel: "Out",
          stockLowCueLabel: "Low",
        }),
      ).toBeNull();
    });

    it("omits redundant unit suffix when stock and sale unit match for ok and low states", () => {
      expect(
        resolvePosStockPillDisplay({
          compactStockQty: "110",
          isOutOfStock: false,
          isLowStock: false,
          stockUnitCode: "UNIT",
          saleUnitCode: "UNIT",
          stockOutCueLabel: "ပြတ်",
          stockLowCueLabel: "နည်း",
        }),
      ).toEqual({ tone: "ok", label: "110" });

      expect(
        resolvePosStockPillDisplay({
          compactStockQty: "4",
          isOutOfStock: false,
          isLowStock: true,
          stockUnitCode: "PCS",
          saleUnitCode: "pcs",
          stockOutCueLabel: "ပြတ်",
          stockLowCueLabel: "နည်း",
        }),
      ).toEqual({ tone: "low", label: "နည်း · 4" });
    });

    it("retains base stock unit suffix when default sale unit differs (multi-UOM)", () => {
      expect(
        resolvePosStockPillDisplay({
          compactStockQty: "180",
          isOutOfStock: false,
          isLowStock: false,
          stockUnitCode: "MTR",
          saleUnitCode: "ROLL",
          stockOutCueLabel: "Out",
          stockLowCueLabel: "Low",
        }),
      ).toEqual({ tone: "ok", label: "180 MTR" });

      expect(
        resolvePosStockPillDisplay({
          compactStockQty: "12",
          isOutOfStock: false,
          isLowStock: true,
          stockUnitCode: "MTR",
          saleUnitCode: "ROLL",
          stockOutCueLabel: "Out",
          stockLowCueLabel: "Low",
        }),
      ).toEqual({ tone: "low", label: "Low · 12 MTR" });
    });

    it("returns compact out-of-stock pill label", () => {
      expect(
        resolvePosStockPillDisplay({
          compactStockQty: "0",
          isOutOfStock: true,
          isLowStock: false,
          stockUnitCode: "PCS",
          saleUnitCode: "PCS",
          stockOutCueLabel: "ပြတ်",
          stockLowCueLabel: "နည်း",
        }),
      ).toEqual({ tone: "oos", label: "ပြတ်" });
    });
  });
});
