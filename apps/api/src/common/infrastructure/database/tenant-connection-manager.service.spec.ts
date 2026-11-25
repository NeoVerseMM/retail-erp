import { ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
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

  it("fails closed when the alias env configuration is missing", () => {
    const manager = new TenantConnectionManager({} as PlatformPrismaService, makeConfig({}));

    expect(() => manager.resolveBusinessDbUrl("shop_a")).toThrow(ServiceUnavailableException);
  });

  it("fails closed when tenant is missing, archived, suspended, or DB registry is inactive", async () => {
    const findUnique = vi.fn();
    const manager = new TenantConnectionManager(
      { tenant: { findUnique } } as unknown as PlatformPrismaService,
      makeConfig({
        BUSINESS_DB_URL_DUWUNSTAR:
          "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
      }),
    );

    findUnique.mockResolvedValueOnce(null);
    await expect(manager.getBusinessClientForTenant("t-missing")).rejects.toThrow(
      ForbiddenDomainError,
    );

    findUnique.mockResolvedValueOnce({
      status: "SUSPENDED",
      isArchivedWorkspace: false,
      database: { dbKey: "duwunstar", status: "ACTIVE" },
    });
    await expect(manager.getBusinessClientForTenant("t-suspended")).rejects.toThrow(
      ForbiddenDomainError,
    );

    findUnique.mockResolvedValueOnce({
      status: "ACTIVE",
      isArchivedWorkspace: true,
      database: { dbKey: "duwunstar", status: "ACTIVE" },
    });
    await expect(manager.getBusinessClientForTenant("t-archived")).rejects.toThrow(
      ForbiddenDomainError,
    );

    findUnique.mockResolvedValueOnce({
      status: "ACTIVE",
      isArchivedWorkspace: false,
      database: { dbKey: "duwunstar", status: "SUSPENDED" },
    });
    await expect(manager.getBusinessClientForTenant("t-db-suspended")).rejects.toThrow(
      ForbiddenDomainError,
    );

    findUnique.mockResolvedValueOnce({
      status: "ACTIVE",
      isArchivedWorkspace: false,
      database: null,
    });
    await expect(manager.getBusinessClientForTenant("t-no-db")).rejects.toThrow(
      ForbiddenDomainError,
    );
  });
});
