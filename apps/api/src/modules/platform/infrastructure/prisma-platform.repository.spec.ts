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
