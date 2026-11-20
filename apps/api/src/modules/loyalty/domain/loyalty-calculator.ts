import {
  compareDecimal,
  divideMoney,
  multiplyMoney,
  roundMoney,
  roundQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { Decimal } from "decimal.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export type LoyaltyRuleTypeValue = "EARN_ON_PAID" | "REDEEM_VALUE" | "BONUS";
export type LoyaltyTxTypeValue = "EARN" | "REDEEM" | "EXPIRE" | "REVERSE" | "ADJUST";

export interface LoyaltyRuleSnapshot {
  readonly id: string;
  readonly ruleType: LoyaltyRuleTypeValue;
  readonly minEligibleAmount: string;
  readonly pointsPerUnit: string;
  readonly maxRedeemPercent: string;
  readonly isActive: boolean;
}

export interface LoyaltyPointLotSnapshot {
  readonly id: string;
  readonly remainingPoints: string;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
}

export interface ConsumedLotPlan {
  readonly lotId: string;
  readonly consumedPoints: string;
  readonly nextRemainingPoints: string;
}

export interface ProportionalClawbackResult {
  readonly pointsToReverse: string;
  readonly loyaltyPointsClawedBack: string;
  readonly shortfallPoints: string;
  readonly refundDeductionAmount: string;
}

const ZERO_QTY = "0.0000";
const HUNDRED = new Decimal("100");

export function calculateEarnedPoints(
  eligibleAmount: string,
  rules: readonly LoyaltyRuleSnapshot[],
): string {
  const eligible = toDecimal(eligibleAmount);
  if (eligible.lte(0)) {
    return ZERO_QTY;
  }

  let total = new Decimal("0");
  for (const rule of rules) {
    if (!rule.isActive) {
      continue;
    }
    const minEligible = toDecimal(rule.minEligibleAmount);
    if (eligible.lt(minEligible)) {
      continue;
    }

    if (rule.ruleType === "EARN_ON_PAID") {
      total = total.plus(eligible.times(toDecimal(rule.pointsPerUnit)));
    } else if (rule.ruleType === "BONUS") {
      total = total.plus(toDecimal(rule.pointsPerUnit));
    }
  }

  return roundQuantity(total, 4);
}

export function resolveEffectiveMaxRedeemPercent(rules: readonly LoyaltyRuleSnapshot[]): string {
  const activeRedeemRules = rules.filter((r) => r.isActive && r.ruleType === "REDEEM_VALUE");
  if (activeRedeemRules.length === 0) {
    return "100.00";
  }

  // Pick the tightest (lowest) positive active ceiling when multiple rules exist.
  let minCap = new Decimal("100");
  for (const rule of activeRedeemRules) {
    const cap = toDecimal(rule.maxRedeemPercent);
    if (cap.lt(minCap)) {
      minCap = cap;
    }
  }
  return roundMoney(minCap, 2);
}

export function calculatePointsForRedemption(input: {
  readonly requestedCurrencyAmount: string;
  readonly pointsCurrencyRatio: string;
  readonly availablePoints: string;
  readonly invoiceRedemptionChecks: ReadonlyArray<{
    readonly invoiceNumber: string | null;
    readonly invoiceGrandTotal: string;
    readonly alreadyRedeemedCurrency: string;
    readonly requestedAllocationCurrency: string;
  }>;
  readonly maxRedeemPercent: string;
  readonly currencyScale: number;
}): {
  readonly pointsRequired: string;
  readonly maxAllowedByPercent: string;
} {
  const requestedCurrency = toDecimal(input.requestedCurrencyAmount);
  const ratio = toDecimal(input.pointsCurrencyRatio);

  if (ratio.lte(0)) {
    throw new ValidationDomainError(
      "Loyalty pointsCurrencyRatio must be positive.",
      "INVALID_LOYALTY_CONFIGURATION",
    );
  }
  if (requestedCurrency.lte(0)) {
    throw new ValidationDomainError(
      "Loyalty redemption amount must be greater than zero.",
      "INVALID_LOYALTY_REDEMPTION",
    );
  }

  const maxPct = toDecimal(input.maxRedeemPercent);
  let aggregateMaxAllowed = new Decimal("0");

  for (const check of input.invoiceRedemptionChecks) {
    const maxForInvoice = new Decimal(
      roundMoney(
        toDecimal(check.invoiceGrandTotal).times(maxPct).div(HUNDRED),
        input.currencyScale,
      ),
    );
    aggregateMaxAllowed = aggregateMaxAllowed.plus(maxForInvoice);

    const cumulative = toDecimal(check.alreadyRedeemedCurrency).plus(
      toDecimal(check.requestedAllocationCurrency),
    );
    if (cumulative.gt(maxForInvoice)) {
      throw new ValidationDomainError(
        `Loyalty redemption exceeds ${input.maxRedeemPercent}% maximum redeemable cap (${maxForInvoice.toFixed(input.currencyScale)}) for invoice ${check.invoiceNumber ?? "selected"}.`,
        "LOYALTY_REDEEM_CAP_EXCEEDED",
      );
    }
  }

  const pointsRequired = divideMoney(requestedCurrency, ratio, 4);
  if (compareDecimal(pointsRequired, "0") <= 0) {
    throw new ValidationDomainError(
      "Requested redemption translates to zero loyalty points.",
      "INVALID_LOYALTY_REDEMPTION",
    );
  }

  if (compareDecimal(pointsRequired, input.availablePoints) > 0) {
    throw new ValidationDomainError(
      `Insufficient loyalty balance: required ${pointsRequired} points, available ${input.availablePoints} points.`,
      "INSUFFICIENT_LOYALTY_POINTS",
    );
  }

  return {
    pointsRequired,
    maxAllowedByPercent: roundMoney(aggregateMaxAllowed, input.currencyScale),
  };
}

export function allocateFifoPointLots(
  lots: readonly LoyaltyPointLotSnapshot[],
  pointsToConsume: string,
  now: Date,
): {
  readonly consumedLots: readonly ConsumedLotPlan[];
  readonly unallocatedPoints: string;
} {
  let remainingNeeded = toDecimal(pointsToConsume);
  if (remainingNeeded.lte(0)) {
    return { consumedLots: [], unallocatedPoints: ZERO_QTY };
  }

  const eligibleLots = lots
    .filter((lot) => {
      if (toDecimal(lot.remainingPoints).lte(0)) {
        return false;
      }
      if (lot.expiresAt && lot.expiresAt.getTime() <= now.getTime()) {
        return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (a.expiresAt && b.expiresAt) {
        const diff = a.expiresAt.getTime() - b.expiresAt.getTime();
        if (diff !== 0) {
          return diff;
        }
      } else if (a.expiresAt && !b.expiresAt) {
        return -1;
      } else if (!a.expiresAt && b.expiresAt) {
        return 1;
      }
      const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (createdDiff !== 0) {
        return createdDiff;
      }
      return a.id.localeCompare(b.id);
    });

  const consumedLots: ConsumedLotPlan[] = [];
  for (const lot of eligibleLots) {
    if (remainingNeeded.lte(0)) {
      break;
    }
    const lotRemaining = toDecimal(lot.remainingPoints);
    const take = Decimal.min(lotRemaining, remainingNeeded);
    const nextRemaining = lotRemaining.minus(take);
    consumedLots.push({
      lotId: lot.id,
      consumedPoints: roundQuantity(take, 4),
      nextRemainingPoints: roundQuantity(nextRemaining, 4),
    });
    remainingNeeded = remainingNeeded.minus(take);
  }

  return {
    consumedLots,
    unallocatedPoints: roundQuantity(Decimal.max(remainingNeeded, new Decimal("0")), 4),
  };
}

/**
 * Computes initial positive lot backing after any negative-balance debt absorption
 * so expiring lots later cannot double-deduct prior negative clawbacks.
 */
export function computeBackedLotRemainingPoints(
  pointsAdded: string,
  nextAccountBalance: string,
): string {
  const added = toDecimal(pointsAdded);
  const balance = toDecimal(nextAccountBalance);
  if (added.lte(0) || balance.lte(0)) {
    return ZERO_QTY;
  }
  return roundQuantity(Decimal.min(added, balance), 4);
}

export function calculateProportionalClawback(input: {
  readonly invoiceGrandTotal: string;
  readonly returnTotalAmount: string;
  readonly totalEarnedOnInvoice: string;
  readonly alreadyReversedOnInvoice: string;
  readonly currentBalance: string;
  readonly allowNegativeClawback: boolean;
  readonly pointsCurrencyRatio: string;
  readonly maxDeductibleRefund: string;
  readonly currencyScale: number;
}): ProportionalClawbackResult {
  const zeroCurrency = roundMoney("0", input.currencyScale);
  const grandTotal = toDecimal(input.invoiceGrandTotal);
  const returnTotal = toDecimal(input.returnTotalAmount);
  const totalEarned = toDecimal(input.totalEarnedOnInvoice);
  const alreadyReversed = toDecimal(input.alreadyReversedOnInvoice);
  const remainingReversible = Decimal.max(totalEarned.minus(alreadyReversed), new Decimal("0"));

  if (grandTotal.lte(0) || returnTotal.lte(0) || remainingReversible.lte(0)) {
    return {
      pointsToReverse: ZERO_QTY,
      loyaltyPointsClawedBack: ZERO_QTY,
      shortfallPoints: ZERO_QTY,
      refundDeductionAmount: zeroCurrency,
    };
  }

  const rawProportional = returnTotal.gte(grandTotal)
    ? remainingReversible
    : totalEarned.times(returnTotal).div(grandTotal);
  const pointsToReverse = toDecimal(
    roundQuantity(Decimal.min(remainingReversible, rawProportional), 4),
  );

  if (pointsToReverse.lte(0)) {
    return {
      pointsToReverse: ZERO_QTY,
      loyaltyPointsClawedBack: ZERO_QTY,
      shortfallPoints: ZERO_QTY,
      refundDeductionAmount: zeroCurrency,
    };
  }

  if (input.allowNegativeClawback) {
    return {
      pointsToReverse: roundQuantity(pointsToReverse, 4),
      loyaltyPointsClawedBack: roundQuantity(pointsToReverse, 4),
      shortfallPoints: ZERO_QTY,
      refundDeductionAmount: zeroCurrency,
    };
  }

  const availablePositive = Decimal.max(toDecimal(input.currentBalance), new Decimal("0"));
  const clawedBack = Decimal.min(pointsToReverse, availablePositive);
  const shortfall = Decimal.max(pointsToReverse.minus(clawedBack), new Decimal("0"));

  let refundDeduction = zeroCurrency;
  if (shortfall.gt(0)) {
    const rawCurrencyShortfall = toDecimal(
      multiplyMoney(shortfall, input.pointsCurrencyRatio, input.currencyScale),
    );
    const maxDeductible = Decimal.max(toDecimal(input.maxDeductibleRefund), new Decimal("0"));
    refundDeduction = roundMoney(
      Decimal.min(rawCurrencyShortfall, maxDeductible),
      input.currencyScale,
    );
  }

  return {
    pointsToReverse: roundQuantity(pointsToReverse, 4),
    loyaltyPointsClawedBack: roundQuantity(clawedBack, 4),
    shortfallPoints: roundQuantity(shortfall, 4),
    refundDeductionAmount: refundDeduction,
  };
}
