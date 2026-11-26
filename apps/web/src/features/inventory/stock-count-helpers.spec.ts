import { describe, expect, it } from "vitest";
import {
  computeSessionProgressPercent,
  formatPriorityReasonLabel,
  validateCountedQuantityInput,
} from "./stock-count-helpers";

describe("stock-count-helpers", () => {
  it("validates zero and positive 4-dp count quantities respecting unit decimal capability", () => {
    expect(validateCountedQuantityInput("0", false)).toEqual({ valid: true, normalized: "0" });
    expect(validateCountedQuantityInput("3.25", true)).toEqual({
      valid: true,
      normalized: "3.25",
    });

    expect(validateCountedQuantityInput("1.5", false).valid).toBe(false);
    expect(validateCountedQuantityInput("-2", true).valid).toBe(false);
    expect(validateCountedQuantityInput("1.12345", true).valid).toBe(false);
  });

  it("formats priority reason badges and calculates session progress", () => {
    expect(formatPriorityReasonLabel("FREQUENT_MISMATCH")).toBe("Frequent Mismatch");
    expect(
      computeSessionProgressPercent({
        totalLines: 10,
        countedLines: 6,
        skippedLines: 2,
        adjustedLines: 0,
      }),
    ).toBe(80);
    expect(
      computeSessionProgressPercent({
        totalLines: 0,
        countedLines: 0,
        skippedLines: 0,
        adjustedLines: 0,
      }),
    ).toBe(0);
  });
});
