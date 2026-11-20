import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  calculateBaseUnitCostFromPurchaseUnit,
  calculateWeightedAverageCost,
  convertToBaseQuantity,
  ensureNonNegativeBalance,
  parsePositiveUnitQuantity,
  parseSignedUnitQuantity,
} from "./inventory-math.js";

describe("inventory-math domain rules", () => {
  it("enforces unit fractional rules on quantities (OBD-03)", () => {
    expect(parsePositiveUnitQuantity("5", false).toFixed(4)).toBe("5.0000");
    expect(parsePositiveUnitQuantity("5.0000", false).toFixed(4)).toBe("5.0000");
    expect(parsePositiveUnitQuantity("2.5000", true).toFixed(4)).toBe("2.5000");

    expect(() => parsePositiveUnitQuantity("1.5", false)).toThrow(ValidationDomainError);
    expect(() => parseSignedUnitQuantity("-1.25", false)).toThrow(ValidationDomainError);
    expect(() => parseSignedUnitQuantity("0", true)).toThrow(ValidationDomainError);
    expect(() => parsePositiveUnitQuantity("1.12345", true)).toThrow(ValidationDomainError);
  });

  it("converts purchase/sale units to base quantities and base unit costs", () => {
    expect(convertToBaseQuantity("2", "90.0000").toFixed(4)).toBe("180.0000");
    expect(calculateBaseUnitCostFromPurchaseUnit("49500.0000", "90.0000").toFixed(4)).toBe(
      "550.0000",
    );
  });

  it("calculates Weighted Average Cost across positive and non-positive stock (OBD-04)", () => {
    expect(
      calculateWeightedAverageCost({
        priorQtyOnHand: "0.0000",
        priorAvgCost: "0.0000",
        incomingBaseQty: "100.0000",
        incomingBaseUnitCost: "500.0000",
      }),
    ).toBe("500.0000");

    expect(
      calculateWeightedAverageCost({
        priorQtyOnHand: "100.0000",
        priorAvgCost: "500.0000",
        incomingBaseQty: "100.0000",
        incomingBaseUnitCost: "600.0000",
      }),
    ).toBe("550.0000");

    // Resets directly when prior stock was negative
    expect(
      calculateWeightedAverageCost({
        priorQtyOnHand: "-10.0000",
        priorAvgCost: "400.0000",
        incomingBaseQty: "20.0000",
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
  });
});
