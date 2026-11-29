import { describe, expect, it } from "vitest";
import { formatDisplayDate, formatDisplayDateTime } from "./date-format";

describe("date-format helpers", () => {
  const sampleIso = "2026-11-27T08:15:00.000Z";

  it("formats dates with en-GB for EN and my-MM-u-nu-latn (Latin digits) for MY in Asia/Yangon", () => {
    const enDate = formatDisplayDate(sampleIso, "EN");
    const myDate = formatDisplayDate(sampleIso, "MY");

    expect(enDate).toContain("2026");
    expect(enDate).toContain("27");
    expect(myDate).toContain("2026");
    expect(myDate).toContain("27");
    // Ensure Latin digits rather than Myanmar Unicode digits
    expect(myDate).not.toMatch(/[\u1040-\u1049]/);
  });

  it("formats date-times in Asia/Yangon (+06:30) cleanly without Myanmar numerals", () => {
    const enDt = formatDisplayDateTime(sampleIso, "EN");
    const myDt = formatDisplayDateTime(sampleIso, "MY");

    expect(enDt).toContain("02:45");
    expect(myDt).toContain("2026");
    expect(myDt).not.toMatch(/[\u1040-\u1049]/);
  });

  it("returns em dash for empty or nullish dates", () => {
    expect(formatDisplayDate(null, "EN")).toBe("—");
    expect(formatDisplayDateTime(undefined, "MY")).toBe("—");
  });
});
