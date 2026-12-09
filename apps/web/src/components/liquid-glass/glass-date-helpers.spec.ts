import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  buildMonthGrid,
  computeQuickDateRanges,
  formatDisplayDate,
  formatDisplayDateRange,
  parseIsoDate,
} from "./glass-date-helpers";

describe("Liquid Glass Date Picker Helpers", () => {
  it("parses valid strict ISO dates and rejects invalid calendar dates", () => {
    expect(parseIsoDate("2026-12-10")).toEqual({ year: 2026, month: 11, day: 10 });
    expect(parseIsoDate("2024-02-29")).toEqual({ year: 2024, month: 1, day: 29 });
    expect(parseIsoDate("2026-02-29")).toBeNull(); // Non-leap year
    expect(parseIsoDate("2026-13-01")).toBeNull();
    expect(parseIsoDate("")).toBeNull();
  });

  it("shifts ISO dates cleanly across month and year boundaries", () => {
    expect(addDaysIso("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDaysIso("2026-12-10", -6)).toBe("2026-12-04");
    expect(addDaysIso("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("builds a stable 42-day calendar grid with outside-month padding", () => {
    const grid = buildMonthGrid(2026, 11); // December 2026
    expect(grid).toHaveLength(42);
    expect(grid.filter((c) => !c.isOutside)).toHaveLength(31);
    expect(grid.find((c) => !c.isOutside)?.iso).toBe("2026-12-01");
  });

  it("computes quick ERP date presets accurately including January year rollover", () => {
    const janPresets = computeQuickDateRanges("2026-01-05");
    expect(janPresets.find((p) => p.key === "lastMonth")).toEqual({
      key: "lastMonth",
      fromDate: "2025-12-01",
      toDate: "2025-12-31",
    });
    expect(janPresets.find((p) => p.key === "last7Days")).toEqual({
      key: "last7Days",
      fromDate: "2025-12-30",
      toDate: "2026-01-05",
    });
  });

  it("formats single dates and ranges compactly across EN and MY locales", () => {
    expect(formatDisplayDate("2026-12-10", "EN")).toBe("10 Dec 2026");
    expect(formatDisplayDate("2026-12-10", "MY")).toBe("10 ဒီ 2026");
    expect(formatDisplayDateRange("2026-12-01", "2026-12-10", "EN", "Date range")).toBe(
      "01 Dec – 10 Dec 2026",
    );
    expect(formatDisplayDateRange("2026-12-28", "2027-01-04", "EN", "Date range")).toBe(
      "28 Dec 2026 – 04 Jan 2027",
    );
    expect(formatDisplayDateRange("", "", "EN", "Date range")).toBe("Date range");
  });
});
