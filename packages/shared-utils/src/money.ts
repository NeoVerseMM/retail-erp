import { Decimal } from "decimal.js";

/**
 * Validated numeric input accepted by exact fixed-point decimal helpers.
 * IEEE-754 floating-point numbers are intentionally rejected to avoid binary
 * representation drift in financial and inventory calculations.
 */
export type DecimalInput = string | Decimal;

export const MONEY_SCALE = 2;
export const QUANTITY_SCALE = 1;
export const WAC_COST_SCALE = 4;
export const PERCENT_SCALE = 2;

export const MONEY_INPUT_PATTERN = /^\d+(\.\d{1,2})?$/;
export const SIGNED_MONEY_INPUT_PATTERN = /^-?\d+(\.\d{1,2})?$/;
export const QUANTITY_INPUT_PATTERN = /^\d+(\.\d{1})?$/;
export const SIGNED_QUANTITY_INPUT_PATTERN = /^-?\d+(\.\d{1})?$/;
export const COST_INPUT_PATTERN = /^\d+(\.\d{1,4})?$/;
export const PERCENT_INPUT_PATTERN = /^\d+(\.\d{1,2})?$/;

const HUNDRED = new Decimal("100");
const STRICT_DECIMAL_PATTERN = /^[+-]?\d+(\.\d+)?$/;

/**
 * Parses a decimal string or Decimal instance into an exact finite Decimal value.
 * Rejects scientific notation, hex literals, non-numeric strings, and non-finite values.
 */
export function toDecimal(value: DecimalInput): Decimal {
  if (value instanceof Decimal) {
    if (!value.isFinite()) {
      throw new RangeError("Decimal value must be finite.");
    }
    return value;
  }

  if (typeof value !== "string") {
    throw new TypeError("Decimal input must be a string or Decimal instance.");
  }

  const trimmed = value.trim();
  if (trimmed.length === 0 || !STRICT_DECIMAL_PATTERN.test(trimmed)) {
    throw new RangeError(`Invalid decimal string: "${value}".`);
  }

  return new Decimal(trimmed);
}

function assertValidScale(scale: number): void {
  if (!Number.isInteger(scale) || scale < 0 || scale > 8) {
    throw new RangeError(`Invalid decimal scale: ${scale}.`);
  }
}

/**
 * Asserts that a validated decimal input has no more than `maxScale` fractional digits.
 * Rejects excess trailing zeros on string inputs (e.g. "10.000" for maxScale=2) so
 * invalid input scale is never silently truncated.
 */
export function assertDecimalScale(
  value: DecimalInput,
  maxScale: number,
  fieldName = "value",
): Decimal {
  assertValidScale(maxScale);
  const dec = toDecimal(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    const dotIndex = trimmed.indexOf(".");
    if (dotIndex >= 0 && trimmed.length - dotIndex - 1 > maxScale) {
      throw new RangeError(`${fieldName} cannot exceed ${maxScale} decimal place(s).`);
    }
  } else if (dec.decimalPlaces() > maxScale) {
    throw new RangeError(`${fieldName} cannot exceed ${maxScale} decimal place(s).`);
  }
  return dec;
}

/**
 * Rounds a decimal value using half-up commercial rounding and formats
 * it to a fixed string scale (default 2 decimal places).
 */
export function roundMoney(value: DecimalInput, scale = MONEY_SCALE): string {
  assertValidScale(scale);
  return toDecimal(value).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP).toFixed(scale);
}

/**
 * Formats a stock quantity or conversion factor using 1 decimal place by default (ADR-0014).
 */
export function roundQuantity(value: DecimalInput, scale = QUANTITY_SCALE): string {
  return roundMoney(value, scale);
}

/**
 * Formats an internal WAC / unit-cost calculation using 4 decimal places by default (ADR-0014).
 */
export function roundCost(value: DecimalInput, scale = WAC_COST_SCALE): string {
  return roundMoney(value, scale);
}

/**
 * Adds two exact decimal monetary amounts and returns a rounded decimal string.
 */
export function addMoney(left: DecimalInput, right: DecimalInput, scale = MONEY_SCALE): string {
  return roundMoney(toDecimal(left).plus(toDecimal(right)), scale);
}

/**
 * Subtracts right from left using exact decimal arithmetic.
 */
export function subtractMoney(
  left: DecimalInput,
  right: DecimalInput,
  scale = MONEY_SCALE,
): string {
  return roundMoney(toDecimal(left).minus(toDecimal(right)), scale);
}

/**
 * Multiplies a quantity or rate by a unit price using exact decimal arithmetic.
 */
export function multiplyMoney(
  quantityOrRate: DecimalInput,
  unitPrice: DecimalInput,
  scale = MONEY_SCALE,
): string {
  return roundMoney(toDecimal(quantityOrRate).times(toDecimal(unitPrice)), scale);
}

/**
 * Divides dividend by divisor using exact decimal arithmetic (e.g., WAC costing or reverse unit conversions).
 */
export function divideMoney(
  dividend: DecimalInput,
  divisor: DecimalInput,
  scale = WAC_COST_SCALE,
): string {
  const denom = toDecimal(divisor);
  if (denom.isZero()) {
    throw new RangeError("Division by zero is not permitted.");
  }
  return roundMoney(toDecimal(dividend).div(denom), scale);
}

/**
 * Sums a sequence of exact decimal amounts.
 */
export function sumMoney(values: readonly DecimalInput[], scale = MONEY_SCALE): string {
  const total = values.reduce<Decimal>(
    (acc, current) => acc.plus(toDecimal(current)),
    new Decimal(0),
  );
  return roundMoney(total, scale);
}

/**
 * Compares two decimal inputs (-1 if left < right, 0 if equal, 1 if left > right).
 */
export function compareDecimal(left: DecimalInput, right: DecimalInput): -1 | 0 | 1 {
  const cmp = toDecimal(left).comparedTo(toDecimal(right));
  if (cmp < 0) return -1;
  if (cmp > 0) return 1;
  return 0;
}

/**
 * Computes a percentage discount amount for a given subtotal.
 */
export function calculatePercentageDiscount(
  subtotal: DecimalInput,
  percentage: DecimalInput,
  scale = MONEY_SCALE,
): string {
  const pct = toDecimal(percentage);
  if (pct.lt(0) || pct.gt(HUNDRED)) {
    throw new RangeError(`Discount percentage must be between 0 and 100, got ${pct.toString()}.`);
  }
  const discount = toDecimal(subtotal).times(pct).div(HUNDRED);
  return roundMoney(discount, scale);
}

/**
 * Proportionally allocates a total across positive weights using largest-remainder distribution
 * so the sum of allocated parts exactly equals the rounded total.
 */
export function allocateProportionally(
  totalAmount: DecimalInput,
  weights: readonly DecimalInput[],
  scale = MONEY_SCALE,
): string[] {
  assertValidScale(scale);
  if (weights.length === 0) {
    return [];
  }

  const parsedWeights = weights.map((w) => {
    const d = toDecimal(w);
    if (d.isNegative()) {
      throw new RangeError("Allocation weights cannot be negative.");
    }
    return d;
  });

  const totalWeight = parsedWeights.reduce((acc, w) => acc.plus(w), new Decimal(0));
  if (totalWeight.isZero()) {
    throw new RangeError("Total allocation weight must be greater than zero.");
  }

  const step = new Decimal(10).pow(-scale);
  const roundedTotal = toDecimal(totalAmount).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
  const totalUnits = roundedTotal.div(step).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

  const exactUnits = parsedWeights.map((w) => totalUnits.times(w).div(totalWeight));
  const floored = exactUnits.map((u) => u.floor());
  const assignedUnits = floored.reduce((acc, u) => acc.plus(u), new Decimal(0));
  let remainderUnits = totalUnits.minus(assignedUnits).toNumber();

  const rankedIndices = exactUnits
    .map((u, idx) => ({ idx, remainder: u.minus(floored[idx] ?? new Decimal(0)) }))
    .sort((a, b) => b.remainder.comparedTo(a.remainder) || a.idx - b.idx);

  for (let i = 0; i < rankedIndices.length && remainderUnits > 0; i += 1) {
    const entry = rankedIndices[i];
    if (entry) {
      floored[entry.idx] = (floored[entry.idx] ?? new Decimal(0)).plus(1);
      remainderUnits -= 1;
    }
  }

  return floored.map((u) => u.times(step).toFixed(scale));
}
