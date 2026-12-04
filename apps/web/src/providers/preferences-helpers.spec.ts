import { describe, expect, it } from "vitest";
import { getVisibleDomainGroups, getVisibleModules } from "@/components/erp-shell/erp-navigation";
import {
  buildOptimisticPreferences,
  DEFAULT_USER_PREFERENCES,
  parseMotionPreference,
  resolveColorSchemeMetaValue,
  resolveIsDarkTheme,
  resolveIsReducedMotion,
} from "./preferences-helpers";

describe("Preferences helpers and ERP navigation visibility", () => {
  it("resolves Light, Dark, and System theme preferences accurately", () => {
    expect(resolveIsDarkTheme("LIGHT", true)).toBe(false);
    expect(resolveIsDarkTheme("DARK", false)).toBe(true);
    expect(resolveIsDarkTheme("SYSTEM", true)).toBe(true);
    expect(resolveIsDarkTheme("SYSTEM", false)).toBe(false);

    expect(resolveColorSchemeMetaValue("LIGHT")).toBe("light");
    expect(resolveColorSchemeMetaValue("DARK")).toBe("dark");
    expect(resolveColorSchemeMetaValue("SYSTEM")).toBe("light dark");
  });

  it("honors OS reduced-motion unconditionally and parses client motion preferences safely", () => {
    expect(parseMotionPreference("REDUCE")).toBe("REDUCE");
    expect(parseMotionPreference("SYSTEM")).toBe("SYSTEM");
    expect(parseMotionPreference("INVALID")).toBe("SYSTEM");
    expect(parseMotionPreference(null)).toBe("SYSTEM");

    // OS prefers-reduced-motion: reduce ALWAYS wins regardless of app setting.
    expect(resolveIsReducedMotion("SYSTEM", true)).toBe(true);
    expect(resolveIsReducedMotion("REDUCE", true)).toBe(true);
    expect(resolveIsReducedMotion("REDUCE", false)).toBe(true);
    expect(resolveIsReducedMotion("SYSTEM", false)).toBe(false);
  });

  it("builds optimistic preference patches immutably without mutating baseline defaults", () => {
    const next = buildOptimisticPreferences(DEFAULT_USER_PREFERENCES, {
      navigationLayout: "TOP_MENU",
      themeMode: "DARK",
      locale: "MY",
      tableDensity: "COMPACT",
      sidebarCollapsed: true,
    });

    expect(next.navigationLayout).toBe("TOP_MENU");
    expect(next.themeMode).toBe("DARK");
    expect(next.locale).toBe("MY");
    expect(next.tableDensity).toBe("COMPACT");
    expect(next.sidebarCollapsed).toBe(true);
    expect(DEFAULT_USER_PREFERENCES.navigationLayout).toBe("DRAWER");
    expect(DEFAULT_USER_PREFERENCES.locale).toBe("EN");
  });

  it("always keeps Dashboard and System Settings visible even for minimal cashier permissions", () => {
    const cashierPerms = new Set(["sales.create", "invoices.read", "receipts.read"]);
    const visible = getVisibleModules((code) => cashierPerms.has(code));
    const hrefs = visible.map((m) => m.href);

    expect(hrefs).toContain("/admin");
    expect(hrefs).toContain("/admin/pos");
    expect(hrefs).toContain("/admin/invoices");
    expect(hrefs).toContain("/admin/payments");
    expect(hrefs).toContain("/admin/settings");
    expect(hrefs).toContain("/admin/profile");
    expect(hrefs).not.toContain("/admin/reports");
    expect(hrefs).not.toContain("/admin/users");
    expect(hrefs).not.toContain("/admin/audit-logs");

    const domains = getVisibleDomainGroups((code) => cashierPerms.has(code));
    expect(domains.map((d) => d.domain)).toEqual(["executive", "sales", "admin"]);
  });
});
