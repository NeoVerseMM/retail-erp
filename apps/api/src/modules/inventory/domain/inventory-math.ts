import {
  BASE_QUANTITY_SCALE,
  type DecimalInput,
  QUANTITY_SCALE,
  convertToExactBaseQuantity,
  divideMoney,
  formatBaseQuantity,
  roundBaseQuantity,
  roundCost,
  roundQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export type ExactDecimal = ReturnType<typeof toDecimal>;

function parseFiniteDecimal(raw: DecimalInput, fieldName: string): ExactDecimal {
  try {
    const dec = toDecimal(raw);
    if (!dec.isFinite()) {
      throw new Error("non-finite");
    }
    return dec;
  } catch {
    throw new ValidationDomainError(
      `${fieldName} must be a valid decimal number.`,
      "INVALID_DECIMAL_VALUE",
    );
  }
}

/**
 * Validates signed quantity against 4-decimal scale and unit fractional rules (ADR-0018).
 */
export function parseSignedUnitQuantity(
  rawQuantity: DecimalInput,
  allowsDecimal: boolean,
  fieldName = "quantityDelta",
): ExactDecimal {
  const decimal = parseFiniteDecimal(rawQuantity, fieldName);
  const rounded = toDecimal(roundQuantity(decimal, QUANTITY_SCALE));
  if (!decimal.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldName} cannot have more than ${QUANTITY_SCALE} fractional digits.`,
      "INVALID_QUANTITY_PRECISION",
    );
  }
  if (rounded.isZero()) {
    throw new ValidationDomainError(`${fieldName} must not be zero.`, "ZERO_QUANTITY_NOT_ALLOWED");
  }
  if (!allowsDecimal && !rounded.abs().isInteger()) {
    throw new ValidationDomainError(
      "This measurement unit does not allow fractional quantities.",
      "DECIMAL_QUANTITY_NOT_ALLOWED",
    );
  }
  return rounded;
}

/**
 * Validates strictly positive quantity against 4-decimal scale and unit fractional rules (ADR-0018).
 */
export function parsePositiveUnitQuantity(
  rawQuantity: DecimalInput,
  allowsDecimal: boolean,
  fieldName = "quantity",
): ExactDecimal {
  const parsed = parseSignedUnitQuantity(rawQuantity, allowsDecimal, fieldName);
  if (parsed.lte(0)) {
    throw new ValidationDomainError(
      `${fieldName} must be greater than zero.`,
      "POSITIVE_QUANTITY_REQUIRED",
    );
  }
  return parsed;
}

export function convertToBaseQuantity(
  inputQuantity: DecimalInput,
  factorToBase: DecimalInput,
): ExactDecimal {
  const qty = parseFiniteDecimal(inputQuantity, "quantity");
  const factor = parseFiniteDecimal(factorToBase, "factorToBase");
  if (factor.lte(0)) {
    throw new ValidationDomainError(
      "Conversion factor must be strictly positive.",
      "INVALID_CONVERSION_FACTOR",
    );
  }
  return convertToExactBaseQuantity(qty, factor);
}

export function calculateBaseUnitCostFromPurchaseUnit(
  unitCost: DecimalInput,
  factorToBase: DecimalInput,
): ExactDecimal {
  const cost = parseFiniteDecimal(unitCost, "unitCost");
  const factor = parseFiniteDecimal(factorToBase, "factorToBase");
  if (cost.isNegative()) {
    throw new ValidationDomainError("unitCost cannot be negative.", "INVALID_UNIT_COST");
  }
  if (factor.lte(0)) {
    throw new ValidationDomainError(
      "Conversion factor must be strictly positive.",
      "INVALID_CONVERSION_FACTOR",
    );
  }
  return toDecimal(divideMoney(cost, factor, 4));
}

/**
 * Weighted Average Cost (OBD-04):
 * Resets directly to incoming unit cost when prior stock is zero or negative.
 */
export function calculateWeightedAverageCost(params: {
  readonly priorQtyOnHand: DecimalInput;
  readonly priorAvgCost: DecimalInput;
  readonly incomingBaseQty: DecimalInput;
  readonly incomingBaseUnitCost: DecimalInput;
}): string {
  const priorQty = parseFiniteDecimal(params.priorQtyOnHand, "priorQtyOnHand");
  const priorAvg = parseFiniteDecimal(params.priorAvgCost, "priorAvgCost");
  const incomingQty = parseFiniteDecimal(params.incomingBaseQty, "incomingBaseQty");
  const incomingCost = parseFiniteDecimal(params.incomingBaseUnitCost, "incomingBaseUnitCost");

  if (incomingQty.lte(0)) {
    throw new ValidationDomainError(
      "Incoming base quantity must be positive for WAC calculation.",
      "INVALID_WAC_INPUT",
    );
  }
  if (incomingCost.isNegative()) {
    throw new ValidationDomainError(
      "Incoming base unit cost cannot be negative.",
      "INVALID_UNIT_COST",
    );
  }

  if (priorQty.lte(0)) {
    return roundCost(incomingCost, 4);
  }

  const totalQty = priorQty.plus(incomingQty);
  const totalValue = priorQty.times(priorAvg).plus(incomingQty.times(incomingCost));
  return divideMoney(totalValue, totalQty, 4);
}

/**
 * Reverses incoming stock cost contribution on a purchase return while retaining
 * non-negative 4dp WAC (retains last-known cost if remaining stock reaches zero).
 */
export function calculatePurchaseReturnWac(params: {
  readonly priorQtyOnHand: DecimalInput;
  readonly priorAvgCost: DecimalInput;
  readonly returnBaseQty: DecimalInput;
  readonly returnBaseUnitCost: DecimalInput;
}): string {
  const priorQty = parseFiniteDecimal(params.priorQtyOnHand, "priorQtyOnHand");
  const priorAvg = parseFiniteDecimal(params.priorAvgCost, "priorAvgCost");
  const returnQty = parseFiniteDecimal(params.returnBaseQty, "returnBaseQty");
  const returnCost = parseFiniteDecimal(params.returnBaseUnitCost, "returnBaseUnitCost");

  if (returnQty.lte(0)) {
    throw new ValidationDomainError(
      "Return base quantity must be positive for WAC calculation.",
      "INVALID_WAC_INPUT",
    );
  }
  if (returnCost.isNegative()) {
    throw new ValidationDomainError(
      "Return base unit cost cannot be negative.",
      "INVALID_UNIT_COST",
    );
  }

  const remainingQty = priorQty.minus(returnQty);
  if (remainingQty.lte(0)) {
    return roundCost(priorAvg.isNegative() ? "0" : priorAvg, 4);
  }

  const remainingValue = priorQty.times(priorAvg).minus(returnQty.times(returnCost));
  if (remainingValue.lte(0)) {
    return "0.0000";
  }

  return divideMoney(remainingValue, remainingQty, 4);
}

export function ensureNonNegativeBalance(
  currentQty: DecimalInput,
  baseQtyDelta: DecimalInput,
  allowNegativeStock = false,
  reservedQty: DecimalInput = "0",
): string {
  const current = parseFiniteDecimal(currentQty, "currentQty");
  const reserved = parseFiniteDecimal(reservedQty, "reservedQty");
  const delta = parseFiniteDecimal(baseQtyDelta, "quantityDelta");
  const next = toDecimal(roundBaseQuantity(current.plus(delta), BASE_QUANTITY_SCALE));
  const nextAvailable = toDecimal(
    roundBaseQuantity(current.minus(reserved).plus(delta), BASE_QUANTITY_SCALE),
  );
  if (!allowNegativeStock && delta.isNegative() && nextAvailable.isNegative()) {
    throw new ValidationDomainError(
      "Insufficient available stock on hand. Negative stock balances are not allowed.",
      "INSUFFICIENT_STOCK",
    );
  }
  if (!allowNegativeStock && next.isNegative()) {
    throw new ValidationDomainError(
      "Insufficient stock on hand. Negative stock balances are not allowed.",
      "INSUFFICIENT_STOCK",
    );
  }
  return formatBaseQuantity(next);
}
