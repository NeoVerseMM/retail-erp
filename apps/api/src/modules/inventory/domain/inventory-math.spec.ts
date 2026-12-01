import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  calculateBaseUnitCostFromPurchaseUnit,
  calculatePurchaseReturnWac,
  calculateWeightedAverageCost,
  convertToBaseQuantity,
  ensureNonNegativeBalance,
  parsePositiveUnitQuantity,
  parseSignedUnitQuantity,
} from "./inventory-math.js";

describe("inventory-math domain rules", () => {
  it("enforces unit fractional rules on quantities (ADR-0018)", () => {
    expect(parsePositiveUnitQuantity("5", false).toFixed(4)).toBe("5.0000");
    expect(parsePositiveUnitQuantity("5.0000", false).toFixed(4)).toBe("5.0000");
    expect(parsePositiveUnitQuantity("2.5", true).toFixed(4)).toBe("2.5000");
    expect(parsePositiveUnitQuantity("3.1234", true).toFixed(4)).toBe("3.1234");

    expect(() => parsePositiveUnitQuantity("1.5", false)).toThrow(ValidationDomainError);
    expect(() => parseSignedUnitQuantity("-1.2", false)).toThrow(ValidationDomainError);
    expect(() => parseSignedUnitQuantity("0", true)).toThrow(ValidationDomainError);
    expect(() => parsePositiveUnitQuantity("1.12345", true)).toThrow(ValidationDomainError);
  });

  it("converts purchase/sale units to exact base quantities and base unit costs", () => {
    expect(convertToBaseQuantity("2", "90.0").toString()).toBe("180");
    expect(convertToBaseQuantity("3.25", "0.9144").toString()).toBe("2.9718");
    expect(convertToBaseQuantity("0.1255", "0.9144").toString()).toBe("0.1147572");
    expect(calculateBaseUnitCostFromPurchaseUnit("49500.00", "90.0").toFixed(4)).toBe("550.0000");
  });

  it("calculates Weighted Average Cost across positive and non-positive stock (OBD-04)", () => {
    expect(
      calculateWeightedAverageCost({
        priorQtyOnHand: "0.0",
        priorAvgCost: "0.0000",
        incomingBaseQty: "100.0",
        incomingBaseUnitCost: "500.0000",
      }),
    ).toBe("500.0000");

    expect(
      calculateWeightedAverageCost({
        priorQtyOnHand: "100.0",
        priorAvgCost: "500.0000",
        incomingBaseQty: "100.0",
        incomingBaseUnitCost: "600.0000",
      }),
    ).toBe("550.0000");

    // Resets directly when prior stock was negative
    expect(
      calculateWeightedAverageCost({
        priorQtyOnHand: "-10.0",
        priorAvgCost: "400.0000",
        incomingBaseQty: "20.0",
        incomingBaseUnitCost: "625.0000",
      }),
    ).toBe("625.0000");
  });

  it("rejects negative resulting stock when allowNegativeStock is false", () => {
    expect(ensureNonNegativeBalance("10.0000", "-4.0000", false)).toBe("6.0000");
    expect(() => ensureNonNegativeBalance("3.0000", "-4.0000", false)).toThrow(
      ValidationDomainError,
    );
    expect(() => ensureNonNegativeBalance("10.0000", "-8.0000", false, "3.0000")).toThrow(
      ValidationDomainError,
    );
    expect(ensureNonNegativeBalance("10.0000", "-7.0000", false, "3.0000")).toBe("3.0000");
    expect(ensureNonNegativeBalance("3.0000", "-4.0000", true)).toBe("-1.0000");
    expect(ensureNonNegativeBalance("100.0000", "-2.9718", false)).toBe("97.0282");
    expect(ensureNonNegativeBalance("97.0282", "-0.1147572", false)).toBe("96.9134428");
  });

  it("recalculates Weighted Average Cost on purchase returns across partial, zero-remaining, and floor cases", () => {
    // 100 @ 500 + 100 @ 600 => 200 @ 550; return 100 @ 600 => 100 @ 500
    expect(
      calculatePurchaseReturnWac({
        priorQtyOnHand: "200.0",
        priorAvgCost: "550.0000",
        returnBaseQty: "100.0",
        returnBaseUnitCost: "600.0000",
      }),
    ).toBe("500.0000");

    // Full return to zero remaining stock retains prior cost
    expect(
      calculatePurchaseReturnWac({
        priorQtyOnHand: "50.0",
        priorAvgCost: "525.0000",
        returnBaseQty: "50.0",
        returnBaseUnitCost: "525.0000",
      }),
    ).toBe("525.0000");

    // Retains prior WAC if return credit value exceeds prior remaining inventory valuation
    expect(
      calculatePurchaseReturnWac({
        priorQtyOnHand: "20.0",
        priorAvgCost: "100.0000",
        returnBaseQty: "10.0",
        returnBaseUnitCost: "500.0000",
      }),
    ).toBe("100.0000");

    // Blended WAC after partial sale: 10 @ 100 + 10 @ 500 = 20 @ 300; sell 12 -> 8 @ 300 (val 2400);
    // return 6 from 500 batch (val 3000 > 2400) -> remaining 2 retains 300.0000 instead of 0.0000
    expect(
      calculatePurchaseReturnWac({
        priorQtyOnHand: "8.0",
        priorAvgCost: "300.0000",
        returnBaseQty: "6.0",
        returnBaseUnitCost: "500.0000",
      }),
    ).toBe("300.0000");
  });
});
