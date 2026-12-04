import { describe, expect, it, vi } from "vitest";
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
});
