import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  clearBoundTerminal,
  readBoundTerminal,
  saveBoundTerminal,
} from "../../lib/pos-terminal-storage";
import { isPosPinSession } from "../../providers/auth-session-helpers";
import {
  buildCashMovementBreakdown,
  computeClosingVariancePreview,
  computeDenominationLinesPreview,
  computeSalesReturnItemsHashBrowser,
  extractPendingHandoverFromConflictError,
  getCurrentBusinessDateInTimezone,
  sha256HexSync,
  validatePosPinInput,
} from "./cash-helpers";

describe("cash management helpers and terminal storage", () => {
  it("computes exact MMK denomination totals without floating-point drift", () => {
    const denoms = [
      { value: "10000.00", isActive: true, sortOrder: 1 },
      { value: "5000.00", isActive: true, sortOrder: 2 },
      { value: "1000.00", isActive: true, sortOrder: 3 },
      { value: "50.00", isActive: false, sortOrder: 4 },
    ];

    const preview = computeDenominationLinesPreview(
      denoms,
      { "10000.00": 5, "5000.00": 2, "1000.00": 0, "50.00": 10 },
      0,
    );
    expect(preview.totalAmount).toBe("60000");
    expect(preview.lines).toEqual([
      { value: "10000.00", quantity: 5, lineTotal: "50000" },
      { value: "5000.00", quantity: 2, lineTotal: "10000" },
      { value: "1000.00", quantity: 0, lineTotal: "0" },
    ]);

    const zeroPreview = computeDenominationLinesPreview(denoms, {}, 0);
    expect(zeroPreview.totalAmount).toBe("0");
  });

  it("computes closing variance accurately and never forces discrepancy to zero", () => {
    expect(computeClosingVariancePreview("65000", "65000.00", 0)).toEqual({
      expectedCash: "65000",
      actualCash: "65000",
      variance: "0",
      isBalanced: true,
      isShort: false,
      isOver: false,
    });

    expect(computeClosingVariancePreview("64000", "65000", 0)).toEqual({
      expectedCash: "65000",
      actualCash: "64000",
      variance: "-1000",
      isBalanced: false,
      isShort: true,
      isOver: false,
    });

    expect(computeClosingVariancePreview("66500", "65000", 0)).toEqual({
      expectedCash: "65000",
      actualCash: "66500",
      variance: "1500",
      isBalanced: false,
      isShort: false,
      isOver: true,
    });
  });

  it("summarizes all 8 cash movement types into exact IN/OUT totals", () => {
    const breakdown = buildCashMovementBreakdown(
      [
        { movementType: "CASH_SALE", direction: "IN", amount: "20000" },
        { movementType: "CUSTOMER_COLLECTION", direction: "IN", amount: "15000" },
        { movementType: "OTHER_CASH_IN", direction: "IN", amount: "5000" },
        { movementType: "CASH_EXPENSE", direction: "OUT", amount: "5000" },
        { movementType: "CASH_DROP", direction: "OUT", amount: "15000" },
        { movementType: "CASH_REFUND", direction: "OUT", amount: "2000" },
        { movementType: "SUPPLIER_PAYMENT", direction: "OUT", amount: "3000" },
        { movementType: "CASH_PAYMENT_REVERSAL", direction: "OUT", amount: "1000" },
      ],
      0,
    );

    expect(breakdown.cashSales).toBe("20000");
    expect(breakdown.customerCollections).toBe("15000");
    expect(breakdown.otherCashIn).toBe("5000");
    expect(breakdown.cashExpenses).toBe("5000");
    expect(breakdown.cashDrops).toBe("15000");
    expect(breakdown.cashRefunds).toBe("2000");
    expect(breakdown.supplierPayments).toBe("3000");
    expect(breakdown.cashPaymentReversals).toBe("1000");
    expect(breakdown.totalIn).toBe("40000");
    expect(breakdown.totalOut).toBe("26000");
  });

  it("produces canonical sales-return SHA-256 hashes matching Node crypto byte-for-byte", async () => {
    const items = [
      { invoiceItemId: "item-b", quantity: "2" },
      { invoiceItemId: "item-a", quantity: "3.25" },
    ];
    const browserHash = await computeSalesReturnItemsHashBrowser(items);
    const canonical = JSON.stringify([
      { invoiceItemId: "item-a", quantity: "3.2500" },
      { invoiceItemId: "item-b", quantity: "2.0000" },
    ]);
    const expectedNodeHash = createHash("sha256").update(canonical, "utf8").digest("hex");

    expect(browserHash).toBe(expectedNodeHash);
    expect(sha256HexSync(canonical)).toBe(expectedNodeHash);
    expect(sha256HexSync("abc")).toBe(createHash("sha256").update("abc", "utf8").digest("hex"));
  });

  it("validates 4-8 digit numeric POS PINs and parses handover conflict metadata", () => {
    expect(validatePosPinInput("4829")).toBe(true);
    expect(validatePosPinInput("12345678")).toBe(true);
    expect(validatePosPinInput("123")).toBe(false);
    expect(validatePosPinInput("123456789")).toBe(false);
    expect(validatePosPinInput("12ab")).toBe(false);

    expect(
      extractPendingHandoverFromConflictError({
        code: "HANDOVER_PENDING",
        details: [{ field: "handoverFromSessionId", message: "sess-1", code: "CSH-001" }],
      }),
    ).toEqual({ sessionId: "sess-1", sessionNumber: "CSH-001" });

    expect(extractPendingHandoverFromConflictError({ code: "OTHER" })).toBeNull();
    expect(isPosPinSession({ sessionKind: "POS_PIN" })).toBe(true);
    expect(isPosPinSession({ sessionKind: "PASSWORD" })).toBe(false);
  });

  it("reads, persists, clears, and guards bound terminal storage safely", () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
          removeItem: (k: string) => {
            store.delete(k);
          },
        },
        dispatchEvent: () => true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, "CustomEvent", {
      value: class CustomEventPolyfill {
        readonly type: string;
        constructor(type: string) {
          this.type = type;
        }
      },
      configurable: true,
    });

    expect(readBoundTerminal()).toBeNull();

    saveBoundTerminal({
      domainCode: " duwunstar ",
      terminalId: "term-1",
      terminalName: "Counter Tablet #1",
      branchId: "branch-1",
      branchName: "Main Showroom",
      cashDrawerId: "drawer-1",
      cashDrawerName: "Main Drawer",
      deviceToken: "secret-device-token-12345",
      boundAt: "2026-11-26T10:00:00.000Z",
    });

    const read = readBoundTerminal();
    expect(read?.domainCode).toBe("DUWUNSTAR");
    expect(read?.terminalId).toBe("term-1");

    store.set("retail-erp:bound-pos-terminal", "{corrupt-json");
    expect(readBoundTerminal()).toBeNull();

    clearBoundTerminal();
    expect(readBoundTerminal()).toBeNull();
  });

  it("formats current business date in tenant timezone", () => {
    // 2026-11-26T18:00:00.000Z is 2026-11-27 00:30:00 in Asia/Yangon (UTC+6:30)
    const utcEvening = new Date("2026-11-26T18:00:00.000Z");
    expect(getCurrentBusinessDateInTimezone("Asia/Yangon", utcEvening)).toBe("2026-11-27");
    expect(getCurrentBusinessDateInTimezone("UTC", utcEvening)).toBe("2026-11-26");
    expect(getCurrentBusinessDateInTimezone("Invalid/Zone", utcEvening)).toBe("2026-11-27");
  });
});
