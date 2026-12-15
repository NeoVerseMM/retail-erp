import { ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import { requestCorrelationStorage } from "../../application/request-context.store.js";
import { ForbiddenDomainError } from "../../domain/domain-error.js";
import type { PlatformPrismaService } from "./platform-prisma.service.js";
import { TenantConnectionManager } from "./tenant-connection-manager.service.js";

function makeConfig(values: Readonly<Record<string, string | undefined>>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe("TenantConnectionManager", () => {
  it("resolves backend-controlled DB URL aliases safely", () => {
    const manager = new TenantConnectionManager(
      {} as PlatformPrismaService,
      makeConfig({
        BUSINESS_DB_URL_DUWUNSTAR:
          "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
      }),
    );

    expect(manager.resolveBusinessDbUrl("duwunstar")).toBe(
      "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
    );
  });

  it("rejects malformed or unsafe dbKey values", () => {
    const manager = new TenantConnectionManager({} as PlatformPrismaService, makeConfig({}));

    expect(() => manager.resolveBusinessDbUrl("DUWUNSTAR")).toThrow(ForbiddenDomainError);
    expect(() => manager.resolveBusinessDbUrl("duwunstar;DROP TABLE")).toThrow(
      ForbiddenDomainError,
    );
    expect(() => manager.resolveBusinessDbUrl("../secret")).toThrow(ForbiddenDomainError);
  });

  it("fails closed when the alias env configuration is missing without leaking dbKey in client message", () => {
    const manager = new TenantConnectionManager({} as PlatformPrismaService, makeConfig({}));
    const loggerErrorSpy = vi
      .spyOn(
        (manager as unknown as { logger: { error: (...args: unknown[]) => void } }).logger,
        "error",
      )
      .mockImplementation(() => undefined);

    let thrown: unknown;
    try {
      manager.resolveBusinessDbUrl("shop_secret_alias");
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(ServiceUnavailableException);
    const response = (thrown as ServiceUnavailableException).getResponse();
    expect(response).toEqual({
      code: "TENANT_DATABASE_UNAVAILABLE",
      message: "Tenant business database is temporarily unavailable.",
    });
    expect(JSON.stringify(response)).not.toContain("shop_secret_alias");
    expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining("shop_secret_alias"));
  });

  it("permits ACTIVE, TRIAL, and PAST_DUE tenants while rejecting missing, archived, or SUSPENDED tenants", async () => {
    const findUnique = vi.fn();
    const manager = new TenantConnectionManager(
      { tenant: { findUnique } } as unknown as PlatformPrismaService,
      makeConfig({
        BUSINESS_DB_URL_DUWUNSTAR:
          "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
      }),
    );
    const fakeClient = {} as never;
    vi.spyOn(
      manager as unknown as {
        getOrCreatePoolForDbKey: (dbKey: string) => Promise<{ client: unknown }>;
      },
      "getOrCreatePoolForDbKey",
    ).mockResolvedValue({ client: fakeClient });

    for (const allowedStatus of ["ACTIVE", "TRIAL", "PAST_DUE"] as const) {
      findUnique.mockResolvedValueOnce({
        status: allowedStatus,
        isArchivedWorkspace: false,
        database: { dbKey: "duwunstar", status: "ACTIVE" },
      });
      await expect(
        manager.getBusinessClientForTenant(`t-${allowedStatus.toLowerCase()}`),
      ).resolves.toBe(fakeClient);
    }

    findUnique.mockResolvedValueOnce(null);
    await expect(manager.getBusinessClientForTenant("t-missing")).rejects.toMatchObject({
      statusCode: 403,
      code: "TENANT_INACTIVE",
    });

    findUnique.mockResolvedValueOnce({
      status: "SUSPENDED",
      isArchivedWorkspace: false,
      database: { dbKey: "duwunstar", status: "ACTIVE" },
    });
    await expect(manager.getBusinessClientForTenant("t-suspended")).rejects.toMatchObject({
      statusCode: 403,
      code: "TENANT_SUSPENDED",
    });

    findUnique.mockResolvedValueOnce({
      status: "ACTIVE",
      isArchivedWorkspace: true,
      database: { dbKey: "duwunstar", status: "ACTIVE" },
    });
    await expect(manager.getBusinessClientForTenant("t-archived")).rejects.toMatchObject({
      statusCode: 403,
      code: "TENANT_ARCHIVED",
    });

    findUnique.mockResolvedValueOnce({
      status: "ACTIVE",
      isArchivedWorkspace: false,
      database: { dbKey: "duwunstar", status: "SUSPENDED" },
    });
    await expect(manager.getBusinessClientForTenant("t-db-suspended")).rejects.toMatchObject({
      statusCode: 403,
      code: "TENANT_DATABASE_UNAVAILABLE",
    });

    findUnique.mockResolvedValueOnce({
      status: "ACTIVE",
      isArchivedWorkspace: false,
      database: null,
    });
    await expect(manager.getBusinessClientForTenant("t-no-db")).rejects.toMatchObject({
      statusCode: 403,
      code: "TENANT_DATABASE_UNAVAILABLE",
    });
  });

  it("logs sanitized warning and returns false when checkReadiness fails", async () => {
    const manager = new TenantConnectionManager(
      {} as PlatformPrismaService,
      makeConfig({ DEFAULT_BUSINESS_DB_KEY: "duwunstar" }),
    );
    const loggerWarnSpy = vi
      .spyOn(
        (manager as unknown as { logger: { warn: (...args: unknown[]) => void } }).logger,
        "warn",
      )
      .mockImplementation(() => undefined);
    vi.spyOn(manager, "getBusinessClientByDbKey").mockRejectedValueOnce(
      new Error("postgresql://retail_erp_app:topsecret@localhost:5432/duwunstardev unreachable"),
    );

    await expect(manager.checkReadiness()).resolves.toBe(false);
    expect(loggerWarnSpy).toHaveBeenCalledOnce();
    const warningMsg = String(loggerWarnSpy.mock.calls[0]?.[0] ?? "");
    expect(warningMsg).toContain("dbKey=duwunstar");
    expect(warningMsg).not.toContain("topsecret");
  });

  it("populates tenantId and dbKey into requestCorrelationStorage when resolving a tenant client", async () => {
    const findUnique = vi.fn().mockResolvedValueOnce({
      status: "ACTIVE",
      isArchivedWorkspace: false,
      database: { dbKey: "pool_01", status: "ACTIVE" },
    });
    const manager = new TenantConnectionManager(
      { tenant: { findUnique } } as unknown as PlatformPrismaService,
      makeConfig({
        BUSINESS_DB_URL_POOL_01:
          "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
      }),
    );
    vi.spyOn(
      manager as unknown as {
        getOrCreatePoolForDbKey: (dbKey: string) => Promise<{ client: unknown }>;
      },
      "getOrCreatePoolForDbKey",
    ).mockResolvedValue({ client: {} as never });

    const correlation: { readonly requestId: string; tenantId?: string; dbKey?: string } = {
      requestId: "req-route-1",
    };

    await requestCorrelationStorage.run(correlation, async () => {
      await manager.getBusinessClientForTenant("tenant-corr-1");
    });

    expect(correlation.tenantId).toBe("tenant-corr-1");
    expect(correlation.dbKey).toBe("pool_01");
  });
});
