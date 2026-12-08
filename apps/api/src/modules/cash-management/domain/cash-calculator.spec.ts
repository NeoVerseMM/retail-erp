import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  assertVarianceExplained,
  calculateExpectedCash,
  calculateVariance,
  normalizeSimpleCashAmount,
  resolveOpeningFloatSuggestion,
  summarizeSessionCashMovements,
} from "./cash-calculator.js";

describe("cash-calculator (Simple Cash Count Only)", () => {
  it("normalizes and validates non-negative simple cash totals against currency scale", () => {
    expect(normalizeSimpleCashAmount("50000", 0, "Opening float")).toBe("50000");
    expect(normalizeSimpleCashAmount(" 0 ", 0, "Opening float")).toBe("0");
    expect(normalizeSimpleCashAmount("125.5", 2, "Opening float")).toBe("125.50");

    expect(() => normalizeSimpleCashAmount("-100", 0, "Opening float")).toThrow(
      ValidationDomainError,
    );
    expect(() => normalizeSimpleCashAmount("50000.5", 0, "Opening float")).toThrow(
      ValidationDomainError,
    );
    expect(() => normalizeSimpleCashAmount("", 0, "Opening float")).toThrow(ValidationDomainError);
    expect(() => normalizeSimpleCashAmount("abc", 0, "Opening float")).toThrow(
      ValidationDomainError,
    );
  });

  it("summarizes all IN and OUT physical drawer movements into authoritative expected cash", () => {
    const breakdown = summarizeSessionCashMovements(
      "100000",
      [
        { movementType: "CASH_SALE", amount: "250000" },
        { movementType: "CUSTOMER_COLLECTION", amount: "75000" },
        { movementType: "OTHER_CASH_IN", amount: "20000" },
        { movementType: "CASH_REFUND", amount: "15000" },
        { movementType: "CASH_EXPENSE", amount: "12000" },
        { movementType: "SUPPLIER_PAYMENT", amount: "80000" },
        { movementType: "CASH_DROP", amount: "100000" },
        { movementType: "CASH_PAYMENT_REVERSAL", amount: "5000" },
      ],
      0,
    );

    // 100000 + 250000 + 75000 + 20000 - 15000 - 12000 - 80000 - 100000 - 5000 = 233000
    expect(breakdown.openingFloat).toBe("100000");
    expect(breakdown.cashSales).toBe("250000");
    expect(breakdown.customerCashCollections).toBe("75000");
    expect(breakdown.otherCashIn).toBe("20000");
    expect(breakdown.cashRefunds).toBe("15000");
    expect(breakdown.cashExpenses).toBe("12000");
    expect(breakdown.supplierCashPayments).toBe("80000");
    expect(breakdown.cashDrops).toBe("100000");
    expect(breakdown.cashPaymentReversals).toBe("5000");
    expect(breakdown.totalCashIn).toBe("345000");
    expect(breakdown.totalCashOut).toBe("212000");
    expect(breakdown.expectedClosingCash).toBe("233000");
    expect(
      calculateExpectedCash("100000", [{ movementType: "CASH_SALE", amount: "50000" }], 0),
    ).toBe("150000");
  });

  it("resolves opening float carry-forward from designated float or drawer default only", () => {
    const fromPrev = resolveOpeningFloatSuggestion({
      drawerDefaultOpeningFloat: "30000",
      previousDesignatedSession: {
        id: "sess-prev",
        sessionNumber: "CSH-MAIN-001",
        designatedNextFloat: "50000",
      },
      currencyScale: 0,
    });
    expect(fromPrev).toEqual({
      source: "PREVIOUS_DESIGNATED_FLOAT",
      suggestedOpeningFloat: "50000",
      previousSessionId: "sess-prev",
      previousSessionNumber: "CSH-MAIN-001",
      drawerDefaultOpeningFloat: "30000",
      requiresOverrideApproval: true,
    });

    const fromDrawer = resolveOpeningFloatSuggestion({
      drawerDefaultOpeningFloat: "30000",
      previousDesignatedSession: null,
      currencyScale: 0,
    });
    expect(fromDrawer).toEqual({
      source: "DRAWER_DEFAULT",
      suggestedOpeningFloat: "30000",
      previousSessionId: null,
      previousSessionNumber: null,
      drawerDefaultOpeningFloat: "30000",
      requiresOverrideApproval: false,
    });

    const none = resolveOpeningFloatSuggestion({
      drawerDefaultOpeningFloat: "0",
      previousDesignatedSession: null,
      currencyScale: 0,
    });
    expect(none.source).toBe("NONE");
    expect(none.requiresOverrideApproval).toBe(false);
  });

  it("computes positive, negative, and zero variances and enforces variance explanation", () => {
    const shortage = calculateVariance("230000", "233000", 0);
    expect(shortage).toBe("-3000");
    expect(() => assertVarianceExplained(shortage, "")).toThrow(ValidationDomainError);
    expect(() => assertVarianceExplained(shortage, "ab")).toThrow(ValidationDomainError);
    expect(assertVarianceExplained(shortage, "Change miscount on busy afternoon")).toBe(
      "Change miscount on busy afternoon",
    );

    const overage = calculateVariance("235000", "233000", 0);
    expect(overage).toBe("2000");
    expect(() => assertVarianceExplained(overage, null)).toThrow(ValidationDomainError);

    const exact = calculateVariance("233000", "233000", 0);
    expect(exact).toBe("0");
    expect(assertVarianceExplained(exact, null)).toBeNull();
  });
});
