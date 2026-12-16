import { ServiceUnavailableException } from "@nestjs/common";
import type { Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { PlatformPrismaService } from "../../common/infrastructure/database/platform-prisma.service.js";
import type { TenantConnectionManager } from "../../common/infrastructure/database/tenant-connection-manager.service.js";
import { MetricsRegistryService } from "../../common/infrastructure/observability/metrics-registry.service.js";
import type { RedisRateLimitStore } from "../../common/infrastructure/security/redis-rate-limit.store.js";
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

  it("checks Redis PING when REDIS_URL is configured and enforces bounded readiness timeout", async () => {
    const mockPlatform = {
      checkReadiness: async () => true,
    } as unknown as PlatformPrismaService;
    const mockTenantManager = {
      checkReadiness: async () => true,
    } as unknown as TenantConnectionManager;
    const okRedis = {
      isConfigured: () => true,
      ping: vi.fn().mockResolvedValue(true),
    } as unknown as RedisRateLimitStore;

    const okController = new HealthController(mockPlatform, mockTenantManager, okRedis);
    await expect(okController.getReadiness()).resolves.toMatchObject({ status: "ok" });

    const downRedis = {
      isConfigured: () => true,
      ping: vi.fn().mockResolvedValue(false),
    } as unknown as RedisRateLimitStore;
    const downController = new HealthController(mockPlatform, mockTenantManager, downRedis);
    await expect(downController.getReadiness()).rejects.toBeInstanceOf(ServiceUnavailableException);

    const hungPlatform = {
      checkReadiness: () => new Promise<boolean>(() => {}),
    } as unknown as PlatformPrismaService;
    const timeoutController = new HealthController(hungPlatform, mockTenantManager);
    timeoutController.setReadinessTimeoutMsForTest(35);
    await expect(timeoutController.getReadiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it("exposes /health/live liveness without touching databases and sanitized /health/dependencies statuses", async () => {
    const checkPlatform = vi.fn(async () => true);
    const checkBusiness = vi.fn(async () => true);
    const mockPlatform = { checkReadiness: checkPlatform } as unknown as PlatformPrismaService;
    const mockTenantManager = {
      checkReadiness: checkBusiness,
    } as unknown as TenantConnectionManager;
    const metrics = new MetricsRegistryService();

    const controller = new HealthController(mockPlatform, mockTenantManager, undefined, metrics);
    const live = controller.getLiveness();
    expect(live.status).toBe("ok");
    expect(checkPlatform).not.toHaveBeenCalled();
    expect(checkBusiness).not.toHaveBeenCalled();

    const statusSpy = vi.fn();
    const fakeRes = { status: statusSpy } as unknown as Response;
    const okDeps = await controller.getDependencies(fakeRes);
    expect(okDeps.status).toBe("ok");
    expect(okDeps.dependencies.platformDb.status).toBe("up");
    expect(okDeps.dependencies.businessDb.status).toBe("up");
    expect(okDeps.dependencies.redis).toEqual({ status: "not_configured" });
    expect(statusSpy).not.toHaveBeenCalled();
    expect(JSON.stringify(okDeps)).not.toMatch(/postgres|neon\.tech|redis:\/\/|localhost/i);

    // Degraded when configured Redis fails while DBs are healthy -> HTTP 503 + degraded
    const downRedis = {
      isConfigured: () => true,
      ping: vi.fn(async () => false),
    } as unknown as RedisRateLimitStore;
    const degradedController = new HealthController(
      mockPlatform,
      mockTenantManager,
      downRedis,
      metrics,
    );
    const degradedStatus = vi.fn();
    const degradedDeps = await degradedController.getDependencies({
      status: degradedStatus,
    } as unknown as Response);
    expect(degradedDeps.status).toBe("degraded");
    expect(degradedDeps.dependencies.redis.status).toBe("down");
    expect(degradedStatus).toHaveBeenCalledWith(503);

    // Unhealthy when Platform DB times out within bounded probe window -> HTTP 503 + unhealthy
    const slowPlatform = {
      checkReadiness: () => new Promise<boolean>(() => {}),
    } as unknown as PlatformPrismaService;
    const unhealthyController = new HealthController(slowPlatform, mockTenantManager);
    unhealthyController.setReadinessTimeoutMsForTest(30);
    const unhealthyStatus = vi.fn();
    const unhealthyDeps = await unhealthyController.getDependencies({
      status: unhealthyStatus,
    } as unknown as Response);
    expect(unhealthyDeps.status).toBe("unhealthy");
    expect(unhealthyDeps.dependencies.platformDb.status).toBe("down");
    expect(unhealthyDeps.dependencies.businessDb.status).toBe("up");
    expect(unhealthyStatus).toHaveBeenCalledWith(503);
  });

  it("isolates throwing MetricsRegistryService so health probes never crash", async () => {
    const mockPlatform = { checkReadiness: async () => true } as unknown as PlatformPrismaService;
    const mockTenantManager = {
      checkReadiness: async () => true,
    } as unknown as TenantConnectionManager;
    const brokenMetrics = {
      recordPlatformDbAvailability: () => {
        throw new Error("Metrics crashed");
      },
      recordRedisAvailability: () => {
        throw new Error("Metrics crashed");
      },
    } as unknown as MetricsRegistryService;

    const controller = new HealthController(
      mockPlatform,
      mockTenantManager,
      undefined,
      brokenMetrics,
    );
    await expect(controller.getReadiness()).resolves.toMatchObject({ status: "ok" });
    await expect(controller.getDependencies()).resolves.toMatchObject({ status: "ok" });
  });
});
