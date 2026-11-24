import { describe, expect, it } from "vitest";
import { formatWorkspaceOptionLabel, getUserInitials } from "./user-initials";

describe("getUserInitials", () => {
  it("extracts two uppercase initials from multi-word Latin names", () => {
    expect(getUserInitials("Aung Hein Htet", "aung@duwun-star.local")).toEqual({
      initials: "AH",
      isMyanmar: false,
    });
    expect(getUserInitials("Pilot Shop Owner")).toEqual({
      initials: "PS",
      isMyanmar: false,
    });
  });

  it("strips parenthetical role suffixes from seeded staff display names", () => {
    expect(getUserInitials("U Aung Kyaw (Duwun Star Owner)")).toEqual({
      initials: "UA",
      isMyanmar: false,
    });
    expect(getUserInitials("Daw Thandar (Shop Manager)")).toEqual({
      initials: "DT",
      isMyanmar: false,
    });
    expect(getUserInitials("Ko Min Htet (Cashier)")).toEqual({
      initials: "KM",
      isMyanmar: false,
    });
  });

  it("handles single-word Latin names cleanly", () => {
    expect(getUserInitials("Aung")).toEqual({
      initials: "A",
      isMyanmar: false,
    });
    expect(getUserInitials("  thandar  ")).toEqual({
      initials: "T",
      isMyanmar: false,
    });
  });

  it("preserves Myanmar Unicode orthographic clusters without mid-grapheme splitting", () => {
    expect(getUserInitials("ဦးအောင်ကျော်")).toEqual({
      initials: "ဦး",
      isMyanmar: true,
    });
    expect(getUserInitials("ဦးအောင်ကျော် (ဆိုင်ရှင်)")).toEqual({
      initials: "ဦး",
      isMyanmar: true,
    });
    // "အောင်" -> "အော" (len 3) + "ဟိန်း" -> "ဟိ" (len 2) = len 5 (> 4), so keeps 1st cluster "အော"
    expect(getUserInitials("အောင် ဟိန်း ထက်")).toEqual({
      initials: "အော",
      isMyanmar: true,
    });
    // Short spaced Myanmar clusters ("မ" + "ထ" = len 2 <= 4) keep both initials
    expect(getUserInitials("မင်း ထက်")).toEqual({
      initials: "မထ",
      isMyanmar: true,
    });
    expect(getUserInitials("ဩဘာ")).toEqual({
      initials: "ဩ",
      isMyanmar: true,
    });
  });

  it("falls back to email local-part tokens when fullName is empty or only parenthetical", () => {
    expect(getUserInitials("", "aung.hein@duwun-star.local")).toEqual({
      initials: "AH",
      isMyanmar: false,
    });
    expect(getUserInitials("   ", "owner@duwun-star.local")).toEqual({
      initials: "O",
      isMyanmar: false,
    });
    expect(getUserInitials("(Cashier)", "ko_min-htet+pos@duwun-star.local")).toEqual({
      initials: "KM",
      isMyanmar: false,
    });
  });

  it("returns default 'U' fallback when both fullName and email are empty", () => {
    expect(getUserInitials(null, null)).toEqual({
      initials: "U",
      isMyanmar: false,
    });
    expect(getUserInitials("   ", "   @duwun-star.local")).toEqual({
      initials: "U",
      isMyanmar: false,
    });
  });
});

describe("formatWorkspaceOptionLabel", () => {
  it("strips redundant Demo Workspace and UAT Sandbox suffixes while appending mode", () => {
    expect(formatWorkspaceOptionLabel("Duwun Star — Demo Workspace", "DEMO")).toBe(
      "Duwun Star (DEMO)",
    );
    expect(formatWorkspaceOptionLabel("Duwun Star - UAT Sandbox", "UAT")).toBe("Duwun Star (UAT)");
    expect(formatWorkspaceOptionLabel("Duwun Star Electrical", "LIVE")).toBe(
      "Duwun Star Electrical (LIVE)",
    );
  });
});
