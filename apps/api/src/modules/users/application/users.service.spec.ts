import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type {
  PlatformAdminPrincipal,
  StaffTenantContext,
} from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import {
  generateTotpCode,
  TotpMfaService,
} from "../../../common/infrastructure/security/totp-mfa.service.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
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
  const sessionVerifier = {
    invalidateUser: vi.fn(),
    invalidateTenant: vi.fn(),
    invalidateAll: vi.fn(),
  } as unknown as AuthSessionVerifierAdapter;
  const configService = new ConfigService({
    NODE_ENV: "test",
    JWT_ACCESS_SECRET: "unit-test-jwt-secret-at-least-32-chars!!",
    MFA_ENCRYPTION_KEY: "unit-test-mfa-encryption-key-at-least-32-chars!!",
  });
  const totpMfa = new TotpMfaService(configService);
  const jwtService = new JwtService({
    secret: "unit-test-jwt-secret-at-least-32-chars!!",
    signOptions: { issuer: "retail-erp-api" },
  });

  const service = new UsersService(
    unitOfWork,
    repoOverrides as UsersRepositoryPort,
    invitationDelivery,
    passwordHasher,
    auditLogsFacade,
    sessionVerifier,
    totpMfa,
    jwtService,
    configService,
  );

  return { service, passwordHasher, auditLogsFacade, sessionVerifier, totpMfa, tenantTxCalls };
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

  it("rejects blank fullName on updateMyProfile and blocks POS_PIN sessions on self-account mutations", async () => {
    const { service } = createTestUsersService({});
    await expect(
      service.updateMyProfile(staffPrincipal, { fullName: "   " }),
    ).rejects.toMatchObject({ code: "FULL_NAME_REQUIRED", statusCode: 422 });

    const posPinPrincipal: StaffTenantContext = {
      ...staffPrincipal,
      sessionKind: "POS_PIN",
    };
    await expect(
      service.updateMyProfile(posPinPrincipal, { fullName: "Cashier Override" }),
    ).rejects.toMatchObject({ code: "PASSWORD_SESSION_REQUIRED", statusCode: 403 });
    await expect(
      service.changeMyPassword(posPinPrincipal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
      }),
    ).rejects.toMatchObject({ code: "PASSWORD_SESSION_REQUIRED", statusCode: 403 });
    await expect(service.revokeAllSessions(posPinPrincipal)).rejects.toMatchObject({
      code: "PASSWORD_SESSION_REQUIRED",
      statusCode: 403,
    });
  });

  it("enforces password change rules, hashes new password, preserves current session family, and forwards audit metadata", async () => {
    const hasher = new PasswordHasherService();
    const oldHash = await hasher.hashSecret("OldPassword#2026!");
    const updatePasswordAndRevokeOtherSessions = vi.fn().mockResolvedValue(2);
    const recordFailedPasswordVerification = vi.fn().mockResolvedValue(false);

    const { service, passwordHasher, auditLogsFacade, sessionVerifier } = createTestUsersService({
      findUserSecurityCredential: vi.fn().mockResolvedValue({
        id: staffPrincipal.actorId,
        email: "owner@duwun-star.local",
        passwordHash: oldHash,
        mfaSecretEnc: null,
        platformRole: "NONE",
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
    expect(sessionVerifier.invalidateUser).toHaveBeenCalledWith(staffPrincipal.actorId);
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
        email: "owner@duwun-star.local",
        passwordHash: oldHash,
        mfaSecretEnc: null,
        platformRole: "NONE",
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
        email: "admin@retail-erp.local",
        passwordHash: oldHash,
        mfaSecretEnc: null,
        platformRole: "SUPER_ADMIN",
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
        email: "admin@retail-erp.local",
        passwordHash: oldHash,
        mfaSecretEnc: null,
        platformRole: "SUPER_ADMIN",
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

describe("UsersService revokeAllSessions & optional Staff TOTP MFA", () => {
  it("revokes all sessions and invalidates auth cache", async () => {
    const revokeAllUserSessions = vi.fn().mockResolvedValue(3);
    const { service, sessionVerifier, auditLogsFacade } = createTestUsersService({
      revokeAllUserSessions,
    });

    const result = await service.revokeAllSessions(staffPrincipal);
    expect(result).toEqual({ success: true, revokedSessionsCount: 3 });
    expect(revokeAllUserSessions).toHaveBeenCalledWith({
      userId: staffPrincipal.actorId,
      actorType: "STAFF",
      targetTenantId: staffPrincipal.tenantId,
      requestId: staffPrincipal.requestId,
    });
    expect(sessionVerifier.invalidateUser).toHaveBeenCalledWith(staffPrincipal.actorId);
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: "USER_SESSIONS_REVOKED" }),
    );
  });

  it("enrolls, confirms, and disables Staff TOTP MFA while blocking POS_PIN and SUPER_ADMIN disable", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("StaffPassword#2026!");
    const confirmUserMfaEnrollment = vi.fn().mockResolvedValue(true);
    const disableUserMfa = vi.fn().mockResolvedValue(true);
    const recordFailedPasswordVerification = vi.fn().mockResolvedValue(false);
    const findUserSecurityCredential = vi.fn().mockResolvedValue({
      id: staffPrincipal.actorId,
      email: "cashier@duwun-star.local",
      passwordHash,
      mfaSecretEnc: null,
      platformRole: "NONE",
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });

    const { service, totpMfa, sessionVerifier } = createTestUsersService({
      findUserSecurityCredential,
      confirmUserMfaEnrollment,
      disableUserMfa,
      recordFailedPasswordVerification,
    });

    const statusBefore = await service.getMyMfaStatus(staffPrincipal);
    expect(statusBefore).toEqual({ enabled: false, required: false });

    await expect(
      service.enrollMyMfa({ ...staffPrincipal, sessionKind: "POS_PIN" }, "StaffPassword#2026!"),
    ).rejects.toMatchObject({ code: "PASSWORD_SESSION_REQUIRED", statusCode: 403 });

    const enrolled = await service.enrollMyMfa(staffPrincipal, "StaffPassword#2026!");
    expect(enrolled.secret).toMatch(/^[A-Z2-7]+$/);
    expect(enrolled.otpauthUrl).toContain("otpauth://totp/");

    const code = generateTotpCode(enrolled.secret);
    const wrongCode = code === "000000" ? "111111" : "000000";

    await expect(
      service.confirmMyMfa(staffPrincipal, {
        enrollmentToken: enrolled.enrollmentToken,
        code: wrongCode,
      }),
    ).rejects.toMatchObject({ code: "INVALID_MFA_CODE", statusCode: 401 });
    expect(recordFailedPasswordVerification).toHaveBeenCalledWith(staffPrincipal.actorId, 5, 15);
    await expect(
      service.confirmMyMfa(staffPrincipal, {
        enrollmentToken: enrolled.enrollmentToken,
        code,
      }),
    ).resolves.toEqual({ enabled: true });
    expect(confirmUserMfaEnrollment).toHaveBeenCalledOnce();
    expect(sessionVerifier.invalidateUser).toHaveBeenCalledWith(staffPrincipal.actorId);

    const encrypted = totpMfa.encryptSecret(enrolled.secret);
    findUserSecurityCredential.mockResolvedValueOnce({
      id: staffPrincipal.actorId,
      email: "cashier@duwun-star.local",
      passwordHash,
      mfaSecretEnc: encrypted,
      platformRole: "NONE",
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      service.disableMyMfa(staffPrincipal, {
        currentPassword: "StaffPassword#2026!",
        code,
      }),
    ).resolves.toEqual({ enabled: false });
    expect(disableUserMfa).toHaveBeenCalledOnce();

    findUserSecurityCredential.mockResolvedValueOnce({
      id: platformPrincipal.actorId,
      email: "superadmin@retail-erp.local",
      passwordHash,
      mfaSecretEnc: encrypted,
      platformRole: "SUPER_ADMIN",
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await expect(
      service.disableMyMfa(platformPrincipal, {
        currentPassword: "StaffPassword#2026!",
        code,
      }),
    ).rejects.toMatchObject({ code: "MFA_REQUIRED_FOR_PLATFORM", statusCode: 403 });
  });

  it("succeeds on changeMyPassword and confirmMyMfa while logging CROSS_DB_AUDIT_WRITE_FAILED when secondary Business DB audit write fails", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("CurrentPassword#2026!");
    const findUserSecurityCredential = vi.fn().mockResolvedValue({
      id: staffPrincipal.actorId,
      email: "cashier@duwun-star.local",
      passwordHash,
      mfaSecretEnc: null,
      platformRole: "NONE",
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    const updatePasswordAndRevokeOtherSessions = vi.fn().mockResolvedValue(2);
    const confirmUserMfaEnrollment = vi.fn().mockResolvedValue(true);

    const { service, auditLogsFacade, sessionVerifier } = createTestUsersService({
      findUserSecurityCredential,
      updatePasswordAndRevokeOtherSessions,
      confirmUserMfaEnrollment,
    });

    const loggerErrorSpy = vi
      .spyOn(
        (service as unknown as { logger: { error: (...args: unknown[]) => void } }).logger,
        "error",
      )
      .mockImplementation(() => undefined);

    vi.mocked(auditLogsFacade.recordInCurrentTx).mockRejectedValue(
      new Error("postgresql://retail_erp_app:secret@localhost:5432/duwunstardev timeout"),
    );

    const pwdResult = await service.changeMyPassword(staffPrincipal, {
      currentPassword: "CurrentPassword#2026!",
      newPassword: "UpdatedPassword#2026!",
    });
    expect(pwdResult).toEqual({ success: true, revokedOtherSessionsCount: 2 });
    expect(sessionVerifier.invalidateUser).toHaveBeenCalledWith(staffPrincipal.actorId);

    const enrolled = await service.enrollMyMfa(staffPrincipal, "CurrentPassword#2026!");
    const code = generateTotpCode(enrolled.secret);
    const mfaResult = await service.confirmMyMfa(staffPrincipal, {
      enrollmentToken: enrolled.enrollmentToken,
      code,
    });
    expect(mfaResult).toEqual({ enabled: true });

    expect(loggerErrorSpy).toHaveBeenCalledTimes(2);
    const firstLoggedPayload = String(loggerErrorSpy.mock.calls[0]?.[0] ?? "");
    expect(firstLoggedPayload).toContain("CROSS_DB_AUDIT_WRITE_FAILED");
    expect(firstLoggedPayload).toContain("USER_PASSWORD_CHANGED");
    expect(firstLoggedPayload).not.toContain("secret@");
  });

  it("invokes compensateMemberPlatformUpdate when post-update audit logging fails in updateUser", async () => {
    const existingMember = {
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
        { roleId: "role-cashier", roleName: "Cashier", branchId: null, branchCode: null },
      ],
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    };
    const updatedMember = { ...existingMember, status: "SUSPENDED" as const };
    const updateMember = vi.fn().mockResolvedValue(updatedMember);
    const compensateMemberPlatformUpdate = vi.fn().mockResolvedValue(undefined);

    const { service, auditLogsFacade } = createTestUsersService({
      getCallerAuthority: vi.fn().mockResolvedValue({
        isOwner: true,
        permissionCodes: ["users.read", "users.write"],
        maxDiscountPercent: "100.00",
      }),
      findByMembershipId: vi.fn().mockResolvedValue(existingMember),
      validateRolesAndBranches: vi.fn().mockResolvedValue({
        validRoles: true,
        validBranches: true,
        roles: [],
      }),
      updateMember,
      compensateMemberPlatformUpdate,
    });

    vi.mocked(auditLogsFacade.recordInCurrentTx).mockRejectedValueOnce(
      new Error("Audit table write timeout"),
    );

    await expect(
      service.updateUser(staffPrincipal, existingMember.membershipId, { status: "SUSPENDED" }),
    ).rejects.toThrow("Audit table write timeout");

    expect(compensateMemberPlatformUpdate).toHaveBeenCalledWith({
      tenantId: staffPrincipal.tenantId,
      membershipId: existingMember.membershipId,
      isOwner: false,
      status: "ACTIVE",
    });
  });
});
