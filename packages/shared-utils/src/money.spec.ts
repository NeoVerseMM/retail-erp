import { describe, expect, it } from "vitest";
import { Decimal } from "decimal.js";
import {
  addMoney,
  allocateProportionally,
  calculatePercentageDiscount,
  compareDecimal,
  divideMoney,
  multiplyMoney,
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
    expect(multiplyMoney("2.5000", "1250.50")).toBe("3126.25");
    expect(roundQuantity("2.5")).toBe("2.5000");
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
});
