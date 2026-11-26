import { describe, expect, it } from "vitest";
import { addCalendarDays, businessDateBounds, toBusinessDate } from "./business-date.js";

describe("business-date utilities", () => {
  it("converts UTC instants to Asia/Yangon business dates across midnight (+06:30)", () => {
    // 2026-11-26T17:29:59.999Z -> 2026-11-26 23:59:59.999 MMT
    expect(toBusinessDate(new Date("2026-11-26T17:29:59.999Z"), "Asia/Yangon")).toBe("2026-11-26");
    // 2026-11-26T17:30:00.000Z -> 2026-11-27 00:00:00.000 MMT
    expect(toBusinessDate(new Date("2026-11-26T17:30:00.000Z"), "Asia/Yangon")).toBe("2026-11-27");
    // 2026-11-26T18:00:00.000Z -> 2026-11-27 00:30:00.000 MMT
    expect(toBusinessDate(new Date("2026-11-26T18:00:00.000Z"), "Asia/Yangon")).toBe("2026-11-27");
  });

  it("computes exact UTC bounds for a business date in Asia/Yangon", () => {
    const bounds = businessDateBounds("2026-11-27", "Asia/Yangon");
    expect(bounds.startUtc.toISOString()).toBe("2026-11-26T17:30:00.000Z");
    expect(bounds.endUtc.toISOString()).toBe("2026-11-27T17:29:59.999Z");
  });

  it("adds calendar days accurately across month boundaries", () => {
    expect(addCalendarDays("2026-11-15", 30)).toBe("2026-12-15");
    expect(addCalendarDays("2026-01-31", 30)).toBe("2026-03-02");
  });
});
