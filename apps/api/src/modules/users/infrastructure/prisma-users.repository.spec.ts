import { describe, expect, it, vi } from "vitest";
import type { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { PrismaUsersRepository } from "./prisma-users.repository.js";

describe("PrismaUsersRepository security & platform audit persistence", () => {
  it("resets failedLoginAttempts/lockedUntil and records non-secret PLATFORM_AUDIT_LOG on password change", async () => {
    const userUpdate = vi.fn().mockResolvedValue({});
    const findFirstRefresh = vi.fn().mockResolvedValue({ tokenFamilyId: "family-current" });
    const revokeRefresh = vi.fn().mockResolvedValue({ count: 3 });
    const platformAuditCreate = vi.fn().mockResolvedValue({});

    const fakeTx = {
      user: { update: userUpdate },
      authRefreshToken: {
        findFirst: findFirstRefresh,
        updateMany: revokeRefresh,
      },
      platformAuditLog: { create: platformAuditCreate },
    };

    const unitOfWork = {
      runInPlatformTransaction: async <T>(work: () => Promise<T>) => work(),
      getActivePlatformTransaction: () => fakeTx,
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaUsersRepository(unitOfWork);
    const count = await repo.updatePasswordAndRevokeOtherSessions({
      userId: "01930000-0000-7000-8000-000000000099",
      newPasswordHash: "$argon2id$hash",
      currentRefreshTokenHash: "sha256-cookie-hash",
      actorType: "PLATFORM",
      targetTenantId: null,
      requestId: "req-platform-pwd-1",
    });

    expect(count).toBe(3);
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "01930000-0000-7000-8000-000000000099" },
      data: {
        passwordHash: "$argon2id$hash",
        tokenVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    expect(revokeRefresh).toHaveBeenCalledWith({
      where: {
        userId: "01930000-0000-7000-8000-000000000099",
        revokedAt: null,
        tokenFamilyId: { not: "family-current" },
      },
      data: { revokedAt: expect.any(Date) },
    });
    expect(platformAuditCreate).toHaveBeenCalledWith({
      data: {
        id: expect.any(String),
        actorUserId: "01930000-0000-7000-8000-000000000099",
        targetTenantId: null,
        action: "USER_PASSWORD_CHANGED",
        metadata: {
          actorType: "PLATFORM",
          revokedOtherSessionsCount: 3,
        },
        requestId: "req-platform-pwd-1",
      },
    });
  });

  it("writes USER_PROFILE_UPDATED to platform_audit_logs for PLATFORM actors", async () => {
    const previous = {
      id: "01930000-0000-7000-8000-000000000088",
      email: "staff@duwun-star.local",
      fullName: "Old Name",
      phone: null,
      platformRole: "SUPER_ADMIN" as const,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const current = { ...previous, fullName: "New Name", phone: "09250001000" };
    const platformAuditCreate = vi.fn().mockResolvedValue({});

    const fakeTx = {
      user: {
        findUnique: vi.fn().mockResolvedValue(previous),
        update: vi.fn().mockResolvedValue(current),
      },
      platformAuditLog: { create: platformAuditCreate },
    };

    const unitOfWork = {
      runInPlatformTransaction: async <T>(work: () => Promise<T>) => work(),
      getActivePlatformTransaction: () => fakeTx,
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaUsersRepository(unitOfWork);
    await repo.updateUserProfile(
      previous.id,
      { fullName: "New Name", phone: "09250001000" },
      {
        actorType: "PLATFORM",
        targetTenantId: null,
        requestId: "req-platform-profile-1",
      },
    );

    expect(platformAuditCreate).toHaveBeenCalledWith({
      data: {
        id: expect.any(String),
        actorUserId: previous.id,
        targetTenantId: null,
        action: "USER_PROFILE_UPDATED",
        metadata: {
          actorType: "PLATFORM",
          changedFields: ["fullName", "phone"],
        },
        requestId: "req-platform-profile-1",
      },
    });
  });

  it("normalizes legacy TILES navigationLayout rows to DRAWER on preference read and update", async () => {
    const now = new Date("2026-11-29T15:00:00.000Z");
    const upsert = vi.fn().mockResolvedValue({
      userId: "01930000-0000-7000-8000-000000000077",
      navigationLayout: "TILES" as const,
      themeMode: "DARK" as const,
      locale: "MY" as const,
      tableDensity: "COMPACT" as const,
      sidebarCollapsed: false,
      updatedAt: now,
    });

    const fakeTx = {
      userPreference: { upsert },
    };

    const unitOfWork = {
      runInPlatformTransaction: async <T>(work: () => Promise<T>) => work(),
      getActivePlatformTransaction: () => fakeTx,
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaUsersRepository(unitOfWork);
    const readPrefs = await repo.getOrCreateUserPreferences("01930000-0000-7000-8000-000000000077");
    const updatedPrefs = await repo.updateUserPreferences("01930000-0000-7000-8000-000000000077", {
      themeMode: "DARK",
    });

    expect(readPrefs.navigationLayout).toBe("DRAWER");
    expect(updatedPrefs.navigationLayout).toBe("DRAWER");
  });

  it("compensates platform membership and refresh token revocation when Business DB role assignment write fails in updateMember", async () => {
    const membershipFindUnique = vi.fn().mockResolvedValue({
      isOwner: false,
      status: "ACTIVE" as const,
    });
    const membershipUpdate = vi.fn().mockResolvedValue({
      id: "mem-1",
      tenantId: "tenant-1",
      userId: "user-1",
      isOwner: true,
      status: "SUSPENDED",
      createdAt: new Date("2026-11-29T15:00:00.000Z"),
      user: {
        email: "staff@duwun-star.local",
        fullName: "Staff Member",
        phone: null,
        isActive: true,
      },
    });
    const refreshUpdateMany = vi.fn().mockResolvedValue({ count: 2 });

    const fakePlatformTx = {
      tenantMembership: {
        findUnique: membershipFindUnique,
        update: membershipUpdate,
      },
      authRefreshToken: {
        updateMany: refreshUpdateMany,
      },
    };

    const fakeBusinessTx = {
      membershipRoleAssignment: {
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        createMany: vi.fn().mockRejectedValue(new Error("Business DB FK violation")),
      },
    };

    const unitOfWork = {
      runInPlatformTransaction: async <T>(work: () => Promise<T>) => work(),
      getActivePlatformTransaction: () => fakePlatformTx,
      getActiveTransaction: () => fakeBusinessTx,
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaUsersRepository(unitOfWork);

    await expect(
      repo.updateMember("tenant-1", "mem-1", "user-1", {
        isOwner: true,
        status: "SUSPENDED",
        roleAssignments: [{ roleId: "role-1", branchId: null }],
      }),
    ).rejects.toThrow("Business DB FK violation");

    // 1st call: forward mutation; 2nd call: compensating rollback to { isOwner: false, status: "ACTIVE" }
    expect(membershipUpdate).toHaveBeenCalledTimes(2);
    expect(membershipUpdate).toHaveBeenNthCalledWith(2, {
      where: { tenantId_id: { tenantId: "tenant-1", id: "mem-1" } },
      data: {
        isOwner: false,
        status: "ACTIVE",
      },
    });
    // 1st call: stamped revokedAt; 2nd call: restored revokedAt: null for that exact timestamp
    expect(refreshUpdateMany).toHaveBeenCalledTimes(2);
    expect(refreshUpdateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: { revokedAt: null },
      }),
    );
  });
});
