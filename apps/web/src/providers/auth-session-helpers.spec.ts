import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyTenantProfileToSession,
  applyUserProfileToSession,
  clearSessionExpiredNotice,
  consumeSessionExpiredNotice,
  hasAdminManagementAccess,
  hasSessionIdentityChanged,
  isAuthSyncBroadcastMessage,
  isSafeDownloadUrl,
  markSessionExpiredNotice,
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
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it("routes post-login destination purely from server-verified RBAC permissions", () => {
    const cashierPerms = ["sales.create", "invoices.read", "receipts.read", "customers.read"];
    expect(hasAdminManagementAccess(cashierPerms)).toBe(false);
    expect(hasAdminManagementAccess(["settings.read"])).toBe(true);
    expect(hasAdminManagementAccess(["reports.read"])).toBe(true);

    expect(resolvePostLoginDestination({ permissions: cashierPerms }, null)).toBe("/admin/pos");
    expect(resolvePostLoginDestination({ permissions: ["reports.read"] }, null)).toBe("/admin");
    expect(
      resolvePostLoginDestination({ permissions: ["sales.create", "reports.read"] }, null),
    ).toBe("/admin");
    expect(resolvePostLoginDestination({ permissions: cashierPerms }, "/admin/customers")).toBe(
      "/admin/customers",
    );
    expect(resolvePostLoginDestination({ permissions: cashierPerms }, "//evil.com")).toBe(
      "/admin/pos",
    );
  });

  it("enforces path-segment boundary, dot-segment normalization, and rejects backslashes or control whitespace on redirects", () => {
    expect(resolveSafeAdminRedirect("/admin")).toBe("/admin");
    expect(resolveSafeAdminRedirect("/admin/pos")).toBe("/admin/pos");
    expect(resolveSafeAdminRedirect("/admin/pos?tab=1")).toBe("/admin/pos?tab=1");
    expect(resolveSafeAdminRedirect("/admin/settings?tab=1")).toBe("/admin/settings?tab=1");
    expect(resolveSafeAdminRedirect("/admin/catalog/../pos?tab=1#cart")).toBe(
      "/admin/pos?tab=1#cart",
    );

    // Dot-segment escapes outside /admin must be rejected (and fallback to /admin via resolvePostLoginDestination)
    expect(resolveSafeAdminRedirect("/admin/../../counter")).toBeNull();
    expect(resolveSafeAdminRedirect("/admin/../login")).toBeNull();
    expect(resolveSafeAdminRedirect("/admin/%2e%2e/counter")).toBeNull();
    expect(
      resolvePostLoginDestination({ permissions: ["reports.read"] }, "/admin/../../counter"),
    ).toBe("/admin");
    expect(resolvePostLoginDestination({ permissions: ["reports.read"] }, "//evil.com")).toBe(
      "/admin",
    );

    expect(resolveSafeAdminRedirect("/admin-foo")).toBeNull();
    expect(resolveSafeAdminRedirect("/admin\\evil")).toBeNull();
    expect(resolveSafeAdminRedirect("//evil.com")).toBeNull();
    expect(resolveSafeAdminRedirect("/admin/pos\r\nSet-Cookie:evil=1")).toBeNull();
    expect(resolveSafeAdminRedirect("/admin\tevil")).toBeNull();
    expect(resolveSafeAdminRedirect("https://evil.example/admin")).toBeNull();
  });

  it("validates safe attachment download URLs and blocks dangerous protocols", () => {
    expect(isSafeDownloadUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeDownloadUrl("JAVASCRIPT:alert(1)")).toBe(false);
    expect(isSafeDownloadUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeDownloadUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeDownloadUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeDownloadUrl("//evil.example/payload.pdf")).toBe(false);
    expect(isSafeDownloadUrl("http://evil.example/receipt.pdf")).toBe(false);
    expect(isSafeDownloadUrl("")).toBe(false);
    expect(isSafeDownloadUrl(null)).toBe(false);

    expect(
      isSafeDownloadUrl(
        "https://s3.ap-southeast-1.amazonaws.com/retail-erp/receipt.png?X-Amz-Signature=abc",
      ),
    ).toBe(true);
    expect(isSafeDownloadUrl("/api/v1/attachments/att-1/raw")).toBe(true);
    expect(isSafeDownloadUrl("http://localhost:4000/api/v1/attachments/att-1/raw")).toBe(true);
    expect(isSafeDownloadUrl("http://127.0.0.1:9000/retail-erp/att-1")).toBe(true);
  });

  it("detects session identity boundary changes across tenant.id, user.id, actorType, and sessionKind", () => {
    const base = createMockSession({ sessionKind: "PASSWORD" });

    // Bootstrap from null should not flag an identity collision
    expect(hasSessionIdentityChanged(null, base)).toBe(false);
    expect(hasSessionIdentityChanged(undefined, base)).toBe(false);
    expect(hasSessionIdentityChanged(null, null)).toBe(false);

    // Session cleared/expired from an authenticated session is a boundary transition
    expect(hasSessionIdentityChanged(base, null)).toBe(true);

    // Token rotation with identical identity does not reset cache
    const refreshedSameIdentity = createMockSession({
      accessToken: "token-rotated-2",
      sessionKind: "PASSWORD",
    });
    expect(hasSessionIdentityChanged(base, refreshedSameIdentity)).toBe(false);

    // Tenant boundary change
    const otherTenant = createMockSession({
      sessionKind: "PASSWORD",
      tenant: {
        ...base.tenant!,
        id: "tenant-demo",
        domainCode: "DUWUNSTAR_DEMO",
      },
    });
    expect(hasSessionIdentityChanged(base, otherTenant)).toBe(true);
    expect(
      hasSessionIdentityChanged(base, createMockSession({ sessionKind: "PASSWORD", tenant: null })),
    ).toBe(true);

    // User boundary change (e.g. counter staff switch in another tab)
    const otherUser = createMockSession({
      sessionKind: "PASSWORD",
      user: { ...base.user, id: "user-2", email: "cashier@duwun-star.local" },
    });
    expect(hasSessionIdentityChanged(base, otherUser)).toBe(true);

    // Actor type boundary change
    const platformActor = createMockSession({
      sessionKind: "PASSWORD",
      actorType: "PLATFORM",
      tenant: null,
    });
    expect(hasSessionIdentityChanged(base, platformActor)).toBe(true);

    // Session kind boundary change (PASSWORD <-> POS_PIN)
    const posPinSession = createMockSession({ sessionKind: "POS_PIN" });
    expect(hasSessionIdentityChanged(base, posPinSession)).toBe(true);
    expect(hasSessionIdentityChanged(posPinSession, base)).toBe(true);
  });

  it("validates cross-tab BroadcastChannel auth-sync messages", () => {
    expect(isAuthSyncBroadcastMessage({ type: "LOGOUT" })).toBe(true);
    expect(
      isAuthSyncBroadcastMessage({
        type: "SESSION_ROTATED",
        tenantId: "tenant-live",
        userId: "user-1",
        sessionKind: "PASSWORD",
      }),
    ).toBe(true);
    expect(
      isAuthSyncBroadcastMessage({
        type: "SESSION_ROTATED",
        tenantId: null,
        userId: "user-platform",
        sessionKind: null,
      }),
    ).toBe(true);

    expect(isAuthSyncBroadcastMessage(null)).toBe(false);
    expect(isAuthSyncBroadcastMessage("LOGOUT")).toBe(false);
    expect(isAuthSyncBroadcastMessage({ type: "UNKNOWN" })).toBe(false);
    expect(
      isAuthSyncBroadcastMessage({
        type: "SESSION_ROTATED",
        tenantId: "tenant-live",
        userId: "",
        sessionKind: "PASSWORD",
      }),
    ).toBe(false);
  });

  it("marks, consumes once, and clears session-expired sessionStorage notice", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => {
          store.set(key, val);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });

    expect(consumeSessionExpiredNotice()).toBe(false);
    markSessionExpiredNotice();
    expect(consumeSessionExpiredNotice()).toBe(true);
    // Consumed once — subsequent reads return false
    expect(consumeSessionExpiredNotice()).toBe(false);

    markSessionExpiredNotice();
    clearSessionExpiredNotice();
    expect(consumeSessionExpiredNotice()).toBe(false);
  });
});
