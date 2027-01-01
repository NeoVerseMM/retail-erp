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
  computeSalesReturnItemsHashBrowser,
  computeSimpleCashVariance,
  extractPendingHandoverFromConflictError,
  formatSuggestedIntegerFloat,
  getCurrentBusinessDateInTimezone,
  needsFloatOverrideReason,
  needsHandoverNote,
  parseIntegerCashInput,
  parseSimpleCashInput,
  resolveCounterDrawerOccupancy,
  sanitizeIntegerCashTyping,
  sha256HexSync,
  validatePosPinInput,
} from "./cash-helpers";

describe("cash management helpers and terminal storage", () => {
  it("validates simple cash count inputs strictly against currency scale", () => {
    expect(parseSimpleCashInput("50000", 0, "Opening Float")).toEqual({
      valid: true,
      normalized: "50000",
      error: null,
    });
    expect(parseSimpleCashInput("0", 0, "Opening Float")).toEqual({
      valid: true,
      normalized: "0",
      error: null,
    });
    expect(parseSimpleCashInput("-100", 0, "Opening Float").valid).toBe(false);
    expect(parseSimpleCashInput("50000.5", 0, "Opening Float").valid).toBe(false);
    expect(parseSimpleCashInput("125.50", 2, "Opening Float")).toEqual({
      valid: true,
      normalized: "125.50",
      error: null,
    });

    expect(computeSimpleCashVariance("728000", "730000", 0)).toBe("-2000");
    expect(computeSimpleCashVariance("bad", "730000", 0)).toBeNull();

    expect(sanitizeIntegerCashTyping("50,000")).toBe("50000");
    expect(sanitizeIntegerCashTyping("50,000.00")).toBe("50000");
    expect(sanitizeIntegerCashTyping("050000")).toBe("50000");
    expect(sanitizeIntegerCashTyping("0")).toBe("0");
    expect(formatSuggestedIntegerFloat("50000.00")).toBe("50000");
    expect(parseIntegerCashInput("50000", 2, "Opening Float")).toEqual({
      valid: true,
      normalized: "50000.00",
      error: null,
    });
    expect(parseIntegerCashInput("50,000", 2, "Opening Float")).toEqual({
      valid: true,
      normalized: "50000.00",
      error: null,
    });
    expect(parseIntegerCashInput("50000.50", 2, "Opening Float").valid).toBe(false);
  });

  it("detects opening float override and handover variance note requirements", () => {
    const suggestion = {
      source: "PREVIOUS_DESIGNATED_FLOAT" as const,
      suggestedOpeningFloat: "50000",
      previousSessionId: "sess-prev",
      previousSessionNumber: "CSH-MAIN-001",
      drawerDefaultOpeningFloat: "30000",
      requiresOverrideApproval: true,
    };

    expect(needsFloatOverrideReason("50000", suggestion, false, 0)).toBe(false);
    expect(needsFloatOverrideReason("60000", suggestion, false, 0)).toBe(true);
    expect(needsFloatOverrideReason("60000", suggestion, true, 0)).toBe(false);
    expect(needsFloatOverrideReason("60000", { ...suggestion, source: "NONE" }, false, 0)).toBe(
      false,
    );
    expect(
      needsFloatOverrideReason(
        "60000",
        { ...suggestion, source: "DRAWER_DEFAULT", requiresOverrideApproval: false },
        false,
        2,
      ),
    ).toBe(false);

    expect(needsHandoverNote("450000", "450000", 0)).toBe(false);
    expect(needsHandoverNote("448000", "450000", 0)).toBe(true);
    expect(needsHandoverNote("450000", null, 0)).toBe(false);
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

  it("validates 6-8 digit numeric POS PINs and parses handover conflict metadata", () => {
    expect(validatePosPinInput("482910")).toBe(true);
    expect(validatePosPinInput("12345678")).toBe(true);
    expect(validatePosPinInput("4829")).toBe(false);
    expect(validatePosPinInput("12345")).toBe(false);
    expect(validatePosPinInput("123")).toBe(false);
    expect(validatePosPinInput("123456789")).toBe(false);
    expect(validatePosPinInput("12abcd")).toBe(false);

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
      boundAt: "2026-11-26T10:00:00.000Z",
    });

    const read = readBoundTerminal();
    expect(read?.domainCode).toBe("DUWUNSTAR");
    expect(read?.terminalId).toBe("term-1");
    expect("deviceToken" in (read ?? {})).toBe(false);

    // Legacy entries with plaintext deviceToken are scrubbed on read.
    store.set(
      "retail-erp:bound-pos-terminal",
      JSON.stringify({
        domainCode: "duwunstar",
        terminalId: "term-legacy",
        terminalName: "Legacy Tablet",
        branchId: "branch-1",
        branchName: "Main Showroom",
        cashDrawerId: "drawer-1",
        cashDrawerName: "Main Drawer",
        deviceToken: "legacy-secret-token-should-be-stripped",
        boundAt: "2026-11-26T10:00:00.000Z",
      }),
    );
    const scrubbed = readBoundTerminal();
    expect(scrubbed?.terminalId).toBe("term-legacy");
    expect("deviceToken" in (scrubbed ?? {})).toBe(false);
    expect(store.get("retail-erp:bound-pos-terminal")).not.toContain("deviceToken");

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

  it("resolves counter drawer occupancy states across multi-staff single and multi-drawer shops", () => {
    const adminOpenSummary = {
      sessionId: "sess-admin-1",
      sessionNumber: "CSH-2026-00001",
      branchId: "branch-1",
      branchCode: "MAIN",
      branchName: "Main Shop",
      cashDrawerId: "drawer-main",
      cashDrawerCode: "MAIN-DRAWER",
      cashDrawerName: "Main Counter Cash Drawer",
      cashierUserId: "user-admin",
      cashierName: "Duwun Star Admin",
      businessDate: "2026-11-27",
      openedAt: "2026-11-27T08:00:00.000Z",
      isCurrentUser: false,
    };

    const defaultPolicy = {
      blindCloseForCashiers: false,
      defaultCloseReason: "END_OF_DAY" as const,
      singleDrawerQuickMode: true,
    };

    // Single-drawer shop where Admin already opened MAIN-DRAWER and Staff logs in
    const singleOccupied = resolveCounterDrawerOccupancy({
      session: null,
      activeDrawerSession: adminOpenSummary,
      openDrawerSessions: [adminOpenSummary],
      activeDrawerCount: 1,
      pendingHandover: null,
      openingFloatSuggestion: null,
      cashPolicy: defaultPolicy,
      pendingReviewCount: 0,
    });
    expect(singleOccupied.state).toBe("OCCUPIED_NO_FREE_DRAWER");
    expect(singleOccupied.canOpenNewSession).toBe(false);
    expect(singleOccupied.primaryOtherSession?.cashierName).toBe("Duwun Star Admin");
    expect(singleOccupied.freeDrawerCount).toBe(0);

    // Multi-drawer shop where MAIN-DRAWER is open by Admin and DRAWER-2 is free
    const partiallyOccupied = resolveCounterDrawerOccupancy({
      session: null,
      activeDrawerSession: null,
      openDrawerSessions: [adminOpenSummary],
      activeDrawerCount: 2,
      pendingHandover: null,
      openingFloatSuggestion: null,
      cashPolicy: defaultPolicy,
      pendingReviewCount: 0,
    });
    expect(partiallyOccupied.state).toBe("PARTIALLY_OCCUPIED_HAS_FREE_DRAWER");
    expect(partiallyOccupied.canOpenNewSession).toBe(true);
    expect(partiallyOccupied.freeDrawerCount).toBe(1);

    // Bound POS terminal pinned to MAIN-DRAWER even when a second drawer exists
    const boundOccupied = resolveCounterDrawerOccupancy(
      {
        session: null,
        activeDrawerSession: adminOpenSummary,
        openDrawerSessions: [adminOpenSummary],
        activeDrawerCount: 2,
        pendingHandover: null,
        openingFloatSuggestion: null,
        cashPolicy: defaultPolicy,
        pendingReviewCount: 0,
      },
      "drawer-main",
    );
    expect(boundOccupied.state).toBe("OCCUPIED_NO_FREE_DRAWER");
    expect(boundOccupied.canOpenNewSession).toBe(false);

    // All drawers closed
    const allClosed = resolveCounterDrawerOccupancy({
      session: null,
      activeDrawerSession: null,
      openDrawerSessions: [],
      activeDrawerCount: 1,
      pendingHandover: null,
      openingFloatSuggestion: null,
      cashPolicy: defaultPolicy,
      pendingReviewCount: 0,
    });
    expect(allClosed.state).toBe("ALL_CLOSED");
    expect(allClosed.canOpenNewSession).toBe(true);
  });
});
