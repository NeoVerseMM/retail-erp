import { describe, expect, it } from "vitest";
import {
  applyTenantProfileToSession,
  applyUserProfileToSession,
  hasAdminManagementAccess,
  resolvePostLoginDestination,
  resolveSafeAdminRedirect,
  type AuthSession,
} from "./auth-session-helpers";

function createMockSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    accessToken: "token-1",
    expiresInSeconds: 900,
    audience: "retail-erp:staff",
    actorType: "STAFF",
    user: {
      id: "user-1",
      email: "owner@duwun-star.local",
      fullName: "U Aung Kyaw",
      phone: "09250001001",
      platformRole: "NONE",
    },
    tenant: {
      id: "tenant-live",
      slug: "duwun-star",
      domainCode: "DUWUNSTAR",
      name: "Duwun Star",
      nameSecondary: "ဓူဝံကြယ်",
      status: "ACTIVE",
      workspaceMode: "LIVE",
      organizationGroupSlug: "duwun-star",
      defaultCurrency: "MMK",
      currencyScale: 0,
      timezone: "Asia/Yangon",
    },
    customer: null,
    memberships: [
      {
        membershipId: "mem-live",
        tenantId: "tenant-live",
        tenantSlug: "duwun-star",
        tenantDomainCode: "DUWUNSTAR",
        tenantName: "Duwun Star",
        tenantNameSecondary: "ဓူဝံကြယ်",
        tenantStatus: "ACTIVE",
        workspaceMode: "LIVE",
        organizationGroupSlug: "duwun-star",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        isOwner: true,
        status: "ACTIVE",
      },
      {
        membershipId: "mem-demo",
        tenantId: "tenant-demo",
        tenantSlug: "duwun-star-demo",
        tenantDomainCode: "DUWUNSTAR_DEMO",
        tenantName: "Duwun Star — Demo Workspace",
        tenantNameSecondary: null,
        tenantStatus: "ACTIVE",
        workspaceMode: "DEMO",
        organizationGroupSlug: "duwun-star",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        isOwner: true,
        status: "ACTIVE",
      },
    ],
    permissions: ["sales.create", "settings.read", "settings.write"],
    preferences: null,
    portalPreferences: null,
    ...overrides,
  };
}

describe("auth-session-helpers", () => {
  it("immutably applies shop profile changes to active tenant and matching membership", () => {
    const base = createMockSession();
    const next = applyTenantProfileToSession(base, {
      tenantId: "tenant-live",
      name: "Duwun Star Electrical",
      nameSecondary: "ဓူဝံကြယ် လျှပ်စစ်",
      timezone: "Asia/Bangkok",
    });

    expect(next?.tenant?.name).toBe("Duwun Star Electrical");
    expect(next?.tenant?.nameSecondary).toBe("ဓူဝံကြယ် လျှပ်စစ်");
    expect(next?.tenant?.timezone).toBe("Asia/Bangkok");
    expect(next?.memberships[0]?.tenantName).toBe("Duwun Star Electrical");
    expect(next?.memberships[0]?.tenantNameSecondary).toBe("ဓူဝံကြယ် လျှပ်စစ်");
    expect(next?.memberships[1]?.tenantName).toBe("Duwun Star — Demo Workspace");
    expect(base.tenant?.name).toBe("Duwun Star");
  });

  it("immutably updates user profile name and phone", () => {
    const base = createMockSession();
    const next = applyUserProfileToSession(base, {
      fullName: "Daw Mya Mya",
      phone: "09400001122",
    });

    expect(next?.user.fullName).toBe("Daw Mya Mya");
    expect(next?.user.phone).toBe("09400001122");
    expect(base.user.fullName).toBe("U Aung Kyaw");
  });

  it("enforces admin management access vs cashier counter redirect rules", () => {
    const cashierPerms = ["sales.create", "invoices.read", "receipts.read", "customers.read"];
    expect(hasAdminManagementAccess(cashierPerms)).toBe(false);
    expect(hasAdminManagementAccess(["settings.read"])).toBe(true);
    expect(hasAdminManagementAccess(["reports.read"])).toBe(true);

    expect(resolvePostLoginDestination({ permissions: cashierPerms }, "staff", null)).toBe(
      "/admin/pos",
    );
    expect(resolvePostLoginDestination({ permissions: ["reports.read"] }, "admin", null)).toBe(
      "/admin",
    );
    expect(
      resolvePostLoginDestination({ permissions: cashierPerms }, "staff", "/admin/customers"),
    ).toBe("/admin/customers");
    expect(resolvePostLoginDestination({ permissions: cashierPerms }, "staff", "//evil.com")).toBe(
      "/admin/pos",
    );
  });

  it("enforces path-segment boundary and rejects backslashes or control whitespace on redirects", () => {
    expect(resolveSafeAdminRedirect("/admin")).toBe("/admin");
    expect(resolveSafeAdminRedirect("/admin/pos")).toBe("/admin/pos");
    expect(resolveSafeAdminRedirect("/admin/settings?tab=1")).toBe("/admin/settings?tab=1");

    expect(resolveSafeAdminRedirect("/admin-foo")).toBeNull();
    expect(resolveSafeAdminRedirect("/admin\\evil")).toBeNull();
    expect(resolveSafeAdminRedirect("//evil.com")).toBeNull();
    expect(resolveSafeAdminRedirect("/admin/pos\r\nSet-Cookie:evil=1")).toBeNull();
    expect(resolveSafeAdminRedirect("/admin\tevil")).toBeNull();
    expect(resolveSafeAdminRedirect("https://evil.example/admin")).toBeNull();
  });
});
