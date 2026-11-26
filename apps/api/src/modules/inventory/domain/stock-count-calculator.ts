import {
  formatBaseQuantity,
  roundCost,
  roundMoney,
  toDecimal,
  type DecimalInput,
} from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import { parseSignedUnitQuantity, type ExactDecimal } from "./inventory-math.js";

export type PriorityReasonCode =
  "HIGH_VALUE" | "FAST_MOVING" | "FREQUENT_MISMATCH" | "OVERDUE_COUNT";

export interface CycleCountCandidateInput {
  readonly productId: string;
  readonly sku: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly categoryName: string | null;
  readonly baseUnitCode: string;
  readonly quantityOnHand: string;
  readonly averageCost: string;
  readonly movementCount30d: number;
  readonly mismatchCount90d: number;
  readonly lastCountedAt: Date | null;
  readonly daysSinceLastCount: number | null;
}

export interface RankedCycleCountCandidate extends CycleCountCandidateInput {
  readonly stockValue: string;
  readonly priorityScore: number;
  readonly priorityReasons: readonly PriorityReasonCode[];
}

/**
 * Validates non-negative counted quantity (`>= 0`, max 4 decimal digits, respecting unit `allowsDecimal`).
 * Uses `parseSignedUnitQuantity` logic without rejecting exact `"0"` shelf counts.
 */
export function parseCountedUnitQuantity(
  rawQuantity: DecimalInput,
  allowsDecimal: boolean,
  fieldName = "enteredQuantity",
): ExactDecimal {
  let dec: ExactDecimal;
  try {
    dec = toDecimal(rawQuantity);
  } catch {
    throw new ValidationDomainError(
      `${fieldName} must be a valid decimal number.`,
      "INVALID_DECIMAL_VALUE",
    );
  }
  if (!dec.isFinite()) {
    throw new ValidationDomainError(
      `${fieldName} must be a valid decimal number.`,
      "INVALID_DECIMAL_VALUE",
    );
  }
  if (dec.isNegative()) {
    throw new ValidationDomainError(
      `${fieldName} cannot be negative.`,
      "NEGATIVE_COUNT_QUANTITY_NOT_ALLOWED",
    );
  }
  if (dec.isZero()) {
    return toDecimal("0");
  }
  return parseSignedUnitQuantity(dec, allowsDecimal, fieldName);
}

/**
 * Computes exact 10-dp base-unit variance (`counted - systemSnapshot`) and 2-dp cost valuation impact.
 */
export function computeCountLineVariance(input: {
  readonly countedBaseQuantity: DecimalInput;
  readonly systemQuantitySnapshot: DecimalInput;
  readonly unitCostSnapshot: DecimalInput;
}): {
  readonly varianceBaseQuantity: string;
  readonly varianceValue: string;
  readonly hasVariance: boolean;
} {
  const counted = toDecimal(input.countedBaseQuantity);
  const systemSnapshot = toDecimal(input.systemQuantitySnapshot);
  const unitCost = toDecimal(roundCost(input.unitCostSnapshot, 4));
  const variance = counted.minus(systemSnapshot);

  return {
    varianceBaseQuantity: formatBaseQuantity(variance),
    varianceValue: roundMoney(variance.mul(unitCost), 2),
    hasVariance: !variance.isZero(),
  };
}

/**
 * Ranks branch SKUs for prioritized cycle counting using:
 * - High inventory value (0..35 pts)
 * - Fast movement velocity over 30d (0..30 pts)
 * - Frequent historical mismatches/adjustments over 90d (0..25 pts)
 * - Overdue count recency (0..10 pts)
 */
export function rankCycleCountCandidates(
  candidates: readonly CycleCountCandidateInput[],
  limit: number,
): readonly RankedCycleCountCandidate[] {
  if (candidates.length === 0 || limit <= 0) {
    return [];
  }

  let maxStockValue = toDecimal("0");
  let maxMovementCount = 0;

  const enriched = candidates.map((candidate) => {
    const qty = toDecimal(candidate.quantityOnHand);
    const positiveQty = qty.gt(0) ? qty : toDecimal("0");
    const avgCost = toDecimal(candidate.averageCost);
    const valueDec = toDecimal(roundMoney(positiveQty.mul(avgCost), 2));
    if (valueDec.gt(maxStockValue)) {
      maxStockValue = valueDec;
    }
    if (candidate.movementCount30d > maxMovementCount) {
      maxMovementCount = candidate.movementCount30d;
    }
    return { candidate, valueDec };
  });

  const ranked = enriched.map(({ candidate, valueDec }) => {
    const highValueScore =
      valueDec.gt(0) && maxStockValue.gt(0)
        ? Math.min(35, valueDec.div(maxStockValue).mul(35).toNumber())
        : 0;
    const fastMovingScore =
      candidate.movementCount30d > 0 && maxMovementCount > 0
        ? Math.min(30, (candidate.movementCount30d / maxMovementCount) * 30)
        : 0;
    const mismatchScore = Math.min(25, candidate.mismatchCount90d * 10);
    const overdueScore =
      candidate.daysSinceLastCount === null
        ? 10
        : candidate.daysSinceLastCount >= 30
          ? 8
          : candidate.daysSinceLastCount >= 14
            ? 4
            : 0;

    const totalScore = Number(
      (highValueScore + fastMovingScore + mismatchScore + overdueScore).toFixed(2),
    );
    const priorityReasons: PriorityReasonCode[] = [];
    if (valueDec.gt(0) && (highValueScore >= 20 || valueDec.gte(50000))) {
      priorityReasons.push("HIGH_VALUE");
    }
    if (
      candidate.movementCount30d >= 5 ||
      (candidate.movementCount30d > 0 && fastMovingScore >= 15)
    ) {
      priorityReasons.push("FAST_MOVING");
    }
    if (candidate.mismatchCount90d >= 1) {
      priorityReasons.push("FREQUENT_MISMATCH");
    }
    if (overdueScore >= 8) {
      priorityReasons.push("OVERDUE_COUNT");
    }

    return {
      ...candidate,
      stockValue: valueDec.toFixed(2),
      priorityScore: totalScore,
      priorityReasons,
      _valueNum: valueDec.toNumber(),
    };
  });

  ranked.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    if (b._valueNum !== a._valueNum) {
      return b._valueNum - a._valueNum;
    }
    return a.sku.localeCompare(b.sku);
  });

  return ranked.slice(0, limit).map(({ _valueNum: _ignored, ...rest }) => rest);
}
