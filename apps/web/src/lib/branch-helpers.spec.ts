import { describe, expect, it } from "vitest";
import { filterActiveBranches, hasMultipleBranches } from "./branch-helpers";

describe("branch-helpers", () => {
  describe("filterActiveBranches", () => {
    it("returns empty array for undefined or empty input and excludes inactive branches", () => {
      expect(filterActiveBranches(undefined)).toEqual([]);
      expect(filterActiveBranches([])).toEqual([]);
      expect(
        filterActiveBranches([
          { id: "1", isActive: true },
          { id: "2", isActive: false },
          { id: "3" },
        ]),
      ).toEqual([{ id: "1", isActive: true }, { id: "3" }]);
    });
  });

  describe("hasMultipleBranches", () => {
    it("returns false for 0, 1 active, or 1 active + 1 inactive branch", () => {
      expect(hasMultipleBranches(undefined)).toBe(false);
      expect(hasMultipleBranches([])).toBe(false);
      expect(hasMultipleBranches([{ id: "main", isActive: true }])).toBe(false);
      expect(
        hasMultipleBranches([
          { id: "main", isActive: true },
          { id: "old", isActive: false },
        ]),
      ).toBe(false);
    });

    it("returns true when 2 or more active branches exist", () => {
      expect(
        hasMultipleBranches([
          { id: "main", isActive: true },
          { id: "wh1", isActive: true },
        ]),
      ).toBe(true);
      expect(hasMultipleBranches([{ isActive: undefined }, { isActive: undefined }])).toBe(true);
    });
  });
});
