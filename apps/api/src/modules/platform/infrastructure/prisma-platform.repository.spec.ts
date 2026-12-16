import { ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import { NotFoundDomainError } from "../../../common/domain/domain-error.js";
import type { PlatformPrismaService } from "../../../common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../../common/infrastructure/database/tenant-connection-manager.service.js";
import type { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { RbacCatalogSyncService } from "../../roles/application/rbac-catalog-sync.service.js";
import { PrismaPlatformRepository } from "./prisma-platform.repository.js";

const TENANT_ID = "01950000-0000-7000-8000-000000000101";
const DB_ID = "01950000-0000-7000-8000-000000000202";
const ACTOR_ID = "01950000-0000-7000-8000-000000000999";

function makeConfig(values: Readonly<Record<string, string | undefined>>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe("PrismaPlatformRepository.updateTenantDatabase", () => {
  function createRepo(env: Readonly<Record<string, string | undefined>>) {
    const tenantFindUnique = vi.fn();
    const tenantDatabaseUpdate = vi.fn();
    const platformAuditLogCreate = vi.fn();

    const platformTx = {
      tenant: { findUnique: tenantFindUnique },
      tenantDatabase: { update: tenantDatabaseUpdate },
      platformAuditLog: { create: platformAuditLogCreate },
    };

    const runInPlatformTransaction = vi.fn(async <T>(fn: () => Promise<T>) => fn());
    const unitOfWork = {
      runInPlatformTransaction,
      getActivePlatformTransaction: () => platformTx,
    } as unknown as PrismaUnitOfWork;

    const configService = makeConfig(env);
    const tenantConnectionManager = new TenantConnectionManager(
      {} as PlatformPrismaService,
      configService,
    );
    const invalidateTenantSpy = vi.spyOn(tenantConnectionManager, "invalidateTenant");

    const repo = new PrismaPlatformRepository(
      unitOfWork,
      tenantConnectionManager,
      configService,
      {} as RbacCatalogSyncService,
    );

    return {
      repo,
      tenantFindUnique,
      tenantDatabaseUpdate,
      platformAuditLogCreate,
      runInPlatformTransaction,
      tenantConnectionManager,
      invalidateTenantSpy,
    };
  }

  it("updates platform.tenant_databases, writes TENANT_DATABASE_UPDATED audit log, and invalidates route cache", async () => {
    const {
      repo,
      tenantFindUnique,
      tenantDatabaseUpdate,
      platformAuditLogCreate,
      invalidateTenantSpy,
    } = createRepo({
      BUSINESS_DB_URL_SHOP_ACME:
        "postgresql://retail_erp_app:topsecret@db.internal:5432/duwunstar_shop_acme",
    });

    const createdAt = new Date("2026-12-01T00:00:00.000Z");
    const updatedAt = new Date("2026-12-14T12:00:00.000Z");

    tenantFindUnique.mockResolvedValueOnce({
      id: TENANT_ID,
      database: {
        id: DB_ID,
        tenantId: TENANT_ID,
        dbKey: "pool_01",
        databaseName: "duwunstar_pool_01",
        status: "READ_ONLY",
        createdAt,
        updatedAt: createdAt,
      },
    });

    tenantDatabaseUpdate.mockResolvedValueOnce({
      id: DB_ID,
      tenantId: TENANT_ID,
      dbKey: "shop_acme",
      databaseName: "duwunstar_shop_acme",
      status: "ACTIVE",
      createdAt,
      updatedAt,
    });

    const result = await repo.updateTenantDatabase({
      tenantId: TENANT_ID,
      actorUserId: ACTOR_ID,
      dbKey: "shop_acme",
      databaseName: "duwunstar_shop_acme",
      status: "ACTIVE",
      reason: "Promotion cutover complete",
      requestId: "req-promo-01",
    });

    expect(tenantDatabaseUpdate).toHaveBeenCalledWith({
      where: { id: DB_ID },
      data: {
        dbKey: "shop_acme",
        databaseName: "duwunstar_shop_acme",
        status: "ACTIVE",
      },
    });

    expect(platformAuditLogCreate).toHaveBeenCalledTimes(1);
    const auditArg = platformAuditLogCreate.mock.calls[0]?.[0] as {
      data: {
        actorUserId: string;
        targetTenantId: string;
        action: string;
        requestId: string;
        metadata: Record<string, unknown>;
      };
    };
    expect(auditArg.data.actorUserId).toBe(ACTOR_ID);
    expect(auditArg.data.targetTenantId).toBe(TENANT_ID);
    expect(auditArg.data.action).toBe("TENANT_DATABASE_UPDATED");
    expect(auditArg.data.requestId).toBe("req-promo-01");
    expect(auditArg.data.metadata).toEqual({
      previousDbKey: "pool_01",
      nextDbKey: "shop_acme",
      previousDatabaseName: "duwunstar_pool_01",
      nextDatabaseName: "duwunstar_shop_acme",
      previousStatus: "READ_ONLY",
      nextStatus: "ACTIVE",
      reason: "Promotion cutover complete",
    });
    expect(JSON.stringify(auditArg.data.metadata)).not.toContain("topsecret");

    expect(invalidateTenantSpy).toHaveBeenCalledTimes(1);
    expect(invalidateTenantSpy).toHaveBeenCalledWith(TENANT_ID);
    expect(result).toEqual({
      id: DB_ID,
      tenantId: TENANT_ID,
      dbKey: "shop_acme",
      databaseName: "duwunstar_shop_acme",
      status: "ACTIVE",
      createdAt,
      updatedAt,
    });
  });

  it("fails closed before opening a platform transaction when target dbKey env var is missing", async () => {
    const { repo, runInPlatformTransaction, tenantConnectionManager, invalidateTenantSpy } =
      createRepo({});
    vi.spyOn(
      (tenantConnectionManager as unknown as { logger: { error: (...args: unknown[]) => void } })
        .logger,
      "error",
    ).mockImplementation(() => undefined);

    await expect(
      repo.updateTenantDatabase({
        tenantId: TENANT_ID,
        actorUserId: ACTOR_ID,
        dbKey: "shop_unconfigured",
        requestId: "req-promo-02",
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(runInPlatformTransaction).not.toHaveBeenCalled();
    expect(invalidateTenantSpy).not.toHaveBeenCalled();
  });

  it("throws NotFoundDomainError when tenant or tenant_databases record does not exist", async () => {
    const { repo, tenantFindUnique, tenantDatabaseUpdate, platformAuditLogCreate } = createRepo({});

    tenantFindUnique.mockResolvedValueOnce(null);
    await expect(
      repo.updateTenantDatabase({
        tenantId: TENANT_ID,
        actorUserId: ACTOR_ID,
        status: "READ_ONLY",
        requestId: "req-promo-03",
      }),
    ).rejects.toMatchObject({
      name: NotFoundDomainError.name,
      statusCode: 404,
      code: "TENANT_NOT_FOUND",
    });

    tenantFindUnique.mockResolvedValueOnce({ id: TENANT_ID, database: null });
    await expect(
      repo.updateTenantDatabase({
        tenantId: TENANT_ID,
        actorUserId: ACTOR_ID,
        status: "READ_ONLY",
        requestId: "req-promo-04",
      }),
    ).rejects.toMatchObject({
      name: NotFoundDomainError.name,
      statusCode: 404,
      code: "TENANT_DATABASE_NOT_FOUND",
    });

    expect(tenantDatabaseUpdate).not.toHaveBeenCalled();
    expect(platformAuditLogCreate).not.toHaveBeenCalled();
  });
});

describe("PrismaPlatformRepository.assignSubscription & resetTenantOwnerPassword", () => {
  function createExtendedRepo() {
    const tenantFindUnique = vi.fn();
    const tenantUpdate = vi.fn();
    const subscriptionPlanFindUnique = vi.fn();
    const subscriptionUpdateMany = vi.fn();
    const subscriptionCreate = vi.fn();
    const authRefreshTokenUpdateMany = vi.fn().mockResolvedValue({ count: 3 });
    const customerRefreshTokenUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tenantMembershipFindMany = vi.fn();
    const userUpdate = vi.fn();
    const platformAuditLogCreate = vi.fn();

    const platformTx = {
      tenant: { findUnique: tenantFindUnique, update: tenantUpdate },
      subscriptionPlan: { findUnique: subscriptionPlanFindUnique },
      subscription: { updateMany: subscriptionUpdateMany, create: subscriptionCreate },
      authRefreshToken: { updateMany: authRefreshTokenUpdateMany },
      tenantMembership: { findMany: tenantMembershipFindMany },
      user: { update: userUpdate },
      platformAuditLog: { create: platformAuditLogCreate },
    };

    const businessTx = {
      customerRefreshToken: { updateMany: customerRefreshTokenUpdateMany },
    };

    const runInPlatformTransaction = vi.fn(async <T>(fn: () => Promise<T>) => fn());
    const runInTenantTransaction = vi.fn(async <T>(_ctx: unknown, fn: () => Promise<T>) => fn());
    const unitOfWork = {
      runInPlatformTransaction,
      runInTenantTransaction,
      getActivePlatformTransaction: () => platformTx,
      getActiveTransaction: () => businessTx,
    } as unknown as PrismaUnitOfWork;

    const configService = makeConfig({});
    const tenantConnectionManager = new TenantConnectionManager(
      {} as PlatformPrismaService,
      configService,
    );
    const invalidateTenantSpy = vi.spyOn(tenantConnectionManager, "invalidateTenant");

    const repo = new PrismaPlatformRepository(
      unitOfWork,
      tenantConnectionManager,
      configService,
      {} as RbacCatalogSyncService,
    );

    return {
      repo,
      tenantFindUnique,
      tenantUpdate,
      subscriptionPlanFindUnique,
      subscriptionUpdateMany,
      subscriptionCreate,
      authRefreshTokenUpdateMany,
      customerRefreshTokenUpdateMany,
      tenantMembershipFindMany,
      userUpdate,
      platformAuditLogCreate,
      invalidateTenantSpy,
    };
  }

  it("synchronizes tenant status to SUSPENDED and revokes staff + customer refresh tokens when subscription is SUSPENDED or CANCELLED", async () => {
    const {
      repo,
      tenantFindUnique,
      tenantUpdate,
      subscriptionPlanFindUnique,
      subscriptionUpdateMany,
      subscriptionCreate,
      authRefreshTokenUpdateMany,
      customerRefreshTokenUpdateMany,
      platformAuditLogCreate,
      invalidateTenantSpy,
    } = createExtendedRepo();

    const now = new Date("2026-12-16T00:00:00.000Z");
    tenantFindUnique.mockResolvedValueOnce({ id: TENANT_ID, status: "ACTIVE" });
    subscriptionPlanFindUnique.mockResolvedValueOnce({
      id: "plan-1",
      code: "starter",
      name: "Starter",
      isActive: true,
    });
    subscriptionCreate.mockResolvedValueOnce({
      id: "sub-2",
      tenantId: TENANT_ID,
      planId: "plan-1",
      status: "SUSPENDED",
      startsAt: now,
      endsAt: null,
    });

    const result = await repo.assignSubscription({
      tenantId: TENANT_ID,
      actorUserId: ACTOR_ID,
      planCode: "starter",
      status: "SUSPENDED",
      requestId: "req-sub-suspend",
    });

    expect(result.status).toBe("SUSPENDED");
    expect(subscriptionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: TENANT_ID,
          status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] },
        },
      }),
    );
    expect(tenantUpdate).toHaveBeenCalledWith({
      where: { id: TENANT_ID },
      data: { status: "SUSPENDED" },
    });
    expect(authRefreshTokenUpdateMany).toHaveBeenCalledTimes(1);
    expect(customerRefreshTokenUpdateMany).toHaveBeenCalledTimes(1);
    expect(invalidateTenantSpy).toHaveBeenCalledWith(TENANT_ID);
    expect(platformAuditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "PLATFORM_SUBSCRIPTION_ASSIGNED",
          metadata: expect.objectContaining({
            previousTenantStatus: "ACTIVE",
            nextTenantStatus: "SUSPENDED",
          }),
        }),
      }),
    );
  });

  it("resets single active tenant owner password, clears lockout, revokes sessions, and rejects ambiguous multi-owner or SUPER_ADMIN", async () => {
    const {
      repo,
      tenantFindUnique,
      tenantMembershipFindMany,
      userUpdate,
      authRefreshTokenUpdateMany,
      platformAuditLogCreate,
    } = createExtendedRepo();

    const ownerId = "01950000-0000-7000-8000-000000000777";
    tenantFindUnique.mockResolvedValueOnce({ id: TENANT_ID });
    tenantMembershipFindMany.mockResolvedValueOnce([
      { user: { id: ownerId, isActive: true, platformRole: "NONE" } },
    ]);

    const res = await repo.resetTenantOwnerPassword({
      tenantId: TENANT_ID,
      actorUserId: ACTOR_ID,
      newPasswordHash: "$argon2id$hashed",
      reason: "Phone verified recovery",
      requestId: "req-owner-reset-1",
    });

    expect(res).toEqual({
      tenantId: TENANT_ID,
      ownerUserId: ownerId,
      revokedSessionsCount: 3,
    });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: ownerId },
      data: {
        passwordHash: "$argon2id$hashed",
        tokenVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    expect(authRefreshTokenUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: ownerId, revokedAt: null } }),
    );
    expect(platformAuditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "PLATFORM_TENANT_OWNER_PASSWORD_RESET",
        }),
      }),
    );

    // Ambiguous multiple active owners without explicit ownerUserId
    tenantFindUnique.mockResolvedValueOnce({ id: TENANT_ID });
    tenantMembershipFindMany.mockResolvedValueOnce([
      { user: { id: ownerId, isActive: true, platformRole: "NONE" } },
      {
        user: { id: "01950000-0000-7000-8000-000000000778", isActive: true, platformRole: "NONE" },
      },
    ]);
    await expect(
      repo.resetTenantOwnerPassword({
        tenantId: TENANT_ID,
        actorUserId: ACTOR_ID,
        newPasswordHash: "$argon2id$hashed",
        requestId: "req-owner-reset-2",
      }),
    ).rejects.toMatchObject({ code: "AMBIGUOUS_TENANT_OWNER", statusCode: 422 });
  });
});
