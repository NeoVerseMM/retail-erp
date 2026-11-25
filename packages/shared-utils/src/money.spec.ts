import { describe, expect, it } from "vitest";
import { Decimal } from "decimal.js";
import {
  COST_INPUT_PATTERN,
  MONEY_INPUT_PATTERN,
  MONEY_SCALE,
  PERCENT_INPUT_PATTERN,
  PERCENT_SCALE,
  QUANTITY_INPUT_PATTERN,
  QUANTITY_SCALE,
  SIGNED_MONEY_INPUT_PATTERN,
  SIGNED_QUANTITY_INPUT_PATTERN,
  WAC_COST_SCALE,
  addMoney,
  allocateProportionally,
  assertDecimalScale,
  calculatePercentageDiscount,
  compareDecimal,
  divideMoney,
  multiplyMoney,
  roundCost,
  roundMoney,
  roundQuantity,
  subtractMoney,
  sumMoney,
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
    expect(roundQuantity("2.5")).toBe("2.5");
    expect(roundQuantity("2.5000", 4)).toBe("2.5000");
    expect(roundCost("950.12345")).toBe("950.1235");
    expect(divideMoney("1000.00", "3", 4)).toBe("333.3333");
    expect(() => divideMoney("100.00", "0")).toThrow(RangeError);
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
  });

  it("rejects malformed strings, scientific notation, invalid scales, and non-finite Decimals", () => {
    expect(roundMoney("42.5", 4)).toBe("42.5000");
    expect(() => roundMoney("")).toThrow(RangeError);
    expect(() => roundMoney("1e5")).toThrow(RangeError);
    expect(() => roundMoney("0x10")).toThrow(RangeError);
    expect(() => roundMoney("Infinity")).toThrow(RangeError);
    expect(() => roundMoney("10", -1)).toThrow(RangeError);
    expect(() => roundMoney("10", 9)).toThrow(RangeError);
    expect(() => roundMoney(new Decimal(Number.NaN))).toThrow(RangeError);
  });

  it("enforces ADR-0014 scales, input regexes, and assertDecimalScale strict rejection", () => {
    expect(MONEY_SCALE).toBe(2);
    expect(QUANTITY_SCALE).toBe(1);
    expect(WAC_COST_SCALE).toBe(4);
    expect(PERCENT_SCALE).toBe(2);

    expect(MONEY_INPUT_PATTERN.test("100.50")).toBe(true);
    expect(MONEY_INPUT_PATTERN.test("100.505")).toBe(false);
    expect(SIGNED_MONEY_INPUT_PATTERN.test("-25.75")).toBe(true);
    expect(QUANTITY_INPUT_PATTERN.test("2.5")).toBe(true);
    expect(QUANTITY_INPUT_PATTERN.test("2.50")).toBe(false);
    expect(SIGNED_QUANTITY_INPUT_PATTERN.test("-1.5")).toBe(true);
    expect(SIGNED_QUANTITY_INPUT_PATTERN.test("-1.25")).toBe(false);
    expect(COST_INPUT_PATTERN.test("950.1234")).toBe(true);
    expect(COST_INPUT_PATTERN.test("950.12345")).toBe(false);
    expect(PERCENT_INPUT_PATTERN.test("12.50")).toBe(true);

    expect(assertDecimalScale("100.50", MONEY_SCALE, "amount").toFixed(2)).toBe("100.50");
    expect(assertDecimalScale("2.5", QUANTITY_SCALE, "quantity").toFixed(1)).toBe("2.5");
    expect(() => assertDecimalScale("10.000", MONEY_SCALE, "amount")).toThrow(RangeError);
    expect(() => assertDecimalScale("10.005", MONEY_SCALE, "amount")).toThrow(RangeError);
    expect(() => assertDecimalScale("2.50", QUANTITY_SCALE, "quantity")).toThrow(RangeError);
    expect(() => assertDecimalScale("2.25", QUANTITY_SCALE, "quantity")).toThrow(RangeError);
    expect(() => assertDecimalScale(new Decimal("2.25"), QUANTITY_SCALE, "quantity")).toThrow(
      RangeError,
    );
  });
});
