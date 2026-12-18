import { describe, expect, it } from "vitest";
import { isDigitOnlyInput } from "./numeric-input-normalization";

describe("isDigitOnlyInput", () => {
  it("is true for numeric, decimal, and tel input modes or tel type", () => {
    expect(isDigitOnlyInput("numeric", "text")).toBe(true);
    expect(isDigitOnlyInput("decimal", undefined)).toBe(true);
    expect(isDigitOnlyInput("tel", "text")).toBe(true);
    expect(isDigitOnlyInput(undefined, "tel")).toBe(true);
  });

  it("is false for free-text, search, email, and password inputs without a numeric mode", () => {
    expect(isDigitOnlyInput(undefined, "text")).toBe(false);
    expect(isDigitOnlyInput("search", "search")).toBe(false);
    expect(isDigitOnlyInput("email", "email")).toBe(false);
    expect(isDigitOnlyInput(undefined, "password")).toBe(false);
  });
});
