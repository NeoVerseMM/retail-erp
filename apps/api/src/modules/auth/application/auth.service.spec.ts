import { ConfigService } from "@nestjs/config";
import type { ModuleRef } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { describe, expect, it, vi } from "vitest";
import type { AuthSessionVerifierPort } from "../../../common/application/auth-session-verifier.port.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import {
  AccountLockedDomainError,
  ForbiddenDomainError,
  UnauthorizedDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { MetricsRegistryService } from "../../../common/infrastructure/observability/metrics-registry.service.js";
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
  const sessionVerifier: AuthSessionVerifierPort = {
    resolveLivePrincipal: vi.fn(),
    invalidateUser: vi.fn(),
    invalidateTenant: vi.fn(),
    invalidateCustomer: vi.fn(),
  };
  const metricsRegistry = new MetricsRegistryService();
  const moduleRef = {
    get: () => sessionVerifier,
  } as unknown as ModuleRef;

  const repo = overrides as unknown as AuthRepositoryPort;
  const service = new AuthService(
    repo,
    unitOfWork,
    passwordHasher,
    totpMfa,
    jwtService,
    configService,
    auditLogsFacade,
    undefined,
    metricsRegistry,
    moduleRef,
  );
  return { service, passwordHasher, totpMfa, auditLogsFacade, sessionVerifier, metricsRegistry };
}

describe("AuthService", () => {
  it("normalizes phone numbers and duration strings consistently", () => {
    expect(normalizePhone(" 09-250 000 001 ")).toBe("09250000001");
    expect(normalizePhone("+95 (9) 250-000-001")).toBe("+959250000001");
    expect(parseDurationToSeconds("15m", 600)).toBe(900);
    expect(parseDurationToSeconds("7d", 600)).toBe(604_800);
  });

  it("enforces mandatory TOTP MFA on Platform Super-Admin login and prevents TOTP replay", async () => {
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
        tokenVersion: 1,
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
    const claimTotpCounter = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    const { service: mfaService } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000001",
        email: "superadmin@retail-erp.local",
        passwordHash,
        fullName: "Platform Super Admin",
        platformRole: "SUPER_ADMIN",
        mfaSecretEnc,
        tokenVersion: 3,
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
      claimTotpCounter,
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
    const jwtPayload = JSON.parse(
      Buffer.from(session.accessToken.split(".")[1]!, "base64url").toString("utf8"),
    ) as { tv?: number };
    expect(jwtPayload.tv).toBe(3);

    // Replaying the same TOTP code within the same window fails once counter claim returns false
    await expect(
      mfaService.staffLogin({
        email: "superadmin@retail-erp.local",
        password: "SuperAdmin#2026!",
        surface: "platform",
        mfaCode: liveCode,
      }),
    ).rejects.toMatchObject({ code: "INVALID_MFA_CODE", statusCode: 401 });
  });

  it("prevents login enumeration & email-only lockout DoS on unknown tenant, non-member, or non-superadmin", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const lockedUser: StaffUserRecord = {
      id: "01930000-0000-7000-8000-000000000001",
      email: "owner@pilot-electronics.local",
      passwordHash,
      fullName: "Owner",
      platformRole: "NONE",
      mfaSecretEnc: null,
      tokenVersion: 1,
      isActive: true,
      failedLoginAttempts: 5,
      lockedUntil: new Date(Date.now() + 10 * 60_000),
      preference: null,
      memberships: [
        {
          membershipId: "01930000-0000-7000-8000-000000000010",
          tenantId: "01930000-0000-7000-8000-000000000020",
          tenantSlug: "pilot-electronics",
          tenantDomainCode: "PILOT",
          tenantName: "Pilot Electronics",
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
    };
    const recordStaffFailedLogin = vi.fn();
    const { service } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue(lockedUser),
      findTenantByDomainCode: vi.fn().mockResolvedValue(null),
      recordStaffFailedLogin,
    });

    await expect(
      service.staffLogin({
        domainCode: "WRONG_TENANT",
        email: lockedUser.email,
        password: "WrongPassword!",
        surface: "staff",
      }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", statusCode: 401 });

    await expect(
      service.staffLogin({
        email: lockedUser.email,
        password: "Correct#2026!",
        surface: "platform",
      }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", statusCode: 401 });

    expect(recordStaffFailedLogin).not.toHaveBeenCalled();
  });

  it("locks staff user on 5th failed password attempt and emits 423", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const tenantId = "01930000-0000-7000-8000-000000000020";
    const staffUser: StaffUserRecord = {
      id: "01930000-0000-7000-8000-000000000001",
      email: "owner@pilot-electronics.local",
      passwordHash,
      fullName: "Owner",
      platformRole: "NONE",
      mfaSecretEnc: null,
      tokenVersion: 1,
      isActive: true,
      failedLoginAttempts: 4,
      lockedUntil: null,
      preference: null,
      memberships: [
        {
          membershipId: "01930000-0000-7000-8000-000000000010",
          tenantId,
          tenantSlug: "pilot-electronics",
          tenantDomainCode: "PILOT",
          tenantName: "Pilot Electronics",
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
    };

    const recordStaffFailedLogin = vi.fn().mockResolvedValue(true);
    const { service } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue(staffUser),
      findTenantByDomainCode: vi.fn().mockResolvedValue({
        id: tenantId,
        slug: "pilot-electronics",
        domainCode: "PILOT",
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
      recordStaffFailedLogin,
    });

    await expect(
      service.staffLogin({
        domainCode: "PILOT",
        email: "owner@pilot-electronics.local",
        password: "WrongPassword!",
        surface: "staff",
      }),
    ).rejects.toBeInstanceOf(AccountLockedDomainError);
    expect(recordStaffFailedLogin).toHaveBeenCalledWith(staffUser.id, 5, 15);
  });

  it("rejects staff login when domainCode is missing or blank", async () => {
    const findStaffUserByEmail = vi.fn();
    const { service } = createTestAuthService({ findStaffUserByEmail });

    await expect(
      service.staffLogin({
        email: "owner@duwun-star.local",
        password: "Correct#2026!",
        surface: "staff",
      }),
    ).rejects.toThrowError(ValidationDomainError);

    await expect(
      service.staffLogin({
        domainCode: "   ",
        email: "owner@duwun-star.local",
        password: "Correct#2026!",
        surface: "staff",
      }),
    ).rejects.toMatchObject({ code: "DOMAIN_CODE_REQUIRED", statusCode: 422 });
    expect(findStaffUserByEmail).not.toHaveBeenCalled();
  });

  it("rejects login to a suspended tenant immediately with 403", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const tenantId = "01930000-0000-7000-8000-000000000020";
    const staffUser: StaffUserRecord = {
      id: "01930000-0000-7000-8000-000000000001",
      email: "owner@pilot-electronics.local",
      passwordHash,
      fullName: "Owner",
      platformRole: "NONE",
      mfaSecretEnc: null,
      tokenVersion: 1,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      preference: null,
      memberships: [
        {
          membershipId: "01930000-0000-7000-8000-000000000010",
          tenantId,
          tenantSlug: "pilot-electronics",
          tenantDomainCode: "PILOT",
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
      findTenantByDomainCode: vi.fn().mockResolvedValue({
        id: tenantId,
        slug: "pilot-electronics",
        domainCode: "PILOT",
        name: "Pilot Electronics",
        nameSecondary: null,
        status: "SUSPENDED",
        workspaceMode: "LIVE",
        organizationGroupSlug: null,
        isArchivedWorkspace: false,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
      }),
      resetStaffFailedLogin: vi.fn().mockResolvedValue(undefined),
    });

    await expect(
      service.staffLogin({
        domainCode: "PILOT",
        email: "owner@pilot-electronics.local",
        password: "Correct#2026!",
        surface: "staff",
      }),
    ).rejects.toBeInstanceOf(ForbiddenDomainError);
  });

  it("logs in mobile customer portal uniformly using tenantCode and enforces lockout", async () => {
    const hasher = new PasswordHasherService();
    const passcodeHash = await hasher.hashSecret("246810");
    const tenantId = "01930000-0000-7000-8000-000000000020";

    const findTenantByDomainCode = vi.fn().mockResolvedValue({
      id: tenantId,
      slug: "pilot-electronics",
      domainCode: "PILOT",
      name: "Pilot Electronics",
      nameSecondary: null,
      status: "ACTIVE",
      workspaceMode: "LIVE",
      organizationGroupSlug: null,
      isArchivedWorkspace: false,
      defaultCurrency: "MMK",
      currencyScale: 0,
      timezone: "Asia/Yangon",
    });
    const completeCustomerPortalLogin = vi.fn().mockResolvedValue(undefined);
    const recordCustomerPortalFailedLogin = vi.fn().mockResolvedValue(true);
    const ensureCustomerPortalPreferences = vi.fn().mockResolvedValue({
      themeMode: "DARK" as const,
      locale: "MY" as const,
      updatedAt: new Date("2026-11-21T00:00:00.000Z"),
    });

    const { service } = createTestAuthService({
      findTenantByDomainCode,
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
      tenantCode: "pilot",
      phone: "09-250-000-001",
      passcode: "246810",
    });

    expect(findTenantByDomainCode).toHaveBeenCalledWith("PILOT");
    expect(session.audience).toBe("retail-erp:portal");
    expect(session.actorType).toBe("CUSTOMER");
    expect(session.tenant?.domainCode).toBe("PILOT");
    expect(session.refreshToken?.startsWith(`pt_${tenantId}_`)).toBe(true);
    expect(session.portalPreferences).toEqual({
      themeMode: "DARK",
      locale: "MY",
      updatedAt: "2026-11-21T00:00:00.000Z",
    });
    expect(completeCustomerPortalLogin).toHaveBeenCalledOnce();

    await expect(
      service.portalLogin({
        tenantCode: "PILOT",
        phone: "09250000001",
        passcode: "999999",
      }),
    ).rejects.toBeInstanceOf(AccountLockedDomainError);
    expect(recordCustomerPortalFailedLogin).toHaveBeenCalledOnce();
  });

  it("maps atomic refresh reuse, invalidates session cache, increments reuse metric, and maps suspended/archived tenant statuses", async () => {
    const tenantId = "01930000-0000-7000-8000-000000000020";
    const consumeAndRotateCustomerRefreshToken = vi.fn().mockResolvedValue({
      status: "REUSED",
      customerUserId: "cust-user-reused-1",
    });

    const { service, sessionVerifier, metricsRegistry } = createTestAuthService({
      consumeAndRotateCustomerRefreshToken,
    });

    await expect(
      service.refreshSession(`pt_${tenantId}_reusedOpaqueRefreshTokenValue12345`),
    ).rejects.toMatchObject({ code: "REFRESH_TOKEN_REUSED", statusCode: 401 });
    expect(sessionVerifier.invalidateUser).toHaveBeenCalledWith("cust-user-reused-1");
    expect(metricsRegistry.getSnapshot().refreshTokenReuses).toBe(1);

    const {
      service: staffReusedService,
      sessionVerifier: staffSessionVerifier,
      metricsRegistry: staffMetrics,
    } = createTestAuthService({
      consumeAndRotateStaffRefreshToken: vi.fn().mockResolvedValue({
        status: "REUSED",
        userId: "user-reused-99",
      }),
    });

    await expect(
      staffReusedService.refreshSession("staff-refresh-token-value-at-least-20"),
    ).rejects.toMatchObject({ code: "REFRESH_TOKEN_REUSED", statusCode: 401 });
    expect(staffSessionVerifier.invalidateUser).toHaveBeenCalledWith("user-reused-99");
    expect(staffMetrics.getSnapshot().refreshTokenReuses).toBe(1);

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

  it("authenticates strictly by case-insensitive domainCode, scopes memberships, and rejects cross-tenant domainCodes uniformly", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const duwunTenant = {
      id: "01930000-0000-7000-8000-000000000201",
      slug: "duwun-star",
      domainCode: "DUWUNSTAR",
      name: "Duwun Star Electronics",
      nameSecondary: "ဒူဝံကြယ်",
      status: "ACTIVE" as const,
      workspaceMode: "LIVE" as const,
      organizationGroupSlug: "duwun-star",
      isArchivedWorkspace: false,
      defaultCurrency: "MMK",
      currencyScale: 0,
      timezone: "Asia/Yangon",
    };
    const pilotTenant = {
      id: "01930000-0000-7000-8000-000000000202",
      slug: "pilot-electronics",
      domainCode: "PILOT",
      name: "Pilot Electronics",
      nameSecondary: null,
      status: "ACTIVE" as const,
      workspaceMode: "LIVE" as const,
      organizationGroupSlug: "pilot-electronics",
      isArchivedWorkspace: false,
      defaultCurrency: "MMK",
      currencyScale: 0,
      timezone: "Asia/Yangon",
    };
    const userMemberships = [
      {
        membershipId: "01930000-0000-7000-8000-000000000101",
        tenantId: duwunTenant.id,
        tenantSlug: duwunTenant.slug,
        tenantDomainCode: duwunTenant.domainCode,
        tenantName: duwunTenant.name,
        tenantNameSecondary: duwunTenant.nameSecondary,
        tenantStatus: duwunTenant.status,
        workspaceMode: duwunTenant.workspaceMode,
        organizationGroupSlug: duwunTenant.organizationGroupSlug,
        isArchivedWorkspace: false,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        isOwner: true,
        status: "ACTIVE" as const,
      },
      {
        membershipId: "01930000-0000-7000-8000-000000000102",
        tenantId: pilotTenant.id,
        tenantSlug: pilotTenant.slug,
        tenantDomainCode: pilotTenant.domainCode,
        tenantName: pilotTenant.name,
        tenantNameSecondary: null,
        tenantStatus: pilotTenant.status,
        workspaceMode: pilotTenant.workspaceMode,
        organizationGroupSlug: pilotTenant.organizationGroupSlug,
        isArchivedWorkspace: false,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        isOwner: false,
        status: "ACTIVE" as const,
      },
    ];

    const resolveStaffAuthorization = vi.fn().mockResolvedValue({
      permissions: ["reports.read", "settings.write"],
      maxDiscountPercent: "100.00",
    });

    const findTenantByDomainCode = vi.fn(async (code: string) => {
      if (code === "DUWUNSTAR") return duwunTenant;
      if (code === "PILOT") return pilotTenant;
      if (code === "OTHER_SHOP") {
        return {
          ...pilotTenant,
          id: "01930000-0000-7000-8000-000000000299",
          slug: "other-shop",
          domainCode: "OTHER_SHOP",
        };
      }
      return null;
    });

    const { service } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000001",
        email: "owner@duwun-star.local",
        passwordHash,
        fullName: "U Aung Owner",
        platformRole: "NONE",
        mfaSecretEnc: null,
        tokenVersion: 1,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        preference: {
          navigationLayout: "TOP_MENU",
          themeMode: "DARK",
          locale: "MY",
          tableDensity: "COMPACT",
          sidebarCollapsed: true,
          updatedAt: new Date("2026-11-21T01:00:00.000Z"),
        },
        memberships: userMemberships,
      } satisfies StaffUserRecord),
      findTenantByDomainCode,
      resetStaffFailedLogin: vi.fn().mockResolvedValue(undefined),
      resolveStaffAuthorization,
      createStaffRefreshToken: vi.fn().mockResolvedValue(undefined),
    });

    const session = await service.staffLogin({
      domainCode: " duwunstar ",
      email: "owner@duwun-star.local",
      password: "Correct#2026!",
      surface: "staff",
    });

    expect(findTenantByDomainCode).toHaveBeenCalledWith("DUWUNSTAR");
    expect(session.actorType).toBe("STAFF");
    expect(session.tenant?.domainCode).toBe("DUWUNSTAR");
    expect(session.tenant?.slug).toBe("duwun-star");
    expect(session.memberships).toHaveLength(1);
    expect(session.memberships[0]?.tenantDomainCode).toBe("DUWUNSTAR");
    expect(session.preferences?.locale).toBe("MY");

    await expect(
      service.staffLogin({
        domainCode: "OTHER_SHOP",
        email: "owner@duwun-star.local",
        password: "Correct#2026!",
        surface: "staff",
      }),
    ).rejects.toThrowError(UnauthorizedDomainError);

    await expect(
      service.staffLogin({
        domainCode: "UNKNOWN_CODE",
        email: "owner@duwun-star.local",
        password: "Correct#2026!",
        surface: "staff",
      }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", statusCode: 401 });
  });

  it("excludes and rejects archived workspaces in memberships, staffLogin, and portalLogin", async () => {
    const hasher = new PasswordHasherService();
    const passwordHash = await hasher.hashSecret("Correct#2026!");
    const passcodeHash = await hasher.hashSecret("246810");
    const archivedMembership = {
      membershipId: "01930000-0000-7000-8000-000000000101",
      tenantId: "01930000-0000-7000-8000-000000000201",
      tenantSlug: "duwun-star-demo-ret-00000001",
      tenantDomainCode: "DUWUN_ARCHIVED",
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

    const userRecord: StaffUserRecord = {
      id: "01930000-0000-7000-8000-000000000001",
      email: "owner@duwun-star.local",
      passwordHash,
      fullName: "U Aung Owner",
      platformRole: "NONE",
      mfaSecretEnc: null,
      tokenVersion: 1,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      preference: null,
      memberships: [archivedMembership],
    };

    const { service } = createTestAuthService({
      findStaffUserByEmail: vi.fn().mockResolvedValue(userRecord),
      findStaffUserById: vi.fn().mockResolvedValue(userRecord),
      resetStaffFailedLogin: vi.fn().mockResolvedValue(undefined),
      findTenantByDomainCode: vi.fn().mockResolvedValue({
        id: archivedMembership.tenantId,
        slug: archivedMembership.tenantSlug,
        domainCode: archivedMembership.tenantDomainCode,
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
      service.staffLogin({
        domainCode: archivedMembership.tenantDomainCode,
        email: "owner@duwun-star.local",
        password: "Correct#2026!",
        surface: "staff",
      }),
    ).rejects.toMatchObject({ code: "TENANT_ARCHIVED", statusCode: 403 });
    await expect(
      service.portalLogin({
        tenantCode: archivedMembership.tenantDomainCode,
        phone: "09250000001",
        passcode: "246810",
      }),
    ).rejects.toMatchObject({ code: "TENANT_ARCHIVED", statusCode: 403 });
  });
});
