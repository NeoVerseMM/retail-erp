import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  normalizeExpenseAmount,
  normalizeExpenseVoidReason,
  parseStrictExpenseCalendarDate,
  validateExpenseIncurredAt,
} from "./expense-validator.js";

describe("expense-validator", () => {
  it("normalizes positive expense amounts matching tenant currencyScale to 2 decimals", () => {
    expect(normalizeExpenseAmount("150000", 0)).toBe("150000.00");
    expect(normalizeExpenseAmount("150000.00", 0)).toBe("150000.00");
    expect(normalizeExpenseAmount("125.75", 2)).toBe("125.75");
  });

  it("rejects zero, negative, malformed, or over-scale expense amounts", () => {
    expect(() => normalizeExpenseAmount("0", 0)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("-500", 0)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("1500.5", 0)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("10.123", 2)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("10.123", 4)).toThrow(ValidationDomainError);
    expect(() => normalizeExpenseAmount("abc", 0)).toThrow(ValidationDomainError);
  });

  it("validates incurredAt and void reasons", () => {
    const dt = new Date("2026-11-20T10:00:00.000Z");
    expect(validateExpenseIncurredAt(dt)).toEqual(dt);
    expect(() => validateExpenseIncurredAt(new Date("invalid"))).toThrow(ValidationDomainError);

    expect(normalizeExpenseVoidReason("  Duplicate bill entry  ")).toBe("Duplicate bill entry");
    expect(() => normalizeExpenseVoidReason("no")).toThrow(ValidationDomainError);
  });

  it("validates strict YYYY-MM-DD calendar filter dates and rejects impossible dates", () => {
    expect(parseStrictExpenseCalendarDate("2026-11-20", "start", "fromDate").toISOString()).toBe(
      "2026-11-20T00:00:00.000Z",
    );
    expect(parseStrictExpenseCalendarDate("2026-11-20", "end", "toDate").toISOString()).toBe(
      "2026-11-20T23:59:59.999Z",
    );
    expect(() => parseStrictExpenseCalendarDate("2026-99-99", "start", "fromDate")).toThrow(
      expect.objectContaining({ code: "INVALID_DATE" }),
    );
    expect(() => parseStrictExpenseCalendarDate("2026-02-30", "end", "toDate")).toThrow(
      expect.objectContaining({ code: "INVALID_DATE" }),
    );
    expect(
      parseStrictExpenseCalendarDate(
        "2026-11-20",
        "start",
        "fromDate",
        "Asia/Yangon",
      ).toISOString(),
    ).toBe("2026-11-19T17:30:00.000Z");
    expect(
      parseStrictExpenseCalendarDate("2026-11-20", "end", "toDate", "Asia/Yangon").toISOString(),
    ).toBe("2026-11-20T17:29:59.999Z");
  });
});
