import { ServiceUnavailableException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import type { PlatformPrismaService } from "../../common/infrastructure/database/platform-prisma.service.js";
import type { TenantConnectionManager } from "../../common/infrastructure/database/tenant-connection-manager.service.js";
import { HealthController } from "./health.controller.js";

describe("HealthController", () => {
  it("returns ok liveness and readiness payloads when Platform and Business DBs are ready", async () => {
    const mockPlatform = {
      checkReadiness: async () => true,
    } as unknown as PlatformPrismaService;
    const mockTenantManager = {
      checkReadiness: async () => true,
    } as unknown as TenantConnectionManager;
    const controller = new HealthController(mockPlatform, mockTenantManager);

    const liveness = controller.getHealth();
    const readiness = await controller.getReadiness();

    expect(liveness.status).toBe("ok");
    expect(liveness.service).toBe("retail-erp-api");
    expect(Number.isNaN(Date.parse(liveness.timestamp))).toBe(false);
    expect(readiness.status).toBe("ok");
  });

  it("throws 503 ServiceUnavailableException when Platform DB is unreachable", async () => {
    const mockPlatform = {
      checkReadiness: async () => false,
    } as unknown as PlatformPrismaService;
    const mockTenantManager = {
      checkReadiness: async () => true,
    } as unknown as TenantConnectionManager;
    const controller = new HealthController(mockPlatform, mockTenantManager);

    await expect(controller.getReadiness()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("throws 503 ServiceUnavailableException when Business DB is unreachable", async () => {
    const mockPlatform = {
      checkReadiness: async () => true,
    } as unknown as PlatformPrismaService;
    const mockTenantManager = {
      checkReadiness: async () => false,
    } as unknown as TenantConnectionManager;
    const controller = new HealthController(mockPlatform, mockTenantManager);

    await expect(controller.getReadiness()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
