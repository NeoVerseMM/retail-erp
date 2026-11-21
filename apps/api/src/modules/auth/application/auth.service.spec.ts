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
        preference: null,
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
        preference: null,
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
      preference: null,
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
      preference: null,
      memberships: [
        {
          membershipId: "01930000-0000-7000-8000-000000000010",
          tenantId: "01930000-0000-7000-8000-000000000020",
          tenantSlug: "pilot-electronics",
          tenantName: "Pilot Electronics",
          tenantNameSecondary: null,
          tenantStatus: "SUSPENDED",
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
    const ensureCustomerPortalPreferences = vi.fn().mockResolvedValue({
      themeMode: "DARK" as const,
      locale: "MY" as const,
      updatedAt: new Date("2026-11-21T00:00:00.000Z"),
    });

    const { service } = createTestAuthService({
      findTenantBySlug: vi.fn().mockResolvedValue({
        id: tenantId,
        slug: "pilot-electronics",
        name: "Pilot Electronics",
        nameSecondary: null,
        status: "ACTIVE",
        workspaceMode: "LIVE",
        organizationGroupSlug: null,
        isArchivedWorkspace: false,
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
      ensureCustomerPortalPreferences,
    });

    const session = await service.portalLogin({
      tenantSlug: "pilot-electronics",
      phone: "09-250-000-001",
      passcode: "246810",
    });

    expect(session.audience).toBe("retail-erp:portal");
    expect(session.actorType).toBe("CUSTOMER");
    expect(session.refreshToken?.startsWith(`pt_${tenantId}_`)).toBe(true);
    expect(session.portalPreferences).toEqual({
      themeMode: "DARK",
      locale: "MY",
      updatedAt: "2026-11-21T00:00:00.000Z",
    });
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

  it("maps atomic refresh reuse, suspended, and archived tenant statuses to 401/403", async () => {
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

    const { service: archivedService } = createTestAuthService({
      consumeAndRotateStaffRefreshToken: vi.fn().mockResolvedValue({ status: "TENANT_ARCHIVED" }),
    });

    await expect(
      archivedService.refreshSession("staff-refresh-token-value-at-least-20"),
    ).rejects.toMatchObject({ code: "TENANT_ARCHIVED", statusCode: 403 });
  });

  it("auto-selects matching workspaceMode for same-org memberships and falls back to PRE_TENANT_STAFF across distinct orgs", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const sameOrgMemberships = [
      {
        membershipId: "01930000-0000-7000-8000-000000000101",
        tenantId: "01930000-0000-7000-8000-000000000201",
        tenantSlug: "duwun-star-live",
        tenantName: "Duwun Star LIVE",
        tenantNameSecondary: "ဒူဝံကြယ် (Live)",
        tenantStatus: "ACTIVE" as const,
        workspaceMode: "LIVE" as const,
        organizationGroupSlug: "duwun-star",
        isArchivedWorkspace: false,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        isOwner: true,
        status: "ACTIVE" as const,
      },
      {
        membershipId: "01930000-0000-7000-8000-000000000102",
        tenantId: "01930000-0000-7000-8000-000000000202",
        tenantSlug: "duwun-star-demo",
        tenantName: "Duwun Star DEMO",
        tenantNameSecondary: "ဒူဝံကြယ် (Demo)",
        tenantStatus: "ACTIVE" as const,
        workspaceMode: "DEMO" as const,
        organizationGroupSlug: "duwun-star",
        isArchivedWorkspace: false,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        isOwner: true,
        status: "ACTIVE" as const,
      },
    ];

    const resolveStaffAuthorization = vi.fn().mockResolvedValue({
      permissions: ["reports.read", "settings.write"],
      maxDiscountPercent: "100.00",
    });

    const { service: sameOrgService } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000001",
        email: "owner@duwun-star.local",
        passwordHash,
        fullName: "U Aung Owner",
        platformRole: "NONE",
        mfaSecretEnc: null,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        preference: {
          navigationLayout: "TOP_MENU",
          themeMode: "DARK",
          locale: "MY",
          tableDensity: "COMPACT",
          defaultWorkspaceMode: "DEMO",
          sidebarCollapsed: true,
          updatedAt: new Date("2026-11-21T01:00:00.000Z"),
        },
        memberships: sameOrgMemberships,
      } satisfies StaffUserRecord),
      resetStaffFailedLogin: vi.fn().mockResolvedValue(undefined),
      resolveStaffAuthorization,
      createStaffRefreshToken: vi.fn().mockResolvedValue(undefined),
    });

    const demoSession = await sameOrgService.staffLogin({
      email: "owner@duwun-star.local",
      password: "Correct#2026!",
      surface: "staff",
    });

    expect(demoSession.actorType).toBe("STAFF");
    expect(demoSession.requiresTenantSelection).toBe(false);
    expect(demoSession.tenant?.slug).toBe("duwun-star-demo");
    expect(demoSession.tenant?.workspaceMode).toBe("DEMO");
    expect(demoSession.preferences?.locale).toBe("MY");

    const { service: distinctOrgService } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000001",
        email: "multi@retail-erp.local",
        passwordHash,
        fullName: "Multi Tenant Staff",
        platformRole: "NONE",
        mfaSecretEnc: null,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        preference: {
          navigationLayout: "DRAWER",
          themeMode: "LIGHT",
          locale: "EN",
          tableDensity: "COMFORTABLE",
          defaultWorkspaceMode: "DEMO",
          sidebarCollapsed: false,
          updatedAt: new Date("2026-11-21T01:00:00.000Z"),
        },
        memberships: [
          sameOrgMemberships[0]!,
          {
            ...sameOrgMemberships[1]!,
            organizationGroupSlug: "other-org",
          },
        ],
      } satisfies StaffUserRecord),
      resetStaffFailedLogin: vi.fn().mockResolvedValue(undefined),
      createStaffRefreshToken: vi.fn().mockResolvedValue(undefined),
    });

    const preTenantSession = await distinctOrgService.staffLogin({
      email: "multi@retail-erp.local",
      password: "Correct#2026!",
      surface: "staff",
    });

    expect(preTenantSession.actorType).toBe("PRE_TENANT_STAFF");
    expect(preTenantSession.requiresTenantSelection).toBe(true);
    expect(preTenantSession.tenant).toBeNull();
    expect(preTenantSession.preferences?.themeMode).toBe("LIGHT");
  });

  it("excludes and rejects archived workspaces in memberships, switchStaffTenant, and portalLogin", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const passcodeHash = await hasher.hashSecret("246810");
    const archivedMembership = {
      membershipId: "01930000-0000-7000-8000-000000000101",
      tenantId: "01930000-0000-7000-8000-000000000201",
      tenantSlug: "duwun-star-demo-ret-00000001",
      tenantName: "Duwun Star DEMO",
      tenantNameSecondary: null,
      tenantStatus: "SUSPENDED" as const,
      workspaceMode: "DEMO" as const,
      organizationGroupSlug: "duwun-star",
      isArchivedWorkspace: true,
      defaultCurrency: "MMK",
      currencyScale: 0,
      timezone: "Asia/Yangon",
      isOwner: true,
      status: "ACTIVE" as const,
    };

    const { service } = createTestAuthService({
      findStaffUserById: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000001",
        email: "owner@duwun-star.local",
        passwordHash,
        fullName: "U Aung Owner",
        platformRole: "NONE",
        mfaSecretEnc: null,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        preference: null,
        memberships: [archivedMembership],
      }),
      findTenantBySlug: vi.fn().mockResolvedValue({
        id: archivedMembership.tenantId,
        slug: archivedMembership.tenantSlug,
        name: archivedMembership.tenantName,
        nameSecondary: null,
        status: "SUSPENDED",
        workspaceMode: "DEMO",
        organizationGroupSlug: "duwun-star",
        isArchivedWorkspace: true,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
      }),
      findCustomerPortalCandidate: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000031",
        tenantId: archivedMembership.tenantId,
        customerId: "01930000-0000-7000-8000-000000000030",
        phone: "09250000001",
        email: null,
        customerName: "Contractor",
        customerCode: "CUST-0001",
        passcodeHash,
        isUserActive: true,
        isCustomerActive: true,
        isCustomerArchived: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
      }),
    });

    await expect(
      service.listStaffMemberships("01930000-0000-7000-8000-000000000001"),
    ).resolves.toEqual([]);
    await expect(
      service.switchStaffTenant({
        userId: "01930000-0000-7000-8000-000000000001",
        tenantId: archivedMembership.tenantId,
      }),
    ).rejects.toMatchObject({ code: "TENANT_ARCHIVED", statusCode: 403 });
    await expect(
      service.portalLogin({
        tenantSlug: archivedMembership.tenantSlug,
        phone: "09250000001",
        passcode: "246810",
      }),
    ).rejects.toMatchObject({ code: "TENANT_ARCHIVED", statusCode: 403 });
  });
});
