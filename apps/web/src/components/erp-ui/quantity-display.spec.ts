import { describe, expect, it } from "vitest";
import { buildQuantityDisplayModel } from "./quantity-display-helpers";

describe("buildQuantityDisplayModel", () => {
  it("flags stored values with meaningful precision beyond display scale", () => {
    expect(buildQuantityDisplayModel("2.9718000000", 2, "MTR")).toEqual({
      displayText: "2.97 MTR",
      exactText: "2.9718 MTR",
      hasExtraPrecision: true,
    });

    expect(buildQuantityDisplayModel("0.1147572", 2, "MTR")).toEqual({
      displayText: "0.11 MTR",
      exactText: "0.1147572 MTR",
      hasExtraPrecision: true,
    });
  });

  it("does not show extra-precision cue when trailing zeros match display scale", () => {
    expect(buildQuantityDisplayModel("100.0000", 2, "MTR")).toEqual({
      displayText: "100.00 MTR",
      exactText: "100 MTR",
      hasExtraPrecision: false,
    });

    expect(buildQuantityDisplayModel("-2.9718", 2, "MTR", true)).toEqual({
      displayText: "-2.97 MTR",
      exactText: "-2.9718 MTR",
      hasExtraPrecision: true,
    });

    expect(buildQuantityDisplayModel("2.9718", 2, "MTR", true)).toEqual({
      displayText: "+2.97 MTR",
      exactText: "+2.9718 MTR",
      hasExtraPrecision: true,
    });
  });
});
