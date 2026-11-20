import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import {
  AccountLockedDomainError,
  ForbiddenDomainError,
} from "../../../common/domain/domain-error.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import {
  generateTotpCode,
  TotpMfaService,
} from "../../../common/infrastructure/security/totp-mfa.service.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { AuthRepositoryPort, StaffUserRecord } from "../domain/auth.repository.js";
import { AuthService, normalizePhone, parseDurationToSeconds } from "./auth.service.js";

function createTestAuthService(overrides: Partial<AuthRepositoryPort>) {
  const passwordHasher = new PasswordHasherService();
  const configService = new ConfigService({
    NODE_ENV: "test",
    JWT_ACCESS_SECRET: "unit-test-jwt-secret-at-least-32-chars!!",
    MFA_ENCRYPTION_KEY: "unit-test-mfa-encryption-key-at-least-32-chars!!",
    JWT_ACCESS_TTL: "15m",
    JWT_REFRESH_TTL: "7d",
  });
  const totpMfa = new TotpMfaService(configService);
  const jwtService = new JwtService({
    secret: "unit-test-jwt-secret-at-least-32-chars!!",
    signOptions: { issuer: "retail-erp-api" },
  });
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const repo = overrides as unknown as AuthRepositoryPort;
  const service = new AuthService(
    repo,
    unitOfWork,
    passwordHasher,
    totpMfa,
    jwtService,
    configService,
    auditLogsFacade,
  );
  return { service, passwordHasher, totpMfa, auditLogsFacade };
}

describe("AuthService", () => {
  it("normalizes phone numbers and duration strings consistently", () => {
    expect(normalizePhone(" 09-250 000 001 ")).toBe("09250000001");
    expect(normalizePhone("+95 (9) 250-000-001")).toBe("+959250000001");
    expect(parseDurationToSeconds("15m", 600)).toBe(900);
    expect(parseDurationToSeconds("7d", 600)).toBe(604_800);
  });

  it("enforces mandatory TOTP MFA on Platform Super-Admin login and logs audit", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("SuperAdmin#2026!");
    const totpSecret = "JBSWY3DPEHPK3PXP";
    const { service, totpMfa } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000001",
        email: "superadmin@retail-erp.local",
        passwordHash,
        fullName: "Platform Super Admin",
        platformRole: "SUPER_ADMIN",
        mfaSecretEnc: null,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        memberships: [],
      } satisfies StaffUserRecord),
    });

    await expect(
      service.staffLogin({
        email: "superadmin@retail-erp.local",
        password: "SuperAdmin#2026!",
        surface: "platform",
      }),
    ).rejects.toMatchObject({ code: "MFA_ENROLLMENT_REQUIRED", statusCode: 403 });

    const mfaSecretEnc = totpMfa.encryptSecret(totpSecret);
    const recordStaffFailedLogin = vi.fn().mockResolvedValue(false);
    const resetStaffFailedLogin = vi.fn().mockResolvedValue(undefined);
    const recordPlatformLoginAudit = vi.fn().mockResolvedValue(undefined);
    const createStaffRefreshToken = vi.fn().mockResolvedValue(undefined);

    const { service: mfaService } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000001",
        email: "superadmin@retail-erp.local",
        passwordHash,
        fullName: "Platform Super Admin",
        platformRole: "SUPER_ADMIN",
        mfaSecretEnc,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        memberships: [],
      } satisfies StaffUserRecord),
      recordStaffFailedLogin,
      resetStaffFailedLogin,
      recordPlatformLoginAudit,
      createStaffRefreshToken,
    });

    await expect(
      mfaService.staffLogin({
        email: "superadmin@retail-erp.local",
        password: "SuperAdmin#2026!",
        surface: "platform",
      }),
    ).rejects.toMatchObject({ code: "MFA_CODE_REQUIRED", statusCode: 401 });

    const liveCode = generateTotpCode(totpSecret);
    const wrongCode = liveCode === "000000" ? "111111" : "000000";

    await expect(
      mfaService.staffLogin({
        email: "superadmin@retail-erp.local",
        password: "SuperAdmin#2026!",
        surface: "platform",
        mfaCode: wrongCode,
      }),
    ).rejects.toMatchObject({ code: "INVALID_MFA_CODE", statusCode: 401 });
    expect(recordStaffFailedLogin).toHaveBeenCalledOnce();

    const session = await mfaService.staffLogin({
      email: "superadmin@retail-erp.local",
      password: "SuperAdmin#2026!",
      surface: "platform",
      mfaCode: liveCode,
    });
    expect(session.audience).toBe("retail-erp:platform");
    expect(session.actorType).toBe("PLATFORM");
    expect(recordPlatformLoginAudit).toHaveBeenCalledOnce();
    expect(createStaffRefreshToken).toHaveBeenCalledOnce();
  });

  it("locks staff user on 5th failed password attempt and emits 423", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const staffUser: StaffUserRecord = {
      id: "01930000-0000-7000-8000-000000000001",
      email: "owner@pilot-electronics.local",
      passwordHash,
      fullName: "Owner",
      platformRole: "NONE",
      mfaSecretEnc: null,
      isActive: true,
      failedLoginAttempts: 4,
      lockedUntil: null,
      memberships: [],
    };

    const recordStaffFailedLogin = vi.fn().mockResolvedValue(true);
    const { service } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue(staffUser),
      recordStaffFailedLogin,
    });

    await expect(
      service.staffLogin({
        email: "owner@pilot-electronics.local",
        password: "WrongPassword!",
        surface: "staff",
      }),
    ).rejects.toBeInstanceOf(AccountLockedDomainError);
    expect(recordStaffFailedLogin).toHaveBeenCalledWith(staffUser.id, 5, 15);
  });

  it("rejects login to a suspended tenant immediately with 403", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const staffUser: StaffUserRecord = {
      id: "01930000-0000-7000-8000-000000000001",
      email: "owner@pilot-electronics.local",
      passwordHash,
      fullName: "Owner",
      platformRole: "NONE",
      mfaSecretEnc: null,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      memberships: [
        {
          membershipId: "01930000-0000-7000-8000-000000000010",
          tenantId: "01930000-0000-7000-8000-000000000020",
          tenantSlug: "pilot-electronics",
          tenantName: "Pilot Electronics",
          tenantStatus: "SUSPENDED",
          defaultCurrency: "MMK",
          currencyScale: 0,
          timezone: "Asia/Yangon",
          isOwner: true,
          status: "ACTIVE",
        },
      ],
    };

    const { service } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue(staffUser),
      resetStaffFailedLogin: vi.fn().mockResolvedValue(undefined),
    });

    await expect(
      service.staffLogin({
        email: "owner@pilot-electronics.local",
        password: "Correct#2026!",
        surface: "staff",
      }),
    ).rejects.toBeInstanceOf(ForbiddenDomainError);
  });

  it("logs in mobile customer portal uniformly without pre-auth tenant enumeration and enforces lockout", async () => {
    const hasher = new PasswordHasherService();
    const passcodeHash = await hasher.hashSecret("246810");
    const tenantId = "01930000-0000-7000-8000-000000000020";

    const completeCustomerPortalLogin = vi.fn().mockResolvedValue(undefined);
    const recordCustomerPortalFailedLogin = vi.fn().mockResolvedValue(true);

    const { service } = createTestAuthService({
      findTenantBySlug: vi.fn().mockResolvedValue({
        id: tenantId,
        slug: "pilot-electronics",
        name: "Pilot Electronics",
        status: "ACTIVE",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
      }),
      findCustomerPortalCandidate: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000031",
        tenantId,
        customerId: "01930000-0000-7000-8000-000000000030",
        phone: "09250000001",
        email: null,
        customerName: "U Kyaw Contractor",
        customerCode: "CUST-0001",
        passcodeHash,
        isUserActive: true,
        isCustomerActive: true,
        isCustomerArchived: false,
        failedLoginAttempts: 4,
        lockedUntil: null,
      }),
      completeCustomerPortalLogin,
      recordCustomerPortalFailedLogin,
    });

    const session = await service.portalLogin({
      tenantSlug: "pilot-electronics",
      phone: "09-250-000-001",
      passcode: "246810",
    });

    expect(session.audience).toBe("retail-erp:portal");
    expect(session.actorType).toBe("CUSTOMER");
    expect(session.refreshToken?.startsWith(`pt_${tenantId}_`)).toBe(true);
    expect(completeCustomerPortalLogin).toHaveBeenCalledOnce();

    await expect(
      service.portalLogin({
        tenantSlug: "pilot-electronics",
        phone: "09250000001",
        passcode: "999999",
      }),
    ).rejects.toBeInstanceOf(AccountLockedDomainError);
    expect(recordCustomerPortalFailedLogin).toHaveBeenCalledOnce();
  });

  it("maps atomic refresh reuse and suspended tenant statuses to 401/403", async () => {
    const tenantId = "01930000-0000-7000-8000-000000000020";
    const consumeAndRotateCustomerRefreshToken = vi.fn().mockResolvedValue({ status: "REUSED" });

    const { service } = createTestAuthService({
      consumeAndRotateCustomerRefreshToken,
    });

    await expect(
      service.refreshSession(`pt_${tenantId}_reusedOpaqueRefreshTokenValue12345`),
    ).rejects.toMatchObject({ code: "REFRESH_TOKEN_REUSED", statusCode: 401 });

    const { service: suspendedService } = createTestAuthService({
      consumeAndRotateStaffRefreshToken: vi.fn().mockResolvedValue({ status: "TENANT_SUSPENDED" }),
    });

    await expect(
      suspendedService.refreshSession("staff-refresh-token-value-at-least-20"),
    ).rejects.toMatchObject({ code: "TENANT_SUSPENDED", statusCode: 403 });
  });
});
