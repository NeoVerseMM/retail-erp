import "reflect-metadata";
import { ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it, vi } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { PlatformAdminPrincipal } from "../../../common/domain/tenant-context.js";
import type { PlatformPrismaService } from "../../../common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../../common/infrastructure/database/tenant-connection-manager.service.js";
import type { MetricsRegistryService } from "../../../common/infrastructure/observability/metrics-registry.service.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { REQUIRED_AUDIENCE_KEY } from "../../../common/presentation/decorators/auth.decorators.js";
import type { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
import type {
  AssignSubscriptionInput,
  CreateTenantAtomicInput,
  PlatformRepositoryPort,
  PlatformSubscriptionRecord,
  PlatformTenantDatabaseRecord,
  PlatformTenantRecord,
  ResetTenantOwnerPasswordInput,
  UpdateTenantDatabaseInput,
} from "../domain/platform.repository.js";
import { PlatformController } from "../presentation/platform.controller.js";
import { CreatePlatformTenantDto, UpdateTenantDatabaseDto } from "../presentation/platform.dto.js";
import { PlatformService, resolveDefaultCurrencyScale } from "./platform.service.js";

const TENANT_ID = "01950000-0000-7000-8000-000000000101";
const DB_RECORD_ID = "01950000-0000-7000-8000-000000000202";
const PRINCIPAL: PlatformAdminPrincipal = {
  actorType: "PLATFORM",
  audience: "retail-erp:platform",
  actorId: "01950000-0000-7000-8000-000000000999",
  requestId: "req-platform-db-001",
};

function makeConfig(values: Readonly<Record<string, string | undefined>>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

function makeDbRecord(
  overrides: Partial<PlatformTenantDatabaseRecord> = {},
): PlatformTenantDatabaseRecord {
  return {
    id: DB_RECORD_ID,
    tenantId: TENANT_ID,
    dbKey: "pool_01",
    databaseName: "duwunstar_pool_01",
    status: "ACTIVE",
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-14T10:00:00.000Z"),
    ...overrides,
  };
}

function createHarness(env: Readonly<Record<string, string | undefined>> = {}) {
  const updateTenantDatabase = vi.fn<
    (input: UpdateTenantDatabaseInput) => Promise<PlatformTenantDatabaseRecord>
  >(async (input) =>
    makeDbRecord({
      dbKey: input.dbKey ?? "pool_01",
      databaseName: input.databaseName ?? "duwunstar_pool_01",
      status: input.status ?? "ACTIVE",
    }),
  );

  const createTenantAtomic = vi.fn<
    (input: CreateTenantAtomicInput) => Promise<PlatformTenantRecord>
  >(async (input) => ({
    id: input.tenantId,
    slug: input.slug,
    domainCode: input.domainCode ?? input.slug.toUpperCase(),
    name: input.name,
    status: input.status,
    defaultCurrency: input.defaultCurrency,
    currencyScale: input.currencyScale,
    timezone: input.timezone,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    activeSubscription: null,
  }));

  const assignSubscription = vi.fn<
    (input: AssignSubscriptionInput) => Promise<PlatformSubscriptionRecord>
  >(async (input) => ({
    id: "01950000-0000-7000-8000-000000000303",
    tenantId: input.tenantId,
    planId: "01950000-0000-7000-8000-000000000404",
    planCode: input.planCode,
    planName: "Starter",
    status: input.status,
    billingCycle: input.billingCycle ?? "MONTHLY",
    gracePeriodDays: input.gracePeriodDays ?? 7,
    startsAt: new Date("2026-12-01T00:00:00.000Z"),
    endsAt: input.endsAt ?? null,
    pastDueSince: null,
    suspendedAt: null,
  }));

  const resetTenantOwnerPassword = vi.fn<
    (input: ResetTenantOwnerPasswordInput) => Promise<{
      readonly tenantId: string;
      readonly ownerUserId: string;
      readonly revokedSessionsCount: number;
    }>
  >(async (input) => ({
    tenantId: input.tenantId,
    ownerUserId: input.ownerUserId ?? "01950000-0000-7000-8000-000000000505",
    revokedSessionsCount: 2,
  }));

  const updatePlan = vi.fn(
    async (input: {
      planId: string;
      name?: string;
      monthlyPrice?: string;
      maxBranches?: number;
      maxUsers?: number;
      isActive?: boolean;
    }) => ({
      id: input.planId,
      code: "growth",
      name: input.name ?? "Growth Plan",
      monthlyPrice: input.monthlyPrice ?? "69000.00",
      annualPrice: null,
      maxBranches: input.maxBranches ?? 10,
      maxUsers: input.maxUsers ?? 50,
      isActive: input.isActive ?? true,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
    }),
  );

  const getOverview = vi.fn(
    async (configuredDbKeys: readonly { dbKey: string; isDefault: boolean }[]) => ({
      generatedAt: new Date("2026-12-17T00:00:00.000Z"),
      currency: "MMK",
      estimatedMrr: "98000.00",
      collectedRevenueLast30Days: "0.00",
      totals: {
        totalTenants: 2,
        activeTenants: 2,
        trialTenants: 0,
        pastDueTenants: 0,
        suspendedTenants: 0,
        archivedTenants: 0,
        totalActiveStaffUsers: 6,
        totalSubscriptionsActive: 2,
        pendingPaymentVerificationsCount: 0,
        openInvoicesCount: 0,
        overdueInvoicesCount: 0,
      },
      configuredDbKeys,
      shards: [],
      planBreakdown: [],
      recentAuditLogs: [],
    }),
  );

  const getTenantUsage = vi.fn(async (tenantId: string) => ({
    tenantId,
    generatedAt: new Date("2026-12-17T00:00:00.000Z"),
    currency: "MMK",
    currencyScale: 0,
    activeUsersCount: 3,
    invitedUsersCount: 0,
    suspendedUsersCount: 0,
    planMaxUsers: 15,
    planMaxBranches: 3,
    database: { dbKey: "pool_01", databaseName: "duwunstar_pool_01", status: "ACTIVE" as const },
    businessDbReachable: true,
    activeBranchesCount: 1,
    totalBranchesCount: 1,
    activeProductsCount: 42,
    activeCustomersCount: 12,
    totalInvoicesCount: 25,
    finalizedInvoicesLast30DaysCount: 18,
    grossSalesLast30Days: "1450000.00",
    openCashierSessionsCount: 1,
    lastActivityAt: new Date("2026-12-17T08:00:00.000Z"),
  }));

  const findTenantById = vi.fn(async (tenantId: string) => ({
    id: tenantId,
    activeSubscription: {
      id: "01950000-0000-7000-8000-000000000303",
      tenantId,
      planId: "01950000-0000-7000-8000-000000000404",
      planCode: "growth",
      planName: "Growth",
      maxBranches: 10,
      maxUsers: 50,
      status: "ACTIVE" as const,
    },
  }));

  const listPlans = vi.fn(async () => [
    { code: "starter", maxBranches: 3, maxUsers: 15 },
    { code: "growth", maxBranches: 10, maxUsers: 50 },
    { code: "enterprise", maxBranches: 50, maxUsers: 500 },
  ]);

  const platformRepo = {
    createTenantAtomic,
    assignSubscription,
    resetTenantOwnerPassword,
    updateTenantDatabase,
    updatePlan,
    getOverview,
    getTenantUsage,
    findTenantById,
    listPlans,
  } as unknown as PlatformRepositoryPort;

  const passwordHasher = new PasswordHasherService();
  const sessionVerifier = {
    invalidateTenant: vi.fn(),
    invalidateUser: vi.fn(),
    invalidateAll: vi.fn(),
  } as unknown as AuthSessionVerifierAdapter;
  const tenantConnectionManager = new TenantConnectionManager(
    {} as PlatformPrismaService,
    makeConfig(env),
  );
  const invalidateTenantSpy = vi.spyOn(tenantConnectionManager, "invalidateTenant");
  const resolveUrlSpy = vi.spyOn(tenantConnectionManager, "resolveBusinessDbUrl");

  const service = new PlatformService(
    platformRepo,
    passwordHasher,
    tenantConnectionManager,
    sessionVerifier,
  );

  return {
    service,
    platformRepo,
    createTenantAtomic,
    assignSubscription,
    resetTenantOwnerPassword,
    updateTenantDatabase,
    updatePlan,
    getOverview,
    getTenantUsage,
    findTenantById,
    listPlans,
    passwordHasher,
    sessionVerifier,
    tenantConnectionManager,
    invalidateTenantSpy,
    resolveUrlSpy,
  };
}

describe("PlatformService.updateTenantDatabase", () => {
  it("switches dbKey, databaseName, and status after verifying env URL and invalidates tenant route cache", async () => {
    const { service, updateTenantDatabase, resolveUrlSpy, invalidateTenantSpy } = createHarness({
      BUSINESS_DB_URL_SHOP_ACME:
        "postgresql://retail_erp_app:secret_pw@db.internal:5432/duwunstar_shop_acme",
    });

    const result = await service.updateTenantDatabase(PRINCIPAL, TENANT_ID, {
      dbKey: "shop_acme",
      databaseName: "duwunstar_shop_acme",
      status: "ACTIVE",
      reason: "  Promoted from pool_01 to dedicated shard  ",
    });

    expect(resolveUrlSpy).toHaveBeenCalledTimes(1);
    expect(resolveUrlSpy).toHaveBeenCalledWith("shop_acme");
    expect(updateTenantDatabase).toHaveBeenCalledTimes(1);
    expect(updateTenantDatabase).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      actorUserId: PRINCIPAL.actorId,
      requestId: PRINCIPAL.requestId,
      dbKey: "shop_acme",
      databaseName: "duwunstar_shop_acme",
      status: "ACTIVE",
      reason: "Promoted from pool_01 to dedicated shard",
    });
    expect(invalidateTenantSpy).toHaveBeenCalledTimes(1);
    expect(invalidateTenantSpy).toHaveBeenCalledWith(TENANT_ID);

    // Ensure resolveBusinessDbUrl ran BEFORE the repository mutation, and invalidateTenant ran AFTER
    const resolveOrder = resolveUrlSpy.mock.invocationCallOrder[0] ?? 0;
    const repoOrder = updateTenantDatabase.mock.invocationCallOrder[0] ?? 0;
    const invalidateOrder = invalidateTenantSpy.mock.invocationCallOrder[0] ?? 0;
    expect(resolveOrder).toBeLessThan(repoOrder);
    expect(repoOrder).toBeLessThan(invalidateOrder);

    expect(result.dbKey).toBe("shop_acme");
    expect(result.databaseName).toBe("duwunstar_shop_acme");
    expect(result.status).toBe("ACTIVE");
  });

  it("derives databaseName from the resolved BUSINESS_DB_URL_<KEY> when dbKey changes without explicit databaseName", async () => {
    const { service, updateTenantDatabase, invalidateTenantSpy } = createHarness({
      BUSINESS_DB_URL_POOL_02:
        "postgresql://retail_erp_app:secret_pw@db.internal:5432/duwunstar_pool_02?sslmode=require",
    });

    await service.updateTenantDatabase(PRINCIPAL, TENANT_ID, {
      dbKey: "pool_02",
    });

    expect(updateTenantDatabase).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      actorUserId: PRINCIPAL.actorId,
      requestId: PRINCIPAL.requestId,
      dbKey: "pool_02",
      databaseName: "duwunstar_pool_02",
    });
    expect(invalidateTenantSpy).toHaveBeenCalledWith(TENANT_ID);
  });

  it("rejects invalid dbKey regex patterns before touching TenantConnectionManager or repository", async () => {
    const { service, updateTenantDatabase, resolveUrlSpy, invalidateTenantSpy } = createHarness({
      BUSINESS_DB_URL_POOL_01: "postgresql://retail_erp_app:pw@localhost:5432/duwunstar_pool_01",
    });

    const invalidKeys = [
      "",
      "a",
      "POOL_01",
      "1pool",
      "pool-01",
      "pool_01 ",
      "pool_01;DROP TABLE",
      "../secret",
      "a".repeat(65),
    ];

    for (const badKey of invalidKeys) {
      await expect(
        service.updateTenantDatabase(PRINCIPAL, TENANT_ID, { dbKey: badKey }),
      ).rejects.toMatchObject({
        name: ValidationDomainError.name,
        statusCode: 422,
        code: "INVALID_TENANT_DB_KEY",
      });
    }

    expect(resolveUrlSpy).not.toHaveBeenCalled();
    expect(updateTenantDatabase).not.toHaveBeenCalled();
    expect(invalidateTenantSpy).not.toHaveBeenCalled();
  });

  it("fails closed before committing when BUSINESS_DB_URL_<KEY> is unconfigured", async () => {
    const { service, updateTenantDatabase, tenantConnectionManager, invalidateTenantSpy } =
      createHarness({});
    vi.spyOn(
      (tenantConnectionManager as unknown as { logger: { error: (...args: unknown[]) => void } })
        .logger,
      "error",
    ).mockImplementation(() => undefined);

    let thrown: unknown;
    try {
      await service.updateTenantDatabase(PRINCIPAL, TENANT_ID, {
        dbKey: "shop_missing_env",
        databaseName: "duwunstar_shop_missing",
        status: "ACTIVE",
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ServiceUnavailableException);
    const body = (thrown as ServiceUnavailableException).getResponse();
    expect(body).toEqual({
      code: "TENANT_DATABASE_UNAVAILABLE",
      message: "Tenant business database is temporarily unavailable.",
    });
    expect(JSON.stringify(body)).not.toContain("shop_missing_env");
    expect(updateTenantDatabase).not.toHaveBeenCalled();
    expect(invalidateTenantSpy).not.toHaveBeenCalled();
  });

  it("supports controlled status transitions (ACTIVE -> READ_ONLY -> ACTIVE) and invalidates cached routes", async () => {
    const { service, updateTenantDatabase, resolveUrlSpy, invalidateTenantSpy } = createHarness({});

    const frozen = await service.updateTenantDatabase(PRINCIPAL, TENANT_ID, {
      status: "READ_ONLY",
      reason: "Freeze writes before shard promotion cutover",
    });
    expect(frozen.status).toBe("READ_ONLY");

    const resumed = await service.updateTenantDatabase(PRINCIPAL, TENANT_ID, {
      status: "ACTIVE",
      reason: "Cutover verified",
    });
    expect(resumed.status).toBe("ACTIVE");

    expect(resolveUrlSpy).not.toHaveBeenCalled();
    expect(updateTenantDatabase).toHaveBeenCalledTimes(2);
    expect(invalidateTenantSpy).toHaveBeenCalledTimes(2);
    expect(invalidateTenantSpy).toHaveBeenNthCalledWith(1, TENANT_ID);
    expect(invalidateTenantSpy).toHaveBeenNthCalledWith(2, TENANT_ID);
  });

  it("rejects empty update payloads and malformed databaseName values", async () => {
    const { service, updateTenantDatabase, invalidateTenantSpy } = createHarness({});

    await expect(service.updateTenantDatabase(PRINCIPAL, TENANT_ID, {})).rejects.toMatchObject({
      statusCode: 422,
      code: "EMPTY_DATABASE_UPDATE",
    });

    await expect(
      service.updateTenantDatabase(PRINCIPAL, TENANT_ID, {
        databaseName: "bad db; DROP TABLE",
      }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: "INVALID_DATABASE_NAME",
    });

    expect(updateTenantDatabase).not.toHaveBeenCalled();
    expect(invalidateTenantSpy).not.toHaveBeenCalled();
  });
});

describe("PlatformController & UpdateTenantDatabaseDto", () => {
  it("enforces PLATFORM audience metadata and delegates PATCH tenants/:id/database", async () => {
    const audiences = Reflect.getMetadata(REQUIRED_AUDIENCE_KEY, PlatformController);
    expect(audiences).toEqual(["PLATFORM"]);

    const { service, tenantConnectionManager } = createHarness({
      BUSINESS_DB_URL_SHOP_ACME:
        "postgresql://retail_erp_app:pw@localhost:5432/duwunstar_shop_acme",
    });

    const controller = new PlatformController(
      service,
      {} as MetricsRegistryService,
      {} as PlatformPrismaService,
      tenantConnectionManager,
    );

    const dto = await controller.updateTenantDatabase(PRINCIPAL, TENANT_ID, {
      dbKey: "shop_acme",
      databaseName: "duwunstar_shop_acme",
      status: "ACTIVE",
    });

    expect(dto).toEqual({
      id: DB_RECORD_ID,
      tenantId: TENANT_ID,
      dbKey: "shop_acme",
      databaseName: "duwunstar_shop_acme",
      status: "ACTIVE",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-14T10:00:00.000Z",
    });
  });

  it("validates UpdateTenantDatabaseDto strictly via class-validator", async () => {
    const validDto = plainToInstance(UpdateTenantDatabaseDto, {
      status: "READ_ONLY",
      dbKey: "shop_acme_01",
      databaseName: "duwunstar_shop_acme_01",
      reason: "Controlled promotion",
    });
    expect(await validate(validDto)).toHaveLength(0);

    const invalidDto = plainToInstance(UpdateTenantDatabaseDto, {
      status: "UNKNOWN_STATUS",
      dbKey: "INVALID-KEY",
      databaseName: "bad db name!",
    });
    const errors = await validate(invalidDto);
    const failedFields = errors.map((e) => e.property).sort();
    expect(failedFields).toEqual(["databaseName", "dbKey", "status"]);
  });
});

describe("PlatformService P0-1 currencyScale defaults, P0-2 subscription cache invalidation, & P0-3 owner password reset", () => {
  it("defaults currencyScale to 0 for MMK/JPY/KRW/VND and 2 for decimal currencies when omitted", async () => {
    expect(resolveDefaultCurrencyScale("MMK")).toBe(0);
    expect(resolveDefaultCurrencyScale("mmk")).toBe(0);
    expect(resolveDefaultCurrencyScale("JPY")).toBe(0);
    expect(resolveDefaultCurrencyScale("USD")).toBe(2);
    expect(resolveDefaultCurrencyScale("MMK", 2)).toBe(2);

    const dto = plainToInstance(CreatePlatformTenantDto, {
      slug: "yangon-led",
      name: "Yangon LED Shop",
      ownerEmail: "owner@yangon-led.local",
      ownerFullName: "Ko Kyaw",
      ownerPassword: "StrongPassword#2026!",
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.defaultCurrency).toBe("MMK");
    expect(dto.currencyScale).toBeUndefined();

    const { service, createTenantAtomic } = createHarness();
    const mmkTenant = await service.createTenant(PRINCIPAL, {
      slug: "yangon-led",
      name: "Yangon LED Shop",
      defaultCurrency: "MMK",
      timezone: "Asia/Yangon",
      status: "ACTIVE",
      planCode: "starter",
      mainBranchName: "Main Shop",
      ownerEmail: "owner@yangon-led.local",
      ownerFullName: "Ko Kyaw",
      ownerPassword: "StrongPassword#2026!",
    });
    expect(mmkTenant.currencyScale).toBe(0);
    expect(createTenantAtomic).toHaveBeenLastCalledWith(
      expect.objectContaining({ defaultCurrency: "MMK", currencyScale: 0 }),
    );

    const usdTenant = await service.createTenant(PRINCIPAL, {
      slug: "singapore-hub",
      name: "Singapore Hub",
      defaultCurrency: "USD",
      timezone: "Asia/Singapore",
      status: "ACTIVE",
      planCode: "starter",
      mainBranchName: "Main Shop",
      ownerEmail: "owner@sg-hub.local",
      ownerFullName: "Alex Tan",
      ownerPassword: "StrongPassword#2026!",
    });
    expect(usdTenant.currencyScale).toBe(2);
  });

  it("blocks a plan downgrade when staff or branch usage exceeds the target limits", async () => {
    const { service, assignSubscription, getTenantUsage } = createHarness();
    getTenantUsage.mockResolvedValueOnce({
      ...(await getTenantUsage(TENANT_ID)),
      activeUsersCount: 14,
      invitedUsersCount: 3,
      activeBranchesCount: 2,
    });
    getTenantUsage.mockClear();

    await expect(
      service.assignSubscription(PRINCIPAL, TENANT_ID, { planCode: "starter", status: "ACTIVE" }),
    ).rejects.toMatchObject({ statusCode: 409, code: "PLAN_DOWNGRADE_BLOCKED" });
    expect(assignSubscription).not.toHaveBeenCalled();
  });

  it("allows a downgrade that fits and never reads usage for an upgrade", async () => {
    const { service, assignSubscription, getTenantUsage } = createHarness();

    await service.assignSubscription(PRINCIPAL, TENANT_ID, {
      planCode: "starter",
      status: "ACTIVE",
    });
    expect(assignSubscription).toHaveBeenCalledTimes(1);
    expect(getTenantUsage).toHaveBeenCalledTimes(1);

    getTenantUsage.mockClear();
    await service.assignSubscription(PRINCIPAL, TENANT_ID, {
      planCode: "enterprise",
      status: "ACTIVE",
    });
    expect(getTenantUsage).not.toHaveBeenCalled();
  });

  it("fails closed on a branch-limit downgrade when branch usage cannot be verified", async () => {
    const { service, assignSubscription, getTenantUsage } = createHarness();
    getTenantUsage.mockResolvedValueOnce({
      ...(await getTenantUsage(TENANT_ID)),
      businessDbReachable: false,
    });
    getTenantUsage.mockClear();

    await expect(
      service.assignSubscription(PRINCIPAL, TENANT_ID, { planCode: "starter", status: "ACTIVE" }),
    ).rejects.toMatchObject({ statusCode: 409, code: "PLAN_DOWNGRADE_BLOCKED" });
    expect(assignSubscription).not.toHaveBeenCalled();
  });

  it("invalidates all tenant caches immediately after assignSubscription", async () => {
    const { service, assignSubscription, sessionVerifier, invalidateTenantSpy } = createHarness();

    const result = await service.assignSubscription(PRINCIPAL, TENANT_ID, {
      planCode: "STARTER",
      status: "SUSPENDED",
    });

    expect(result.status).toBe("SUSPENDED");
    expect(assignSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: TENANT_ID, planCode: "starter", status: "SUSPENDED" }),
    );
    expect(sessionVerifier.invalidateTenant).toHaveBeenCalledWith(TENANT_ID);
    expect(invalidateTenantSpy).toHaveBeenCalledWith(TENANT_ID);
  });

  it("validates password strength, hashes with argon2id, resets tenant owner password, and invalidates user session cache", async () => {
    const { service, resetTenantOwnerPassword, passwordHasher, sessionVerifier } = createHarness();

    await expect(
      service.resetTenantOwnerPassword(PRINCIPAL, TENANT_ID, {
        newPassword: "weak",
      }),
    ).rejects.toMatchObject({ statusCode: 422 });
    expect(resetTenantOwnerPassword).not.toHaveBeenCalled();

    const res = await service.resetTenantOwnerPassword(PRINCIPAL, TENANT_ID, {
      newPassword: "RecoveredOwner#2026!",
      reason: "  Verified owner phone recovery  ",
    });

    expect(res).toEqual({
      success: true,
      tenantId: TENANT_ID,
      ownerUserId: "01950000-0000-7000-8000-000000000505",
      revokedSessionsCount: 2,
    });
    const repoArg = resetTenantOwnerPassword.mock.calls[0]?.[0];
    expect(repoArg?.reason).toBe("Verified owner phone recovery");
    await expect(
      passwordHasher.verifySecret(repoArg?.newPasswordHash ?? "", "RecoveredOwner#2026!"),
    ).resolves.toBe(true);
    expect(sessionVerifier.invalidateUser).toHaveBeenCalledWith(
      "01950000-0000-7000-8000-000000000505",
    );
  });

  it("supports Phase 4 explicit dbKey validation on createTenant and fails closed when shard env var is missing", async () => {
    const { service, createTenantAtomic, tenantConnectionManager } = createHarness({
      BUSINESS_DB_URL_POOL_01:
        "postgresql://retail_erp_app:secret@db.internal:5432/duwunstar_pool_01",
    });
    vi.spyOn(
      (tenantConnectionManager as unknown as { logger: { error: (...args: unknown[]) => void } })
        .logger,
      "error",
    ).mockImplementation(() => undefined);

    await service.createTenant(PRINCIPAL, {
      slug: "pooled-shop-01",
      name: "Pooled Shop 01",
      defaultCurrency: "MMK",
      timezone: "Asia/Yangon",
      status: "ACTIVE",
      planCode: "starter",
      dbKey: "pool_01",
      mainBranchName: "Main Shop",
      ownerEmail: "owner@pooled-shop-01.local",
      ownerFullName: "Pooled Owner",
      ownerPassword: "StrongPassword#2026!",
    });
    expect(createTenantAtomic).toHaveBeenLastCalledWith(
      expect.objectContaining({ dbKey: "pool_01", currencyScale: 0 }),
    );

    await expect(
      service.createTenant(PRINCIPAL, {
        slug: "pooled-shop-02",
        name: "Pooled Shop 02",
        defaultCurrency: "MMK",
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        dbKey: "pool_missing",
        mainBranchName: "Main Shop",
        ownerEmail: "owner@pooled-shop-02.local",
        ownerFullName: "Pooled Owner 2",
        ownerPassword: "StrongPassword#2026!",
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("updates subscription plan fields, rejects empty plan patches, and delegates getOverview + getTenantUsage", async () => {
    const { service, updatePlan, getOverview, getTenantUsage } = createHarness();

    await expect(service.updatePlan(PRINCIPAL, "plan-1", {})).rejects.toMatchObject({
      code: "EMPTY_PLAN_UPDATE",
      statusCode: 422,
    });

    const updated = await service.updatePlan(PRINCIPAL, "plan-1", {
      name: "  Growth Pro  ",
      monthlyPrice: "75000",
      maxBranches: 12,
      maxUsers: 60,
      isActive: true,
    });
    expect(updatePlan).toHaveBeenCalledWith(
      expect.objectContaining({
        planId: "plan-1",
        name: "Growth Pro",
        monthlyPrice: "75000.00",
        maxBranches: 12,
        maxUsers: 60,
        isActive: true,
      }),
    );
    expect(updated.monthlyPrice).toBe("75000.00");

    const overview = await service.getOverview();
    expect(getOverview).toHaveBeenCalledTimes(1);
    expect(overview.estimatedMrr).toBe("98000.00");

    const usage = await service.getTenantUsage(PRINCIPAL, TENANT_ID);
    expect(getTenantUsage).toHaveBeenCalledWith(TENANT_ID, PRINCIPAL.actorId, PRINCIPAL.requestId);
    expect(usage.activeProductsCount).toBe(42);
  });
});
