import { describe, expect, it } from "vitest";
import { normalizePhone } from "./phone.util.js";

describe("normalizePhone", () => {
  it("strips whitespace, hyphens, and parentheses", () => {
    expect(normalizePhone(" (0925) 000-1234 ")).toBe("09250001234");
  });

  it("treats Myanmar-digit and ASCII-digit numbers as identical", () => {
    expect(normalizePhone("၀၉၂၅ ၀၀၀-၁၂၃၄")).toBe("09250001234");
    expect(normalizePhone("+၉၅၉၂၅၀၀၀၁၂၃၄")).toBe(normalizePhone("+959250001234"));
  });
});
