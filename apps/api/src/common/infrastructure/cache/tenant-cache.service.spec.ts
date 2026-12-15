import { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import type { RedisRateLimitStore } from "../security/redis-rate-limit.store.js";
import {
  MAX_L1_ENTRIES,
  MAX_L1_ENTRIES_PER_TENANT,
  TenantCacheService,
} from "./tenant-cache.service.js";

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

  it("enforces per-tenant L1 cap so Tenant A flooding namespaces only evicts Tenant A's oldest keys and preserves Tenant B", async () => {
    const cache = new TenantCacheService(new ConfigService({ NODE_ENV: "test" }));
    expect(cache.getL1Stats()).toEqual({
      totalEntries: 0,
      maxEntries: MAX_L1_ENTRIES,
      maxEntriesPerTenant: MAX_L1_ENTRIES_PER_TENANT,
      tenantCount: 0,
    });

    // Seed Tenant B's L1 reference entries FIRST (making them globally oldest)
    const tenantBLoaders = [
      vi.fn().mockResolvedValue(["cat-b1"]),
      vi.fn().mockResolvedValue(["brand-b1"]),
      vi.fn().mockResolvedValue(["unit-b1"]),
    ];
    await cache.getOrLoadTenantRef("tenant-b", "categories:all", tenantBLoaders[0]!);
    await cache.getOrLoadTenantRef("tenant-b", "brands:all", tenantBLoaders[1]!);
    await cache.getOrLoadTenantRef("tenant-b", "units:all", tenantBLoaders[2]!);

    // Tenant A floods 600 distinct namespaces (> global MAX_L1_ENTRIES = 500) without Redis L2
    const floodCount = MAX_L1_ENTRIES + 100;
    for (let i = 0; i < floodCount; i += 1) {
      await cache.getOrLoadTenantRef("tenant-a", `ns-${i}`, async () => ({ index: i }));
    }

    // Total L1 size stays Tenant A's cap (50) + Tenant B's 3 entries = 53
    expect(cache.getL1Stats().totalEntries).toBe(MAX_L1_ENTRIES_PER_TENANT + 3);

    // Tenant B's entries MUST still be warm L1 hits (loaders never re-invoked)
    const retryB = vi.fn().mockResolvedValue(["should-not-load"]);
    expect(await cache.getOrLoadTenantRef("tenant-b", "categories:all", retryB)).toEqual([
      "cat-b1",
    ]);
    expect(await cache.getOrLoadTenantRef("tenant-b", "brands:all", retryB)).toEqual(["brand-b1"]);
    expect(await cache.getOrLoadTenantRef("tenant-b", "units:all", retryB)).toEqual(["unit-b1"]);
    expect(retryB).not.toHaveBeenCalled();

    // Tenant A's oldest keys were evicted while Tenant A's newest 50 keys remain cached
    const reloadOldA = vi.fn().mockResolvedValue({ index: "reloaded-0" });
    expect(await cache.getOrLoadTenantRef("tenant-a", "ns-0", reloadOldA)).toEqual({
      index: "reloaded-0",
    });
    expect(reloadOldA).toHaveBeenCalledTimes(1);

    const reloadRecentA = vi.fn().mockResolvedValue({ index: "should-not-reload" });
    expect(
      await cache.getOrLoadTenantRef("tenant-a", `ns-${floodCount - 1}`, reloadRecentA),
    ).toEqual({ index: floodCount - 1 });
    expect(reloadRecentA).not.toHaveBeenCalled();
  });

  it("supports configurable MAX_L1_ENTRIES_PER_TENANT with per-tenant LRU refresh", async () => {
    const cache = new TenantCacheService(
      new ConfigService({ NODE_ENV: "test", MAX_L1_ENTRIES_PER_TENANT: "3" }),
    );
    expect(cache.getL1Stats().maxEntriesPerTenant).toBe(3);

    await cache.getOrLoadTenantRef("tenant-b", "categories", async () => "b-cats");
    await cache.getOrLoadTenantRef("tenant-a", "k1", async () => "v1");
    await cache.getOrLoadTenantRef("tenant-a", "k2", async () => "v2");
    await cache.getOrLoadTenantRef("tenant-a", "k3", async () => "v3");

    // Touch k1 so k2 becomes Tenant A's least-recently-used key
    const noop = vi.fn().mockResolvedValue("never");
    expect(await cache.getOrLoadTenantRef("tenant-a", "k1", noop)).toBe("v1");
    expect(noop).not.toHaveBeenCalled();

    // Writing k4 should evict k2 (not k1, and never tenant-b)
    await cache.getOrLoadTenantRef("tenant-a", "k4", async () => "v4");

    const reloadK1 = vi.fn().mockResolvedValue("reloaded-k1");
    const reloadK2 = vi.fn().mockResolvedValue("reloaded-k2");
    const reloadB = vi.fn().mockResolvedValue("reloaded-b");

    expect(await cache.getOrLoadTenantRef("tenant-a", "k1", reloadK1)).toBe("v1");
    expect(reloadK1).not.toHaveBeenCalled();

    expect(await cache.getOrLoadTenantRef("tenant-b", "categories", reloadB)).toBe("b-cats");
    expect(reloadB).not.toHaveBeenCalled();

    expect(await cache.getOrLoadTenantRef("tenant-a", "k2", reloadK2)).toBe("reloaded-k2");
    expect(reloadK2).toHaveBeenCalledTimes(1);
  });

  it("still enforces the global MAX_L1_ENTRIES = 500 ceiling across many active tenants", async () => {
    const cache = new TenantCacheService(new ConfigService({ NODE_ENV: "test" }));

    // 12 tenants x 50 keys = 600 inserts -> global bound caps total at 500
    for (let t = 0; t < 12; t += 1) {
      for (let k = 0; k < MAX_L1_ENTRIES_PER_TENANT; k += 1) {
        await cache.getOrLoadTenantRef(`tenant-${t}`, `ns-${k}`, async () => `${t}:${k}`);
      }
    }

    expect(cache.getL1Stats().totalEntries).toBe(MAX_L1_ENTRIES);
  });
});
