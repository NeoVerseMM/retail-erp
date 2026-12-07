import { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import type { RedisRateLimitStore } from "../security/redis-rate-limit.store.js";
import { TenantCacheService } from "./tenant-cache.service.js";

describe("TenantCacheService", () => {
  it("rejects empty tenantId or empty namespace so unscoped tenant keys cannot be built", () => {
    const cache = new TenantCacheService(new ConfigService({ NODE_ENV: "test" }));

    expect(() => cache.buildTenantRefKey("", "categories:all:arch=0")).toThrow(
      /non-empty tenantId/,
    );
    expect(() => cache.buildTenantRefKey("   ", "categories:all:arch=0")).toThrow(
      /non-empty tenantId/,
    );
    expect(() => cache.buildTenantRefKey("tenant-a", "   ")).toThrow(/non-empty namespace/);
    expect(() => cache.buildPlatformRefKey("")).toThrow(/non-empty platform namespace/);

    expect(cache.buildTenantRefKey("tenant-a", "categories:all:arch=0")).toBe(
      "erp:v1:test:t:tenant-a:ref:categories:all:arch=0",
    );
    expect(cache.buildPlatformRefKey("permissions:all")).toBe(
      "erp:v1:test:platform:permissions:all",
    );
  });

  it("isolates Tenant A vs Tenant B keys, preserves Date instances, and invalidates per-tenant", async () => {
    const redisBacking = new Map<string, string>();
    const mockRedis = {
      isConfigured: () => true,
      get: vi.fn(async (key: string) => redisBacking.get(key) ?? null),
      setEx: vi.fn(async (key: string, _ttl: number, val: string) => {
        redisBacking.set(key, val);
        return true;
      }),
      del: vi.fn(async (...keys: string[]) => {
        let count = 0;
        for (const k of keys) {
          if (redisBacking.delete(k)) count += 1;
        }
        return count;
      }),
    } as unknown as RedisRateLimitStore;

    const cachePod1 = new TenantCacheService(new ConfigService({ NODE_ENV: "test" }), mockRedis);
    const cachePod2 = new TenantCacheService(new ConfigService({ NODE_ENV: "test" }), mockRedis);

    const createdAtA = new Date("2026-11-01T08:30:00.000Z");
    const createdAtB = new Date("2026-12-01T09:45:00.000Z");

    type CatRow = { id: string; name: string; createdAt: Date };

    const loaderA = vi
      .fn<() => Promise<CatRow[]>>()
      .mockResolvedValue([{ id: "cat-a", name: "Cotton", createdAt: createdAtA }]);
    const loaderB = vi
      .fn<() => Promise<CatRow[]>>()
      .mockResolvedValue([{ id: "cat-b", name: "Silk", createdAt: createdAtB }]);

    const tenantA1 = await cachePod1.getOrLoadTenantRef(
      "tenant-a",
      "categories:all:arch=0",
      loaderA,
    );
    const tenantB1 = await cachePod1.getOrLoadTenantRef(
      "tenant-b",
      "categories:all:arch=0",
      loaderB,
    );

    expect(tenantA1[0]?.name).toBe("Cotton");
    expect(tenantA1[0]?.createdAt).toBeInstanceOf(Date);
    expect(tenantA1[0]?.createdAt.toISOString()).toBe(createdAtA.toISOString());
    expect(tenantB1[0]?.name).toBe("Silk");

    // Second pod hits L2 Redis without invoking DB loader and still reconstructs Date instances
    const loaderPod2 = vi.fn<() => Promise<CatRow[]>>();
    const tenantAFromL2 = await cachePod2.getOrLoadTenantRef(
      "tenant-a",
      "categories:all:arch=0",
      loaderPod2,
    );
    expect(loaderPod2).not.toHaveBeenCalled();
    expect(tenantAFromL2[0]?.createdAt).toBeInstanceOf(Date);
    expect(tenantAFromL2[0]?.createdAt.toISOString()).toBe(createdAtA.toISOString());

    // Invalidating Tenant A does NOT evict Tenant B
    await cachePod1.invalidateTenantRef("tenant-a", "categories:all:arch=0");

    const loaderAAfterInvalidate = vi
      .fn<() => Promise<CatRow[]>>()
      .mockResolvedValue([{ id: "cat-a2", name: "Linen", createdAt: createdAtA }]);
    const reloadedA = await cachePod1.getOrLoadTenantRef(
      "tenant-a",
      "categories:all:arch=0",
      loaderAAfterInvalidate,
    );
    expect(loaderAAfterInvalidate).toHaveBeenCalledTimes(1);
    expect(reloadedA[0]?.name).toBe("Linen");

    const tenantBStillCached = await cachePod1.getOrLoadTenantRef(
      "tenant-b",
      "categories:all:arch=0",
      loaderB,
    );
    expect(loaderB).toHaveBeenCalledTimes(1);
    expect(tenantBStillCached[0]?.name).toBe("Silk");
  });

  it("fails open to authoritative loader when L2 Redis contains corrupted JSON", async () => {
    const delSpy = vi.fn().mockResolvedValue(1);
    const mockRedis = {
      isConfigured: () => true,
      get: vi.fn().mockResolvedValue("{corrupt-json"),
      setEx: vi.fn().mockResolvedValue(true),
      del: delSpy,
    } as unknown as RedisRateLimitStore;

    const cache = new TenantCacheService(new ConfigService({ NODE_ENV: "test" }), mockRedis);
    const loader = vi.fn().mockResolvedValue(["authoritative"]);

    const res = await cache.getOrLoadPlatformRef("permissions:all", loader);
    expect(res).toEqual(["authoritative"]);
    expect(delSpy).toHaveBeenCalledWith("erp:v1:test:platform:permissions:all");
    expect(loader).toHaveBeenCalledTimes(1);
  });
});
