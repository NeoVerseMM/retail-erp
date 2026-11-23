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
      getActiveTransaction: () => fakeTx,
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

  it("writes USER_PROFILE_UPDATED to platform_audit_logs for PRE_TENANT_STAFF / PLATFORM actors", async () => {
    const previous = {
      id: "01930000-0000-7000-8000-000000000088",
      email: "staff@duwun-star.local",
      fullName: "Old Name",
      phone: null,
      platformRole: "NONE" as const,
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
      getActiveTransaction: () => fakeTx,
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaUsersRepository(unitOfWork);
    await repo.updateUserProfile(
      previous.id,
      { fullName: "New Name", phone: "09250001000" },
      {
        actorType: "PRE_TENANT_STAFF",
        targetTenantId: null,
        requestId: "req-pretenant-profile-1",
      },
    );

    expect(platformAuditCreate).toHaveBeenCalledWith({
      data: {
        id: expect.any(String),
        actorUserId: previous.id,
        targetTenantId: null,
        action: "USER_PROFILE_UPDATED",
        metadata: {
          actorType: "PRE_TENANT_STAFF",
          changedFields: ["fullName", "phone"],
        },
        requestId: "req-pretenant-profile-1",
      },
    });
  });
});
