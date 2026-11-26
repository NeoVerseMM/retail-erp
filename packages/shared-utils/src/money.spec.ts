import { describe, expect, it } from "vitest";
import { Decimal } from "decimal.js";
import {
  BASE_QUANTITY_INPUT_PATTERN,
  BASE_QUANTITY_SCALE,
  CONVERSION_FACTOR_INPUT_PATTERN,
  CONVERSION_FACTOR_SCALE,
  COST_INPUT_PATTERN,
  DEFAULT_QUANTITY_DISPLAY_SCALE,
  MONEY_INPUT_PATTERN,
  MONEY_SCALE,
  PERCENT_INPUT_PATTERN,
  PERCENT_SCALE,
  QUANTITY_INPUT_PATTERN,
  QUANTITY_SCALE,
  SIGNED_BASE_QUANTITY_INPUT_PATTERN,
  SIGNED_MONEY_INPUT_PATTERN,
  SIGNED_QUANTITY_INPUT_PATTERN,
  WAC_COST_SCALE,
  addMoney,
  allocateProportionally,
  assertDecimalScale,
  calculatePercentageDiscount,
  compareDecimal,
  convertToExactBaseQuantity,
  divideMoney,
  formatBaseQuantity,
  hasPrecisionBeyondDisplayScale,
  multiplyMoney,
  roundBaseQuantity,
  roundConversionFactor,
  roundCost,
  roundMoney,
  roundMoneyForCurrency,
  roundQuantity,
  subtractMoney,
  sumMoney,
  trimTrailingDecimalZeros,
} from "./money.js";

describe("exact decimal money and quantity helpers", () => {
  it("avoids IEEE-754 floating-point drift on decimal addition", () => {
    expect(addMoney("0.1", "0.2")).toBe("0.30");
    expect(addMoney("1250.335", "0.005")).toBe("1250.34");
    expect(addMoney("1500", "250", 0)).toBe("1750");
  });

  it("subtracts and sums exact amounts without rounding drift", () => {
    expect(subtractMoney("100.00", "33.33")).toBe("66.67");
    expect(sumMoney(["10.10", "20.20", "30.30"])).toBe("60.60");
  });

  it("multiplies and divides fractional cable quantities accurately", () => {
    expect(multiplyMoney("2.5", "1250.50")).toBe("3126.25");
    expect(roundQuantity("2.5")).toBe("2.5000");
    expect(roundQuantity("2.5000", 4)).toBe("2.5000");
    expect(roundConversionFactor("0.9144")).toBe("0.914400");
    expect(roundBaseQuantity("0.1147572")).toBe("0.1147572000");
    expect(roundCost("950.12345")).toBe("950.1235");
    expect(divideMoney("1000.00", "3", 4)).toBe("333.3333");
    expect(() => divideMoney("100.00", "0")).toThrow(RangeError);
  });

  it("computes exact Yard-to-Meter conversions and preserves full base quantity precision", () => {
    expect(convertToExactBaseQuantity("3.25", "0.9144").toString()).toBe("2.9718");
    expect(convertToExactBaseQuantity("0.1255", "0.9144").toString()).toBe("0.1147572");
    expect(formatBaseQuantity("100")).toBe("100.0000");
    expect(formatBaseQuantity("2.9718")).toBe("2.9718");
    expect(formatBaseQuantity("0.1147572000")).toBe("0.1147572");
    expect(formatBaseQuantity("-2.9718000000")).toBe("-2.9718");
    expect(trimTrailingDecimalZeros("0.914400")).toBe("0.9144");
    expect(trimTrailingDecimalZeros("100.0000")).toBe("100");
    expect(hasPrecisionBeyondDisplayScale("2.9718", 2)).toBe(true);
    expect(hasPrecisionBeyondDisplayScale("2.9700", 2)).toBe(false);
    expect(hasPrecisionBeyondDisplayScale("0.9144", 2)).toBe(true);
    expect(roundMoneyForCurrency("4387.50", 0)).toBe("4388.00");
    expect(roundMoneyForCurrency("4387.50", 2)).toBe("4387.50");
  });

  it("compares decimals accurately across scales", () => {
    expect(compareDecimal("10.50", "10.5000")).toBe(0);
    expect(compareDecimal("9.99", "10.00")).toBe(-1);
    expect(compareDecimal("10.01", "10.00")).toBe(1);
  });

  it("calculates percentage discounts and proportionally allocates totals without remainder drift", () => {
    expect(calculatePercentageDiscount("1500.00", "7.5")).toBe("112.50");
    expect(() => calculatePercentageDiscount("100.00", "-1")).toThrow(RangeError);
    expect(() => calculatePercentageDiscount("100.00", "101")).toThrow(RangeError);

    const parts = allocateProportionally("100.00", ["1", "1", "1"]);
    expect(parts).toEqual(["33.34", "33.33", "33.33"]);
    expect(sumMoney(parts)).toBe("100.00");

    const mmkParts = allocateProportionally("100.00", ["1", "1", "1"], 0);
    expect(mmkParts).toEqual(["34", "33", "33"]);
    expect(sumMoney(mmkParts, 0)).toBe("100");
  });

  it("rejects malformed strings, scientific notation, invalid scales, and non-finite Decimals", () => {
    expect(roundMoney("42.5", 4)).toBe("42.5000");
    expect(roundMoney("42.1234567891", 10)).toBe("42.1234567891");
    expect(() => roundMoney("")).toThrow(RangeError);
    expect(() => roundMoney("1e5")).toThrow(RangeError);
    expect(() => roundMoney("0x10")).toThrow(RangeError);
    expect(() => roundMoney("Infinity")).toThrow(RangeError);
    expect(() => roundMoney("10", -1)).toThrow(RangeError);
    expect(() => roundMoney("10", 13)).toThrow(RangeError);
    expect(() => roundMoney(new Decimal(Number.NaN))).toThrow(RangeError);
  });

  it("enforces ADR-0018 scales, input regexes, and assertDecimalScale strict rejection", () => {
    expect(MONEY_SCALE).toBe(2);
    expect(QUANTITY_SCALE).toBe(4);
    expect(CONVERSION_FACTOR_SCALE).toBe(6);
    expect(BASE_QUANTITY_SCALE).toBe(10);
    expect(DEFAULT_QUANTITY_DISPLAY_SCALE).toBe(2);
    expect(WAC_COST_SCALE).toBe(4);
    expect(PERCENT_SCALE).toBe(2);

    expect(MONEY_INPUT_PATTERN.test("100.50")).toBe(true);
    expect(MONEY_INPUT_PATTERN.test("100.505")).toBe(false);
    expect(SIGNED_MONEY_INPUT_PATTERN.test("-25.75")).toBe(true);
    expect(QUANTITY_INPUT_PATTERN.test("2.5")).toBe(true);
    expect(QUANTITY_INPUT_PATTERN.test("2.1234")).toBe(true);
    expect(QUANTITY_INPUT_PATTERN.test("2.12345")).toBe(false);
    expect(SIGNED_QUANTITY_INPUT_PATTERN.test("-1.2500")).toBe(true);
    expect(SIGNED_QUANTITY_INPUT_PATTERN.test("-1.25001")).toBe(false);
    expect(CONVERSION_FACTOR_INPUT_PATTERN.test("0.9144")).toBe(true);
    expect(CONVERSION_FACTOR_INPUT_PATTERN.test("0.914400")).toBe(true);
    expect(CONVERSION_FACTOR_INPUT_PATTERN.test("0.9144001")).toBe(false);
    expect(BASE_QUANTITY_INPUT_PATTERN.test("0.1147572000")).toBe(true);
    expect(SIGNED_BASE_QUANTITY_INPUT_PATTERN.test("-0.1147572000")).toBe(true);
    expect(COST_INPUT_PATTERN.test("950.1234")).toBe(true);
    expect(COST_INPUT_PATTERN.test("950.12345")).toBe(false);
    expect(PERCENT_INPUT_PATTERN.test("12.50")).toBe(true);

    expect(assertDecimalScale("100.50", MONEY_SCALE, "amount").toFixed(2)).toBe("100.50");
    expect(assertDecimalScale("3.1234", QUANTITY_SCALE, "quantity").toFixed(4)).toBe("3.1234");
    expect(() => assertDecimalScale("10.000", MONEY_SCALE, "amount")).toThrow(RangeError);
    expect(() => assertDecimalScale("10.005", MONEY_SCALE, "amount")).toThrow(RangeError);
    expect(() => assertDecimalScale("2.12345", QUANTITY_SCALE, "quantity")).toThrow(RangeError);
    expect(() => assertDecimalScale("2.12340", QUANTITY_SCALE, "quantity")).toThrow(RangeError);
    expect(() => assertDecimalScale(new Decimal("2.12345"), QUANTITY_SCALE, "quantity")).toThrow(
      RangeError,
    );
  });
});
