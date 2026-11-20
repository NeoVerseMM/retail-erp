import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  normalizeExpenseAmount,
  normalizeExpenseVoidReason,
  validateExpenseIncurredAt,
} from "./expense-validator.js";

describe("expense-validator", () => {
  it("normalizes positive expense amounts matching tenant currencyScale to 4 decimals", () => {
    expect(normalizeExpenseAmount("150000", 0)).toBe("150000.0000");
    expect(normalizeExpenseAmount("150000.00", 0)).toBe("150000.0000");
    expect(normalizeExpenseAmount("125.75", 2)).toBe("125.7500");
  });

  it("rejects zero, negative, malformed, or over-scale expense amounts", () => {
    expect(() => normalizeExpenseAmount("0", 0)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("-500", 0)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("1500.5", 0)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("10.123", 2)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("abc", 0)).toThrow(ValidationDomainError);
  });

  it("validates incurredAt and void reasons", () => {
    const dt = new Date("2026-11-20T10:00:00.000Z");
    expect(validateExpenseIncurredAt(dt)).toEqual(dt);
    expect(() => validateExpenseIncurredAt(new Date("invalid"))).toThrow(ValidationDomainError);

    expect(normalizeExpenseVoidReason("  Duplicate bill entry  ")).toBe("Duplicate bill entry");
    expect(() => normalizeExpenseVoidReason("no")).toThrow(ValidationDomainError);
  });
});
