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
  it("enforces unit fractional rules on quantities (OBD-03)", () => {
    expect(parsePositiveUnitQuantity("5", false).toFixed(1)).toBe("5.0");
    expect(parsePositiveUnitQuantity("5.0", false).toFixed(1)).toBe("5.0");
    expect(parsePositiveUnitQuantity("2.5", true).toFixed(1)).toBe("2.5");

    expect(() => parsePositiveUnitQuantity("1.5", false)).toThrow(ValidationDomainError);
    expect(() => parseSignedUnitQuantity("-1.2", false)).toThrow(ValidationDomainError);
    expect(() => parseSignedUnitQuantity("0", true)).toThrow(ValidationDomainError);
    expect(() => parsePositiveUnitQuantity("1.12", true)).toThrow(ValidationDomainError);
  });

  it("converts purchase/sale units to base quantities and base unit costs", () => {
    expect(convertToBaseQuantity("2", "90.0").toFixed(1)).toBe("180.0");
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
    expect(ensureNonNegativeBalance("10.0", "-4.0", false)).toBe("6.0");
    expect(() => ensureNonNegativeBalance("3.0", "-4.0", false)).toThrow(ValidationDomainError);
    expect(() => ensureNonNegativeBalance("10.0", "-8.0", false, "3.0")).toThrow(
      ValidationDomainError,
    );
    expect(ensureNonNegativeBalance("10.0", "-7.0", false, "3.0")).toBe("3.0");
    expect(ensureNonNegativeBalance("3.0", "-4.0", true)).toBe("-1.0");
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

    // Floors at 0.0000 if return credit value exceeds prior total inventory valuation
    expect(
      calculatePurchaseReturnWac({
        priorQtyOnHand: "20.0",
        priorAvgCost: "100.0000",
        returnBaseQty: "10.0",
        returnBaseUnitCost: "500.0000",
      }),
    ).toBe("0.0000");
  });
});
