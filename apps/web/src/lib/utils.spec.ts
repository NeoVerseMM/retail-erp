import { describe, expect, it } from "vitest";
import { cn } from "./utils.js";

describe("cn utility", () => {
  it("merges conditional Tailwind classes cleanly", () => {
    expect(cn("px-2 py-1", "px-4", false && "hidden")).toBe("py-1 px-4");
  });
});
