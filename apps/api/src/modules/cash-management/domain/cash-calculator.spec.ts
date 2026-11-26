import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  assertVarianceExplained,
  calculateCountTotal,
  calculateExpectedCash,
  calculateVariance,
} from "./cash-calculator.js";

const ACTIVE_MMK = [
  { value: "50.00" },
  { value: "100.00" },
  { value: "200.00" },
  { value: "500.00" },
  { value: "1000.00" },
  { value: "5000.00" },
  { value: "10000.00" },
  { value: "20000.00" },
];

describe("cash-calculator", () => {
  it("calculates opening float from mixed MMK denominations", () => {
    const result = calculateCountTotal(
      [
        { value: "10000", quantity: 5 },
        { value: "5000", quantity: 4 },
        { value: "1000", quantity: 10 },
        { value: "500", quantity: 3 },
        { value: "50", quantity: 0 },
      ],
      ACTIVE_MMK,
      0,
    );

    expect(result.totalAmount).toBe("81500");
    expect(result.lines).toEqual([
      { denominationValue: "10000.00", quantity: 5, lineTotal: "50000" },
      { denominationValue: "5000.00", quantity: 4, lineTotal: "20000" },
      { denominationValue: "1000.00", quantity: 10, lineTotal: "10000" },
      { denominationValue: "500.00", quantity: 3, lineTotal: "1500" },
      { denominationValue: "50.00", quantity: 0, lineTotal: "0" },
    ]);
  });

  it("rejects unknown, duplicate, negative, or fractional denomination quantities", () => {
    expect(() => calculateCountTotal([{ value: "250", quantity: 1 }], ACTIVE_MMK, 0)).toThrow(
      ValidationDomainError,
    );

    expect(() =>
      calculateCountTotal(
        [
          { value: "1000", quantity: 1 },
          { value: "1000.00", quantity: 2 },
        ],
        ACTIVE_MMK,
        0,
      ),
    ).toThrow(ValidationDomainError);

    expect(() => calculateCountTotal([{ value: "1000", quantity: -1 }], ACTIVE_MMK, 0)).toThrow(
      ValidationDomainError,
    );

    expect(() => calculateCountTotal([{ value: "1000", quantity: 1.5 }], ACTIVE_MMK, 0)).toThrow(
      ValidationDomainError,
    );
  });

  it("calculates expected closing cash across all IN and OUT cash movement types (excluding non-cash)", () => {
    const expected = calculateExpectedCash(
      "100000",
      [
        { movementType: "CASH_SALE", amount: "250000" },
        { movementType: "CUSTOMER_COLLECTION", amount: "75000" },
        { movementType: "OTHER_CASH_IN", amount: "20000" },
        { movementType: "CASH_REFUND", amount: "15000" },
        { movementType: "CASH_EXPENSE", amount: "12000" },
        { movementType: "SUPPLIER_PAYMENT", amount: "80000" },
        { movementType: "CASH_DROP", amount: "100000" },
        { movementType: "CASH_PAYMENT_REVERSAL", amount: "5000" },
      ],
      0,
    );

    // 100000 + 250000 + 75000 + 20000 - 15000 - 12000 - 80000 - 100000 - 5000 = 233000
    expect(expected).toBe("233000");
  });

  it("computes positive, negative, and zero variances and enforces variance explanation", () => {
    const shortage = calculateVariance("230000", "233000", 0);
    expect(shortage).toBe("-3000");
    expect(() => assertVarianceExplained(shortage, "")).toThrow(ValidationDomainError);
    expect(() => assertVarianceExplained(shortage, "ab")).toThrow(ValidationDomainError);
    expect(assertVarianceExplained(shortage, "Change miscount on busy afternoon")).toBe(
      "Change miscount on busy afternoon",
    );

    const overage = calculateVariance("235000", "233000", 0);
    expect(overage).toBe("2000");
    expect(() => assertVarianceExplained(overage, null)).toThrow(ValidationDomainError);

    const exact = calculateVariance("233000", "233000", 0);
    expect(exact).toBe("0");
    expect(assertVarianceExplained(exact, null)).toBeNull();
  });
});
