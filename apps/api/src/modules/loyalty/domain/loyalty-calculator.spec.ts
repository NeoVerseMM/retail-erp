import { describe, expect, it } from "vitest";
import {
  allocateFifoPointLots,
  calculateEarnedPoints,
  calculatePointsForRedemption,
  calculateProportionalClawback,
  computeBackedLotRemainingPoints,
  resolveEffectiveMaxRedeemPercent,
} from "./loyalty-calculator.js";

describe("loyalty-calculator", () => {
  it("calculates earned points including threshold and bonus rules", () => {
    const earned = calculateEarnedPoints("50000", [
      {
        id: "r1",
        ruleType: "EARN_ON_PAID",
        minEligibleAmount: "1000",
        pointsPerUnit: "0.0100",
        maxRedeemPercent: "100.00",
        isActive: true,
      },
      {
        id: "r2",
        ruleType: "BONUS",
        minEligibleAmount: "50000",
        pointsPerUnit: "50.0000",
        maxRedeemPercent: "100.00",
        isActive: true,
      },
      {
        id: "r3",
        ruleType: "BONUS",
        minEligibleAmount: "100000",
        pointsPerUnit: "200.0000",
        maxRedeemPercent: "100.00",
        isActive: true,
      },
    ]);

    expect(earned).toBe("550.0000");
  });

  it("enforces maxRedeemPercent cap and available point balance on redemption", () => {
    const cap = resolveEffectiveMaxRedeemPercent([
      {
        id: "red-1",
        ruleType: "REDEEM_VALUE",
        minEligibleAmount: "0",
        pointsPerUnit: "0",
        maxRedeemPercent: "50.00",
        isActive: true,
      },
    ]);
    expect(cap).toBe("50.00");

    const okPlan = calculatePointsForRedemption({
      requestedCurrencyAmount: "5000",
      pointsCurrencyRatio: "100.0000",
      availablePoints: "80.0000",
      invoiceRedemptionChecks: [
        {
          invoiceNumber: "INV-001",
          invoiceGrandTotal: "10000",
          alreadyRedeemedCurrency: "0",
          requestedAllocationCurrency: "5000",
        },
      ],
      maxRedeemPercent: cap,
      currencyScale: 0,
    });
    expect(okPlan.pointsRequired).toBe("50.0000");

    expect(() =>
      calculatePointsForRedemption({
        requestedCurrencyAmount: "5001",
        pointsCurrencyRatio: "100.0000",
        availablePoints: "100.0000",
        invoiceRedemptionChecks: [
          {
            invoiceNumber: "INV-001",
            invoiceGrandTotal: "10000",
            alreadyRedeemedCurrency: "0",
            requestedAllocationCurrency: "5001",
          },
        ],
        maxRedeemPercent: cap,
        currencyScale: 0,
      }),
    ).toThrow(/50.00% maximum redeemable cap/i);
  });

  it("allocates FIFO lots with earliest non-expired expiry first and skips expired lots", () => {
    const now = new Date("2026-11-20T00:00:00Z");
    const plan = allocateFifoPointLots(
      [
        {
          id: "expired-lot",
          remainingPoints: "500.0000",
          expiresAt: new Date("2026-11-19T23:59:59Z"),
          createdAt: new Date("2026-10-01T00:00:00Z"),
        },
        {
          id: "non-expiring",
          remainingPoints: "40.0000",
          expiresAt: null,
          createdAt: new Date("2026-10-02T00:00:00Z"),
        },
        {
          id: "expiring-soon",
          remainingPoints: "30.0000",
          expiresAt: new Date("2026-12-01T00:00:00Z"),
          createdAt: new Date("2026-11-01T00:00:00Z"),
        },
      ],
      "45.0000",
      now,
    );

    expect(plan.unallocatedPoints).toBe("0.0000");
    expect(plan.consumedLots).toEqual([
      { lotId: "expiring-soon", consumedPoints: "30.0000", nextRemainingPoints: "0.0000" },
      { lotId: "non-expiring", consumedPoints: "15.0000", nextRemainingPoints: "25.0000" },
    ]);
  });

  it("handles proportional return clawback under both OBD-08 policies", () => {
    const negResult = calculateProportionalClawback({
      invoiceGrandTotal: "10000",
      returnTotalAmount: "5000",
      totalEarnedOnInvoice: "100.0000",
      alreadyReversedOnInvoice: "0.0000",
      currentBalance: "20.0000",
      allowNegativeClawback: true,
      pointsCurrencyRatio: "10.0000",
      maxDeductibleRefund: "5000",
      currencyScale: 0,
    });
    expect(negResult).toEqual({
      pointsToReverse: "50.0000",
      loyaltyPointsClawedBack: "50.0000",
      shortfallPoints: "0.0000",
      refundDeductionAmount: "0",
    });

    const deductResult = calculateProportionalClawback({
      invoiceGrandTotal: "10000",
      returnTotalAmount: "5000",
      totalEarnedOnInvoice: "100.0000",
      alreadyReversedOnInvoice: "0.0000",
      currentBalance: "20.0000",
      allowNegativeClawback: false,
      pointsCurrencyRatio: "10.0000",
      maxDeductibleRefund: "5000",
      currencyScale: 0,
    });
    expect(deductResult).toEqual({
      pointsToReverse: "50.0000",
      loyaltyPointsClawedBack: "20.0000",
      shortfallPoints: "30.0000",
      refundDeductionAmount: "300",
    });

    // L-01: Negative balance absorption caps lot remainingPoints so expiry cannot double-deduct debt
    expect(computeBackedLotRemainingPoints("100.0000", "10.0000")).toBe("10.0000");
    expect(computeBackedLotRemainingPoints("40.0000", "-50.0000")).toBe("0.0000");
    expect(computeBackedLotRemainingPoints("100.0000", "120.0000")).toBe("100.0000");
  });
});
