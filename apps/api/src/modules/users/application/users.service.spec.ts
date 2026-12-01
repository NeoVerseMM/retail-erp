import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type {
  PlatformAdminPrincipal,
  StaffTenantContext,
} from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { UsersRepositoryPort } from "../domain/users.repository.js";
import type { InvitationDeliveryPort } from "./invitation-delivery.port.js";
import { UsersService } from "./users.service.js";

function createTestUsersService(repoOverrides: Partial<UsersRepositoryPort>) {
  const tenantTxCalls: Array<{ actorType: string; tenantId: string }> = [];
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      tenantTxCalls.push({ actorType: ctx.actorType, tenantId: ctx.tenantId });
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };
  const invitationDelivery = {
    dispatchStaffInvitation: vi.fn().mockResolvedValue(undefined),
  } as unknown as InvitationDeliveryPort;
  const passwordHasher = new PasswordHasherService();
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const service = new UsersService(
    unitOfWork,
    repoOverrides as UsersRepositoryPort,
    invitationDelivery,
    passwordHasher,
    auditLogsFacade,
  );

  return { service, passwordHasher, auditLogsFacade, tenantTxCalls };
}

const staffPrincipal: StaffTenantContext = {
  actorType: "STAFF",
  audience: "retail-erp:staff",
  actorId: "01930000-0000-7000-8000-000000000001",
  tenantId: "01930000-0000-7000-8000-000000000111",
  membershipId: "01930000-0000-7000-8000-000000000222",
  permissions: [],
  requestId: "req-user-001",
};

const platformPrincipal: PlatformAdminPrincipal = {
  actorType: "PLATFORM",
  audience: "retail-erp:platform",
  actorId: "01930000-0000-7000-8000-000000000099",
  requestId: "req-user-003",
};

describe("UsersService self-profile & password security", () => {
  it("reads profile and updates fullName/phone with tenant audit when STAFF", async () => {
    const previous = {
      id: staffPrincipal.actorId,
      email: "owner@duwun-star.local",
      fullName: "Original Owner",
      phone: "09111222333",
      platformRole: "NONE" as const,
      isActive: true,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    };
    const current = {
      ...previous,
      fullName: "U Aung Kyaw",
      phone: null,
      updatedAt: new Date("2026-11-22T00:00:00.000Z"),
    };
    const updateUserProfile = vi.fn().mockResolvedValue({ previous, current });
    const { service, auditLogsFacade, tenantTxCalls } = createTestUsersService({
      findUserProfile: vi.fn().mockResolvedValue(previous),
      updateUserProfile,
    });

    await expect(service.getMyProfile(staffPrincipal.actorId)).resolves.toEqual(previous);

    const updated = await service.updateMyProfile(staffPrincipal, {
      fullName: "  U Aung Kyaw  ",
      phone: "   ",
    });

    expect(updateUserProfile).toHaveBeenCalledWith(
      staffPrincipal.actorId,
      {
        fullName: "U Aung Kyaw",
        phone: null,
      },
      {
        actorType: "STAFF",
        targetTenantId: staffPrincipal.tenantId,
        requestId: staffPrincipal.requestId,
      },
    );
    expect(tenantTxCalls).toEqual([{ actorType: "STAFF", tenantId: staffPrincipal.tenantId }]);
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: staffPrincipal.tenantId,
        actorId: staffPrincipal.actorId,
        action: "USER_PROFILE_UPDATED",
        entityType: "USER",
        entityId: staffPrincipal.actorId,
      }),
    );
    expect(updated).toEqual(current);
  });

  it("updates profile without tenant audit log for PLATFORM actors", async () => {
    const previous = {
      id: platformPrincipal.actorId,
      email: "admin@retail-erp.local",
      fullName: "Platform Admin",
      phone: null,
      platformRole: "SUPER_ADMIN" as const,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const updateUserProfile = vi.fn().mockResolvedValue({
      previous,
      current: { ...previous, fullName: "Updated Name", phone: "09250009999" },
    });
    const { service, auditLogsFacade, tenantTxCalls } = createTestUsersService({
      updateUserProfile,
    });

    await service.updateMyProfile(platformPrincipal, {
      fullName: "Updated Name",
      phone: "09250009999",
    });

    expect(updateUserProfile).toHaveBeenCalledWith(
      platformPrincipal.actorId,
      { fullName: "Updated Name", phone: "09250009999" },
      {
        actorType: "PLATFORM",
        targetTenantId: null,
        requestId: platformPrincipal.requestId,
      },
    );
    expect(tenantTxCalls).toEqual([]);
    expect(auditLogsFacade.recordInCurrentTx).not.toHaveBeenCalled();
  });

  it("rejects blank fullName on updateMyProfile", async () => {
    const { service } = createTestUsersService({});
    await expect(
      service.updateMyProfile(staffPrincipal, { fullName: "   " }),
    ).rejects.toMatchObject({ code: "FULL_NAME_REQUIRED", statusCode: 422 });
  });

  it("enforces password change rules, hashes new password, preserves current session family, and forwards audit metadata", async () => {
    const hasher = new PasswordHasherService();
    const oldHash = await hasher.hashSecret("OldPassword#2026!");
    const updatePasswordAndRevokeOtherSessions = vi.fn().mockResolvedValue(2);
    const recordFailedPasswordVerification = vi.fn().mockResolvedValue(false);

    const { service, passwordHasher, auditLogsFacade } = createTestUsersService({
      findUserSecurityCredential: vi.fn().mockResolvedValue({
        id: staffPrincipal.actorId,
        passwordHash: oldHash,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      }),
      recordFailedPasswordVerification,
      updatePasswordAndRevokeOtherSessions,
    });

    await expect(
      service.changeMyPassword(staffPrincipal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "OldPassword#2026!",
      }),
    ).rejects.toMatchObject({ code: "PASSWORD_UNCHANGED", statusCode: 400 });

    await expect(
      service.changeMyPassword(staffPrincipal, {
        currentPassword: "WrongPassword#2026!",
        newPassword: "BrandNewPassword#2026!",
      }),
    ).rejects.toMatchObject({ code: "INVALID_CURRENT_PASSWORD", statusCode: 401 });
    expect(recordFailedPasswordVerification).toHaveBeenCalledWith(staffPrincipal.actorId, 5, 15);

    const rawRefreshCookie = "current-refresh-cookie-token-xyz";
    const result = await service.changeMyPassword(staffPrincipal, {
      currentPassword: "OldPassword#2026!",
      newPassword: "BrandNewPassword#2026!",
      currentRefreshToken: rawRefreshCookie,
    });

    expect(result).toEqual({ success: true, revokedOtherSessionsCount: 2 });
    const callArg = updatePasswordAndRevokeOtherSessions.mock.calls[0]?.[0] as {
      userId: string;
      newPasswordHash: string;
      currentRefreshTokenHash?: string;
      actorType?: string;
      targetTenantId?: string | null;
      requestId?: string;
    };
    expect(callArg.userId).toBe(staffPrincipal.actorId);
    expect(callArg.currentRefreshTokenHash).toBe(passwordHasher.sha256Hex(rawRefreshCookie));
    expect(callArg.actorType).toBe("STAFF");
    expect(callArg.targetTenantId).toBe(staffPrincipal.tenantId);
    expect(callArg.requestId).toBe(staffPrincipal.requestId);
    await expect(
      passwordHasher.verifySecret(callArg.newPasswordHash, "BrandNewPassword#2026!"),
    ).resolves.toBe(true);
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "USER_PASSWORD_CHANGED",
        newValues: { revokedOtherSessionsCount: 2 },
      }),
    );
  });

  it("rejects locked accounts before verifying password and triggers 15-minute lockout on 5th failed attempt", async () => {
    const hasher = new PasswordHasherService();
    const oldHash = await hasher.hashSecret("OldPassword#2026!");
    const recordFailedPasswordVerification = vi.fn().mockResolvedValue(true);

    const { service: lockedService } = createTestUsersService({
      findUserSecurityCredential: vi.fn().mockResolvedValue({
        id: staffPrincipal.actorId,
        passwordHash: oldHash,
        isActive: true,
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() + 10 * 60_000),
      }),
      recordFailedPasswordVerification,
    });

    await expect(
      lockedService.changeMyPassword(staffPrincipal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "BrandNewPassword#2026!",
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_LOCKED", statusCode: 423 });
    expect(recordFailedPasswordVerification).not.toHaveBeenCalled();

    const { service: thresholdService } = createTestUsersService({
      findUserSecurityCredential: vi.fn().mockResolvedValue({
        id: platformPrincipal.actorId,
        passwordHash: oldHash,
        isActive: true,
        failedLoginAttempts: 4,
        lockedUntil: null,
      }),
      recordFailedPasswordVerification,
    });

    await expect(
      thresholdService.changeMyPassword(platformPrincipal, {
        currentPassword: "WrongPassword#2026!",
        newPassword: "BrandNewPassword#2026!",
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_LOCKED", statusCode: 423 });
    expect(recordFailedPasswordVerification).toHaveBeenCalledWith(platformPrincipal.actorId, 5, 15);
  });

  it("succeeds once lockout has expired and forwards PLATFORM actor context without tenant audit", async () => {
    const hasher = new PasswordHasherService();
    const oldHash = await hasher.hashSecret("OldPassword#2026!");
    const updatePasswordAndRevokeOtherSessions = vi.fn().mockResolvedValue(1);

    const { service, auditLogsFacade, tenantTxCalls } = createTestUsersService({
      findUserSecurityCredential: vi.fn().mockResolvedValue({
        id: platformPrincipal.actorId,
        passwordHash: oldHash,
        isActive: true,
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() - 60_000),
      }),
      updatePasswordAndRevokeOtherSessions,
    });

    const res = await service.changeMyPassword(platformPrincipal, {
      currentPassword: "OldPassword#2026!",
      newPassword: "BrandNewPassword#2026!",
    });

    expect(res).toEqual({ success: true, revokedOtherSessionsCount: 1 });
    expect(updatePasswordAndRevokeOtherSessions).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: platformPrincipal.actorId,
        actorType: "PLATFORM",
        targetTenantId: null,
        requestId: platformPrincipal.requestId,
      }),
    );
    expect(tenantTxCalls).toEqual([]);
    expect(auditLogsFacade.recordInCurrentTx).not.toHaveBeenCalled();
  });
});

describe("UsersService.updateUser privilege protection", () => {
  function makeMember(overrides: Record<string, unknown> = {}) {
    return {
      membershipId: "01930000-0000-7000-8000-000000000333",
      tenantId: staffPrincipal.tenantId,
      userId: "01930000-0000-7000-8000-000000000444",
      email: "target@duwun-star.local",
      fullName: "Target User",
      phone: null,
      isUserActive: true,
      isOwner: false,
      status: "ACTIVE" as const,
      roleAssignments: [
        { roleId: "role-target", roleName: "Senior Manager", branchId: null, branchCode: null },
      ],
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      ...overrides,
    };
  }

  it("blocks non-owner from suspending or modifying a target holding the built-in Owner role", async () => {
    const updateMember = vi.fn();
    const { service } = createTestUsersService({
      getCallerAuthority: vi.fn().mockResolvedValue({
        isOwner: false,
        permissionCodes: ["users.read", "users.write", "roles.read"],
        maxDiscountPercent: "25.00",
      }),
      findByMembershipId: vi.fn().mockResolvedValue(
        makeMember({
          isOwner: false,
          roleAssignments: [
            { roleId: "role-owner-sys", roleName: "Owner", branchId: null, branchCode: null },
          ],
        }),
      ),
      validateRolesAndBranches: vi.fn().mockResolvedValue({
        validRoles: true,
        validBranches: true,
        roles: [
          {
            id: "role-owner-sys",
            name: "Owner",
            isSystem: true,
            permissionCodes: ["users.read", "users.write"],
            maxDiscountPercent: "20.00",
          },
        ],
      }),
      updateMember,
    });

    await expect(
      service.updateUser(staffPrincipal, "01930000-0000-7000-8000-000000000333", {
        status: "SUSPENDED",
      }),
    ).rejects.toMatchObject({ code: "OWNER_PRIVILEGE_REQUIRED", statusCode: 403 });

    await expect(
      service.updateUser(staffPrincipal, "01930000-0000-7000-8000-000000000333", {
        roleAssignments: [{ roleId: "role-cashier", branchId: null }],
      }),
    ).rejects.toMatchObject({ code: "OWNER_PRIVILEGE_REQUIRED", statusCode: 403 });

    expect(updateMember).not.toHaveBeenCalled();
  });

  it("blocks non-owner from editing status or roles of a staff member with higher permissions or discount cap", async () => {
    const updateMember = vi.fn();
    const validateRolesAndBranches = vi
      .fn()
      .mockResolvedValueOnce({
        validRoles: true,
        validBranches: true,
        roles: [
          {
            id: "role-target",
            name: "Auditor",
            isSystem: false,
            permissionCodes: ["users.read", "settings.write"],
            maxDiscountPercent: "10.00",
          },
        ],
      })
      .mockResolvedValueOnce({
        validRoles: true,
        validBranches: true,
        roles: [
          {
            id: "role-target",
            name: "Senior Manager",
            isSystem: false,
            permissionCodes: ["users.read"],
            maxDiscountPercent: "50.00",
          },
        ],
      });

    const { service } = createTestUsersService({
      getCallerAuthority: vi.fn().mockResolvedValue({
        isOwner: false,
        permissionCodes: ["users.read", "users.write"],
        maxDiscountPercent: "25.00",
      }),
      findByMembershipId: vi.fn().mockResolvedValue(makeMember()),
      validateRolesAndBranches,
      updateMember,
    });

    await expect(
      service.updateUser(staffPrincipal, "01930000-0000-7000-8000-000000000333", {
        status: "SUSPENDED",
      }),
    ).rejects.toMatchObject({ code: "PRIVILEGE_ESCALATION_FORBIDDEN", statusCode: 403 });

    await expect(
      service.updateUser(staffPrincipal, "01930000-0000-7000-8000-000000000333", {
        roleAssignments: [{ roleId: "role-cashier", branchId: null }],
      }),
    ).rejects.toMatchObject({ code: "PRIVILEGE_ESCALATION_FORBIDDEN", statusCode: 403 });

    expect(updateMember).not.toHaveBeenCalled();
  });

  it("allows non-owner to update a lower-or-equal privileged staff member", async () => {
    const existingMember = makeMember({
      roleAssignments: [
        { roleId: "role-cashier", roleName: "Cashier", branchId: null, branchCode: null },
      ],
    });
    const updatedMember = { ...existingMember, status: "SUSPENDED" as const };
    const updateMember = vi.fn().mockResolvedValue(updatedMember);

    const { service } = createTestUsersService({
      getCallerAuthority: vi.fn().mockResolvedValue({
        isOwner: false,
        permissionCodes: ["users.read", "users.write", "sales.create"],
        maxDiscountPercent: "25.00",
      }),
      findByMembershipId: vi.fn().mockResolvedValue(existingMember),
      validateRolesAndBranches: vi.fn().mockResolvedValue({
        validRoles: true,
        validBranches: true,
        roles: [
          {
            id: "role-cashier",
            name: "Cashier",
            isSystem: true,
            permissionCodes: ["sales.create"],
            maxDiscountPercent: "10.00",
          },
        ],
      }),
      updateMember,
    });

    const result = await service.updateUser(
      staffPrincipal,
      "01930000-0000-7000-8000-000000000333",
      { status: "SUSPENDED" },
    );

    expect(result.status).toBe("SUSPENDED");
    expect(updateMember).toHaveBeenCalledTimes(1);
  });
});
