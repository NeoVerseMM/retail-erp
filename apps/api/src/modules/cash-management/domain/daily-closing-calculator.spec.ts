import { describe, expect, it } from "vitest";
import {
  buildNonCashReconciliation,
  calculateDailyCashReconciliation,
  type DailyClosingSessionInput,
} from "./daily-closing-calculator.js";

function makeSession(overrides: Partial<DailyClosingSessionInput>): DailyClosingSessionInput {
  return {
    id: "sess-1",
    sessionNumber: "CS-0001",
    cashDrawerId: "drawer-1",
    cashDrawerCode: "MAIN",
    cashDrawerName: "Main Drawer",
    cashierUserId: "user-1",
    cashierName: "Senior Cashier",
    status: "CLOSED",
    openedAt: new Date("2026-11-26T02:00:00Z"),
    closedAt: new Date("2026-11-26T06:00:00Z"),
    closeReason: "END_OF_DAY",
    openingFloat: "200000.00",
    handoverFromSessionId: null,
    handoverDifference: null,
    expectedClosingCash: "200000.00",
    actualClosingCash: "200000.00",
    cashVariance: "0.00",
    varianceReason: null,
    salesCount: 0,
    salesTotal: "0.00",
    paymentsByMethod: [],
    movements: [],
    ...overrides,
  };
}

describe("daily-closing-calculator", () => {
  it("handles empty day with zero totals", () => {
    const res = calculateDailyCashReconciliation([], 0);
    expect(res.sessionCount).toBe(0);
    expect(res.openingCashTotal).toBe("0");
    expect(res.expectedClosingCash).toBe("0");
    expect(res.actualClosingCash).toBe("0");
    expect(res.cashVariance).toBe("0");
    expect(res.cashierSummaries).toEqual([]);
  });

  it("avoids double-counting handover chains while preserving cash variance math", () => {
    // Session 1: Opens 200,000, Cash Sale +50,000, Cash Drop -50,000 => Expected 200,000.
    // Closes HANDOVER with actual 198,000 (variance -2,000).
    const s1 = makeSession({
      id: "s1",
      sessionNumber: "CS-0001",
      cashierUserId: "u1",
      cashierName: "Senior Cashier",
      closeReason: "HANDOVER",
      openingFloat: "200000",
      expectedClosingCash: "200000",
      actualClosingCash: "198000",
      cashVariance: "-2000",
      varianceReason: "Short 2,000 change error",
      salesCount: 2,
      salesTotal: "80000",
      paymentsByMethod: [
        { paymentMethod: "CASH", count: 1, totalAmount: "50000" },
        { paymentMethod: "MMQR", count: 1, totalAmount: "30000" },
      ],
      movements: [
        { movementType: "CASH_SALE", amount: "50000" },
        { movementType: "CASH_DROP", amount: "50000" },
      ],
    });

    // Session 2: Handover from s1, counts 199,000 on opening (+1,000 handover difference).
    // Cash sale +30,000, Cash refund -5,000 => Expected 224,000, closes exact 224,000 (variance 0).
    // Whole day reconciliation:
    //   Opening = 200,000
    //   Cash In = 50,000 + 30,000 = 80,000
    //   Cash Out = 50,000 (drop) + 5,000 (refund) = 55,000
    //   Expected Closing = 200,000 + 80,000 - 55,000 = 225,000
    //   Actual Closing = 224,000 (terminal session s2 only!)
    //   Day Variance = 224,000 - 225,000 = -1,000 == (-2,000 + 1,000 + 0)
    const s2 = makeSession({
      id: "s2",
      sessionNumber: "CS-0002",
      cashierUserId: "u2",
      cashierName: "Junior Cashier",
      closeReason: "END_OF_DAY",
      openingFloat: "199000",
      handoverFromSessionId: "s1",
      handoverDifference: "1000",
      expectedClosingCash: "224000",
      actualClosingCash: "224000",
      cashVariance: "0",
      salesCount: 1,
      salesTotal: "50000",
      paymentsByMethod: [
        { paymentMethod: "CASH", count: 1, totalAmount: "30000" },
        { paymentMethod: "KPAY", count: 1, totalAmount: "20000" },
      ],
      movements: [
        { movementType: "CASH_SALE", amount: "30000" },
        { movementType: "CASH_REFUND", amount: "5000" },
      ],
    });

    const res = calculateDailyCashReconciliation([s1, s2], 0);
    expect(res.sessionCount).toBe(2);
    expect(res.openSessionCount).toBe(0);
    expect(res.unreviewedSessionCount).toBe(2);
    expect(res.openingCashTotal).toBe("200000");
    expect(res.drawerCashInTotal).toBe("80000");
    expect(res.drawerCashOutTotal).toBe("55000");
    expect(res.cashDropsTotal).toBe("50000");
    expect(res.expectedClosingCash).toBe("225000");
    expect(res.actualClosingCash).toBe("224000");
    expect(res.cashVariance).toBe("-1000");
    expect(res.cashierSummaries).toHaveLength(2);
    expect(res.cashierSummaries[0]!.cashierName).toBe("Junior Cashier");
    expect(res.cashierSummaries[0]!.handoverDifferenceTotal).toBe("1000");
    expect(res.cashierSummaries[1]!.cashVariance).toBe("-2000");
  });

  it("defers actualClosingCash and cashVariance while any session remains OPEN", () => {
    const s1 = makeSession({
      id: "s1",
      status: "OPEN",
      closedAt: null,
      closeReason: null,
      expectedClosingCash: null,
      actualClosingCash: null,
      cashVariance: null,
      movements: [{ movementType: "OTHER_CASH_IN", amount: "10000" }],
    });

    const res = calculateDailyCashReconciliation([s1], 0);
    expect(res.openSessionCount).toBe(1);
    expect(res.otherCashInTotal).toBe("10000");
    expect(res.expectedClosingCash).toBe("210000");
    expect(res.actualClosingCash).toBeNull();
    expect(res.cashVariance).toBeNull();
    expect(res.cashierSummaries[0]!.expectedClosingCash).toBe("210000");
    expect(res.cashierSummaries[0]!.actualClosingCash).toBeNull();
  });

  it("aggregates non-cash payment methods separately from CASH/CREDIT_NOTE/LOYALTY", () => {
    const rows = buildNonCashReconciliation(
      [
        { paymentMethod: "CASH", count: 5, totalAmount: "100000" },
        { paymentMethod: "MMQR", count: 2, totalAmount: "45000" },
        { paymentMethod: "KPAY", count: 1, totalAmount: "20000" },
      ],
      [
        { paymentMethod: "MMQR", count: 1, totalAmount: "15000" },
        { paymentMethod: "CREDIT_NOTE", count: 1, totalAmount: "5000" },
        { paymentMethod: "LOYALTY", count: 1, totalAmount: "1000" },
      ],
      0,
    );
    expect(rows).toEqual([
      { paymentMethod: "KPAY", count: 1, totalAmount: "20000" },
      { paymentMethod: "MMQR", count: 3, totalAmount: "60000" },
    ]);
  });

  it("tracks REJECTED session counts and managerReviewStatus cleanly", () => {
    expect(calculateDailyCashReconciliation([], 0).managerReviewStatus).toBe("NO_SESSIONS");

    const reviewed = makeSession({ id: "s-rev", status: "REVIEWED" });
    const closed = makeSession({ id: "s-cls", status: "CLOSED" });
    const closedWithVar = makeSession({
      id: "s-var",
      status: "CLOSED",
      cashVariance: "-1000.00",
    });
    const rejected = makeSession({ id: "s-rej", status: "REJECTED" });

    const allReviewed = calculateDailyCashReconciliation([reviewed], 0);
    expect(allReviewed.rejectedSessionCount).toBe(0);
    expect(allReviewed.unreviewedSessionCount).toBe(0);
    expect(allReviewed.managerReviewStatus).toBe("ALL_APPROVED");

    const pending = calculateDailyCashReconciliation([reviewed, closed], 0);
    expect(pending.rejectedSessionCount).toBe(0);
    expect(pending.unreviewedSessionCount).toBe(1);
    expect(pending.managerReviewStatus).toBe("PENDING_REVIEW");

    const pendingVariance = calculateDailyCashReconciliation([reviewed, closedWithVar], 0);
    expect(pendingVariance.managerReviewStatus).toBe("PENDING_VARIANCE_REVIEW");

    const hasRejected = calculateDailyCashReconciliation([reviewed, closed, rejected], 0);
    expect(hasRejected.rejectedSessionCount).toBe(1);
    expect(hasRejected.unreviewedSessionCount).toBe(2);
    expect(hasRejected.managerReviewStatus).toBe("REJECTED");
  });
});
