import { describe, expect, it } from "vitest";
import { formatFilterDropdownOptionLabel, isFilterDropdownActive } from "./filter-dropdown-helpers";

describe("FilterDropdown helpers", () => {
  it("formats option labels with optional numeric counts cleanly", () => {
    expect(formatFilterDropdownOptionLabel({ value: "", label: "All statuses" })).toBe(
      "All statuses",
    );
    expect(
      formatFilterDropdownOptionLabel({ value: "FINALIZED", label: "Finalized", count: 14 }),
    ).toBe("Finalized (14)");
    expect(formatFilterDropdownOptionLabel({ value: "DRAFT", label: "Draft", count: 0 })).toBe(
      "Draft (0)",
    );
  });

  it("detects active vs default baseline filter values accurately", () => {
    expect(isFilterDropdownActive("")).toBe(false);
    expect(isFilterDropdownActive("FINALIZED")).toBe(true);
    expect(isFilterDropdownActive("ALL", "ALL")).toBe(false);
    expect(isFilterDropdownActive("OPEN_AR", "ALL")).toBe(true);
  });
});
