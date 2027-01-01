import { describe, expect, it } from "vitest";
import {
  DISALLOWED_POS_PIN_ROUTE_PREFIXES,
  getSidebarNavigationModel,
  getVisibleDomainGroups,
  getVisibleModules,
  isPathnameAllowedForPosPin,
  resolvePosPinFallbackRoute,
} from "./erp-navigation";

describe("erp-navigation POS_PIN confinement", () => {
  const fullOwnerPermissions = () => true;

  it("exposes back-office admin modules under standard PASSWORD sessions", () => {
    const visible = getVisibleModules(fullOwnerPermissions, { sessionKind: "PASSWORD" });
    const hrefs = visible.map((m) => m.href);

    expect(hrefs).toContain("/admin/pos");
    expect(hrefs).toContain("/admin/cash");
    expect(hrefs).toContain("/admin/profile");
    expect(hrefs).toContain("/admin/settings");
    expect(hrefs).toContain("/admin/users");
    expect(hrefs).toContain("/admin/branches");
    expect(hrefs).toContain("/admin/imports");
    expect(hrefs).toContain("/admin/audit-logs");
  });

  it("hides all back-office admin/account modules during POS_PIN shared-counter sessions even for owners", () => {
    const visible = getVisibleModules(fullOwnerPermissions, { sessionKind: "POS_PIN" });
    const hrefs = visible.map((m) => m.href);

    // Allowed counter operational modules
    expect(hrefs).toContain("/admin");
    expect(hrefs).toContain("/admin/pos");
    expect(hrefs).toContain("/admin/cash");
    expect(hrefs).toContain("/admin/invoices");
    expect(hrefs).toContain("/admin/payments");
    expect(hrefs).toContain("/admin/customers");

    // Disallowed back-office / personal security modules
    for (const prefix of DISALLOWED_POS_PIN_ROUTE_PREFIXES) {
      expect(hrefs).not.toContain(prefix);
    }

    const domainGroups = getVisibleDomainGroups(fullOwnerPermissions, { sessionKind: "POS_PIN" });
    expect(domainGroups.map((g) => g.domain)).not.toContain("admin");
  });

  it("validates POS_PIN pathname allowlist including nested routes and dot-segment traversal", () => {
    expect(isPathnameAllowedForPosPin("/admin")).toBe(true);
    expect(isPathnameAllowedForPosPin("/admin/pos")).toBe(true);
    expect(isPathnameAllowedForPosPin("/admin/cash")).toBe(true);
    expect(isPathnameAllowedForPosPin("/admin/cash/sessions/sess-1")).toBe(true);
    expect(isPathnameAllowedForPosPin("/admin/invoices/inv-1")).toBe(true);

    expect(isPathnameAllowedForPosPin("/admin/profile")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/settings")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/users")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/users/roles/new")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/roles")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/branches/new")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/imports")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/design-system")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/audit-logs")).toBe(false);

    // Dot-segment path traversal into disallowed back-office route
    expect(isPathnameAllowedForPosPin("/admin/pos/../settings")).toBe(false);
    expect(isPathnameAllowedForPosPin("/admin/cash/../profile")).toBe(false);
  });

  it("resolves safe POS_PIN fallback destination based on sales.create permission", () => {
    expect(resolvePosPinFallbackRoute((code) => code === "sales.create")).toBe("/admin/pos");
    expect(resolvePosPinFallbackRoute(() => false)).toBe("/counter");
  });

  it("groups sidebar into pinned Home/POS, 3 operational clusters, and collapsible admin modules", () => {
    const ownerModel = getSidebarNavigationModel(fullOwnerPermissions, { sessionKind: "PASSWORD" });
    expect(ownerModel.pinnedTop.map((m) => m.key)).toEqual(["dashboard", "pos"]);
    expect(ownerModel.clusters.map((c) => c.key)).toEqual([
      "dailySales",
      "inventorySupply",
      "peopleFinance",
    ]);
    expect(ownerModel.adminModules.map((m) => m.key)).toContain("settings");
    expect(ownerModel.adminModules.map((m) => m.key)).toContain("branches");

    const pinModel = getSidebarNavigationModel(fullOwnerPermissions, { sessionKind: "POS_PIN" });
    expect(pinModel.adminModules).toEqual([]);
  });

  it("keeps Cashier sidebar focused by hiding admin/backoffice modules (branches, imports, loyalty, accounting)", () => {
    const cashierPerms = new Set([
      "branches.read",
      "products.read",
      "inventory.read",
      "customers.read",
      "customers.write",
      "sales.create",
      "invoices.read",
      "invoices.finalize",
      "payments.write",
      "receipts.read",
      "cash.session.operate",
      "inventory.count",
      "expenses.write",
    ]);
    const visible = getVisibleModules((code) => cashierPerms.has(code), {
      sessionKind: "PASSWORD",
    });
    const keys = visible.map((m) => m.key);
    expect(keys).toContain("pos");
    expect(keys).toContain("cash");
    expect(keys).toContain("invoices");
    expect(keys).not.toContain("branches");
    expect(keys).not.toContain("imports");
    expect(keys).not.toContain("loyalty");
    expect(keys).not.toContain("accounting");
    expect(keys).not.toContain("reports");
    expect(keys).not.toContain("users");
  });
});
