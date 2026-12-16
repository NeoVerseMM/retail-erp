import { describe, expect, it, vi } from "vitest";
import { computePasscodeFingerprint } from "../../../common/application/auth-session-verifier.port.js";
import type { AuthRepositoryPort, StaffUserRecord } from "../domain/auth.repository.js";
import { AuthSessionVerifierAdapter } from "./auth-session-verifier.adapter.js";

function makeStaffUser(overrides: Partial<StaffUserRecord> = {}): StaffUserRecord {
  return {
    id: "user-1",
    email: "owner@duwun-star.local",
    passwordHash: "hash",
    fullName: "Owner",
    platformRole: "NONE",
    mfaSecretEnc: null,
    tokenVersion: 2,
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    preference: null,
    memberships: [
      {
        membershipId: "mem-1",
        tenantId: "tenant-1",
        tenantSlug: "duwun-star",
        tenantDomainCode: "DUWUNSTAR",
        tenantName: "Duwun Star",
        tenantNameSecondary: null,
        tenantStatus: "ACTIVE",
        workspaceMode: "LIVE",
        organizationGroupSlug: null,
        isArchivedWorkspace: false,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        isOwner: true,
        status: "ACTIVE",
      },
    ],
    ...overrides,
  };
}

describe("AuthSessionVerifierAdapter", () => {
  it("rejects access tokens with stale tokenVersion immediately", async () => {
    const repo = {
      findStaffUserById: vi.fn().mockResolvedValue(makeStaffUser({ tokenVersion: 3 })),
      resolveStaffAuthorization: vi.fn(),
    } as unknown as AuthRepositoryPort;

    const adapter = new AuthSessionVerifierAdapter(repo);

    await expect(
      adapter.resolveLivePrincipal(
        {
          sub: "user-1",
          aud: "retail-erp:staff",
          actorType: "STAFF",
          tenantId: "tenant-1",
          membershipId: "mem-1",
          tv: 2,
          jti: "jti-1",
        },
        "req-1",
      ),
    ).rejects.toMatchObject({ code: "SESSION_REVOKED", statusCode: 401 });
  });

  it("caches verified principals for 15s and clears immediately on invalidateUser / invalidateTenant", async () => {
    const findStaffUserById = vi.fn().mockResolvedValue(makeStaffUser({ tokenVersion: 2 }));
    const resolveStaffAuthorization = vi.fn().mockResolvedValue({
      permissions: ["branches.read"],
      maxDiscountPercent: "10.00",
      isOwnerRole: false,
    });
    const repo = {
      findStaffUserById,
      resolveStaffAuthorization,
    } as unknown as AuthRepositoryPort;

    const adapter = new AuthSessionVerifierAdapter(repo);
    const claims = {
      sub: "user-1",
      aud: "retail-erp:staff" as const,
      actorType: "STAFF" as const,
      tenantId: "tenant-1",
      membershipId: "mem-1",
      tv: 2,
      jti: "jti-1",
    };

    const p1 = await adapter.resolveLivePrincipal(claims, "req-1");
    const p2 = await adapter.resolveLivePrincipal(claims, "req-2");
    expect(p1.requestId).toBe("req-1");
    expect(p2.requestId).toBe("req-2");
    expect(findStaffUserById).toHaveBeenCalledTimes(1);

    adapter.invalidateUser("user-1");
    await adapter.resolveLivePrincipal(claims, "req-3");
    expect(findStaffUserById).toHaveBeenCalledTimes(2);

    adapter.invalidateTenant("tenant-1");
    await adapter.resolveLivePrincipal(claims, "req-4");
    expect(findStaffUserById).toHaveBeenCalledTimes(3);
  });

  it("resolves allowedBranchIds as [] (never undefined) for non-owner with 0 role assignments", async () => {
    const nonOwnerUser = makeStaffUser({
      memberships: [
        {
          ...makeStaffUser().memberships[0]!,
          isOwner: false,
        },
      ],
    });
    const repo = {
      findStaffUserById: vi.fn().mockResolvedValue(nonOwnerUser),
      resolveStaffAuthorization: vi.fn().mockResolvedValue({
        permissions: [],
        tenantWidePermissions: [],
        branchPermissions: {},
        hasTenantWideAssignment: false,
        allowedBranchIds: [],
        maxDiscountPercent: "0.00",
        isOwnerRole: false,
      }),
    } as unknown as AuthRepositoryPort;

    const adapter = new AuthSessionVerifierAdapter(repo);
    const principal = await adapter.resolveLivePrincipal(
      {
        sub: "user-1",
        aud: "retail-erp:staff",
        actorType: "STAFF",
        tenantId: "tenant-1",
        membershipId: "mem-1",
        tv: 2,
        jti: "jti-zero",
      },
      "req-zero",
    );

    expect(principal.actorType).toBe("STAFF");
    if (principal.actorType === "STAFF") {
      expect(principal.isOwner).toBe(false);
      expect(principal.allowedBranchIds).toEqual([]);
      expect(principal.tenantWidePermissions).toEqual([]);
      expect(principal.branchPermissions).toEqual({});
    }
  });

  it("clamps POS_PIN sessions strictly to permissions valid on terminal.branchId intersected with POS_PIN_ALLOWED_PERMISSION_SET", async () => {
    const multiRoleUser = makeStaffUser({
      memberships: [
        {
          ...makeStaffUser().memberships[0]!,
          isOwner: false,
        },
      ],
    });
    const repo = {
      findStaffUserById: vi.fn().mockResolvedValue(multiRoleUser),
      resolveStaffAuthorization: vi.fn().mockResolvedValue({
        // Manager@BranchA has expenses.write, payments.write, purchases.approve;
        // SalesStaff@BranchB only has sales.create & inventory.read;
        // TenantWide has products.read.
        permissions: [
          "expenses.write",
          "inventory.read",
          "payments.write",
          "products.read",
          "purchases.approve",
          "sales.create",
        ],
        tenantWidePermissions: ["products.read"],
        branchPermissions: {
          "branch-a": ["expenses.write", "payments.write", "purchases.approve", "sales.create"],
          "branch-b": ["inventory.read", "sales.create"],
        },
        hasTenantWideAssignment: true,
        allowedBranchIds: undefined,
        maxDiscountPercent: "25.00",
        isOwnerRole: false,
      }),
    } as unknown as AuthRepositoryPort;

    const posAccessFacade = {
      findActiveTerminalForSession: vi.fn().mockResolvedValue({
        id: "term-b",
        branchId: "branch-b",
        cashDrawerId: "drawer-b",
      }),
      assertActiveCredentialForSession: vi.fn().mockResolvedValue(undefined),
    };

    const adapter = new AuthSessionVerifierAdapter(repo, posAccessFacade as never);
    const principal = await adapter.resolveLivePrincipal(
      {
        sub: "user-1",
        aud: "retail-erp:staff",
        actorType: "STAFF",
        tenantId: "tenant-1",
        membershipId: "mem-1",
        sessionKind: "POS_PIN",
        terminalId: "term-b",
        tv: 2,
        jti: "jti-pin",
      },
      "req-pin",
    );

    expect(principal.actorType).toBe("STAFF");
    if (principal.actorType === "STAFF") {
      expect(principal.isOwner).toBe(false);
      expect(principal.allowedBranchIds).toEqual(["branch-b"]);
      expect(principal.tenantWidePermissions).toEqual([]);
      expect(principal.permissions).toEqual(["inventory.read", "products.read", "sales.create"]);
      expect(principal.permissions).not.toContain("expenses.write");
      expect(principal.permissions).not.toContain("payments.write");
      expect(principal.branchPermissions).toEqual({
        "branch-b": ["inventory.read", "products.read", "sales.create"],
      });
    }
  });

  it("caches CUSTOMER principals for 15s, invalidates on invalidateCustomer, and rejects stale ph passcode fingerprint", async () => {
    const passcodeHashV1 = "$argon2id$v=19$m=19456,t=2,p=1$hashv1";
    const passcodeHashV2 = "$argon2id$v=19$m=19456,t=2,p=1$hashv2";

    const findTenantById = vi.fn().mockResolvedValue({
      id: "tenant-1",
      status: "ACTIVE",
      isArchivedWorkspace: false,
    });
    const findCustomerPortalIdentityById = vi.fn().mockResolvedValue({
      id: "cust-user-1",
      tenantId: "tenant-1",
      customerId: "cust-1",
      phone: "09250000001",
      passcodeHash: passcodeHashV1,
      isUserActive: true,
      isCustomerActive: true,
      isCustomerArchived: false,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });

    const repo = {
      findTenantById,
      findCustomerPortalIdentityById,
    } as unknown as AuthRepositoryPort;

    const adapter = new AuthSessionVerifierAdapter(repo);
    const claims = {
      sub: "cust-user-1",
      aud: "retail-erp:portal" as const,
      actorType: "CUSTOMER" as const,
      tenantId: "tenant-1",
      customerId: "cust-1",
      ph: computePasscodeFingerprint(passcodeHashV1),
      jti: "jti-cust-1",
    };

    const c1 = await adapter.resolveLivePrincipal(claims, "req-c1");
    const c2 = await adapter.resolveLivePrincipal(claims, "req-c2");
    expect(c1.actorType).toBe("CUSTOMER");
    expect(c1.requestId).toBe("req-c1");
    expect(c2.requestId).toBe("req-c2");
    expect(findTenantById).toHaveBeenCalledTimes(1);
    expect(findCustomerPortalIdentityById).toHaveBeenCalledTimes(1);

    // Passcode rotated on server + cache invalidated -> immediate 401 SESSION_REVOKED
    findCustomerPortalIdentityById.mockResolvedValue({
      id: "cust-user-1",
      tenantId: "tenant-1",
      customerId: "cust-1",
      phone: "09250000001",
      passcodeHash: passcodeHashV2,
      isUserActive: true,
      isCustomerActive: true,
      isCustomerArchived: false,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    adapter.invalidateCustomer("tenant-1", "cust-1");

    await expect(adapter.resolveLivePrincipal(claims, "req-c3")).rejects.toMatchObject({
      code: "SESSION_REVOKED",
      statusCode: 401,
    });
  });

  it("rejects suspended/non-ACTIVE tenant databaseStatus immediately and propagates revocation across instances via Redis epoch (Phase 3.4 SEC-3.4-H01)", async () => {
    const sharedRedisMap = new Map<string, string>();
    const mockRedis = {
      isConfigured: () => true,
      get: vi.fn(async (key: string) => sharedRedisMap.get(key) ?? null),
      setEx: vi.fn(async (key: string, _ttl: number, value: string) => {
        sharedRedisMap.set(key, value);
        return true;
      }),
    };

    let currentDbStatus: "ACTIVE" | "SUSPENDED" = "ACTIVE";
    const findStaffUserById = vi.fn(async () =>
      makeStaffUser({
        tokenVersion: 2,
        memberships: [
          {
            ...makeStaffUser().memberships[0]!,
            databaseStatus: currentDbStatus,
          },
        ],
      }),
    );
    const resolveStaffAuthorization = vi.fn().mockResolvedValue({
      permissions: ["branches.read"],
      maxDiscountPercent: "10.00",
      isOwnerRole: true,
    });
    const repo = { findStaffUserById, resolveStaffAuthorization } as unknown as AuthRepositoryPort;

    // Two distinct instances simulating two Vercel/API pods sharing Redis
    const pod1 = new AuthSessionVerifierAdapter(repo, undefined, mockRedis as never);
    const pod2 = new AuthSessionVerifierAdapter(repo, undefined, mockRedis as never);

    const claims = {
      sub: "user-1",
      aud: "retail-erp:staff" as const,
      actorType: "STAFF" as const,
      tenantId: "tenant-1",
      membershipId: "mem-1",
      tv: 2,
      jti: "jti-redis-1",
    };

    // Warm pod2 cache while DB is ACTIVE
    const ok = await pod2.resolveLivePrincipal(claims, "req-pod2-1");
    expect(ok.actorType).toBe("STAFF");
    expect(findStaffUserById).toHaveBeenCalledTimes(1);

    // Super-Admin suspends tenant DB on pod1 -> bumps shared Redis epoch
    currentDbStatus = "SUSPENDED";
    pod1.invalidateTenant("tenant-1");

    // pod2 immediately sees bumped Redis epoch, bypasses its warm local 15s cache, and rejects with 403 TENANT_DATABASE_UNAVAILABLE
    await expect(pod2.resolveLivePrincipal(claims, "req-pod2-2")).rejects.toMatchObject({
      code: "TENANT_DATABASE_UNAVAILABLE",
      statusCode: 403,
    });
    expect(findStaffUserById).toHaveBeenCalledTimes(2);
  });
});
