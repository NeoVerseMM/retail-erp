import { Inject, Injectable, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { RedisRateLimitStore } from "../security/redis-rate-limit.store.js";

const DEFAULT_L1_TTL_MS = 60_000;
const DEFAULT_L2_TTL_SECONDS = 300;
const MAX_L1_ENTRIES = 500;
const DATE_ENVELOPE_KEY = "__erpIsoDate";

interface L1CacheEntry {
  readonly serialized: string;
  readonly expiresAt: number;
}

export interface CacheLoadOptions {
  readonly l1TtlMs?: number;
  readonly l2TtlSeconds?: number;
}

function serializeWithDates(value: unknown): string {
  return JSON.stringify(value, function replacer(this: Record<string, unknown>, key, current) {
    const raw = this[key];
    if (raw instanceof Date) {
      return { [DATE_ENVELOPE_KEY]: raw.toISOString() };
    }
    return current;
  });
}

function deserializeWithDates<T>(rawJson: string): T {
  return JSON.parse(rawJson, (_key, current: unknown) => {
    if (
      typeof current === "object" &&
      current !== null &&
      !Array.isArray(current) &&
      DATE_ENVELOPE_KEY in current &&
      Object.keys(current).length === 1
    ) {
      const iso = (current as Record<string, unknown>)[DATE_ENVELOPE_KEY];
      if (typeof iso === "string") {
        return new Date(iso);
      }
    }
    return current;
  }) as T;
}

/**
 * Fail-open multi-tier cache (bounded L1 LRU + optional L2 Redis) for read-heavy,
 * low-churn reference metadata (Categories, Brands, Units, Permissions).
 *
 * Enforces mandatory non-empty `tenantId` scoping on every tenant key so cross-tenant
 * key collisions are structurally impossible. Never used for live stock or financial state.
 */
@Injectable()
export class TenantCacheService {
  private readonly envPrefix: string;
  private readonly l1Cache = new Map<string, L1CacheEntry>();

  constructor(
    @Optional() @Inject(ConfigService) configService?: ConfigService,
    @Optional() private readonly redisStore?: RedisRateLimitStore,
  ) {
    const rawEnv =
      configService && typeof configService.get === "function"
        ? (configService.get<string>("NODE_ENV") ?? "development")
        : "development";
    this.envPrefix = rawEnv.trim().toLowerCase() || "development";
  }

  buildTenantRefKey(tenantId: string, namespace: string): string {
    const cleanTenantId = tenantId?.trim() ?? "";
    if (cleanTenantId.length === 0) {
      throw new Error("TenantCacheService requires a non-empty tenantId.");
    }
    const cleanNamespace = namespace?.trim() ?? "";
    if (cleanNamespace.length === 0) {
      throw new Error("TenantCacheService requires a non-empty namespace.");
    }
    return `erp:v1:${this.envPrefix}:t:${cleanTenantId}:ref:${cleanNamespace}`;
  }

  buildPlatformRefKey(namespace: string): string {
    const cleanNamespace = namespace?.trim() ?? "";
    if (cleanNamespace.length === 0) {
      throw new Error("TenantCacheService requires a non-empty platform namespace.");
    }
    return `erp:v1:${this.envPrefix}:platform:${cleanNamespace}`;
  }

  async getOrLoadTenantRef<T>(
    tenantId: string,
    namespace: string,
    loader: () => Promise<T>,
    options?: CacheLoadOptions,
  ): Promise<T> {
    const key = this.buildTenantRefKey(tenantId, namespace);
    return this.getOrLoadByKey(key, loader, options);
  }

  async getOrLoadPlatformRef<T>(
    namespace: string,
    loader: () => Promise<T>,
    options?: CacheLoadOptions,
  ): Promise<T> {
    const key = this.buildPlatformRefKey(namespace);
    return this.getOrLoadByKey(key, loader, options);
  }

  async invalidateTenantRef(tenantId: string, ...namespaces: string[]): Promise<void> {
    const cleanTenantId = tenantId?.trim() ?? "";
    if (cleanTenantId.length === 0 || namespaces.length === 0) {
      return;
    }
    const keys = namespaces.map((ns) => this.buildTenantRefKey(cleanTenantId, ns));
    for (const key of keys) {
      this.l1Cache.delete(key);
    }
    if (this.redisStore?.isConfigured()) {
      await this.redisStore.del(...keys);
    }
  }

  async invalidatePlatformRef(...namespaces: string[]): Promise<void> {
    if (namespaces.length === 0) {
      return;
    }
    const keys = namespaces.map((ns) => this.buildPlatformRefKey(ns));
    for (const key of keys) {
      this.l1Cache.delete(key);
    }
    if (this.redisStore?.isConfigured()) {
      await this.redisStore.del(...keys);
    }
  }

  private async getOrLoadByKey<T>(
    key: string,
    loader: () => Promise<T>,
    options?: CacheLoadOptions,
  ): Promise<T> {
    const l1TtlMs = options?.l1TtlMs ?? DEFAULT_L1_TTL_MS;
    const l2TtlSeconds = options?.l2TtlSeconds ?? DEFAULT_L2_TTL_SECONDS;

    const l1Hit = this.readL1<T>(key);
    if (l1Hit !== undefined) {
      return l1Hit;
    }

    if (this.redisStore?.isConfigured()) {
      const l2Raw = await this.redisStore.get(key);
      if (l2Raw !== null) {
        try {
          const parsed = deserializeWithDates<T>(l2Raw);
          this.writeL1(key, l2Raw, l1TtlMs);
          return parsed;
        } catch {
          // Corrupted JSON payload -> evict and fall through cleanly to DB loader
          await this.redisStore.del(key);
        }
      }
    }

    const fresh = await loader();
    try {
      const serialized = serializeWithDates(fresh);
      this.writeL1(key, serialized, l1TtlMs);
      if (this.redisStore?.isConfigured()) {
        await this.redisStore.setEx(key, l2TtlSeconds, serialized);
      }
    } catch {
      // Serialization / cache write failure never blocks authoritative DB response
    }
    return fresh;
  }

  private readL1<T>(key: string): T | undefined {
    const entry = this.l1Cache.get(key);
    if (!entry) {
      return undefined;
    }
    if (Date.now() >= entry.expiresAt) {
      this.l1Cache.delete(key);
      return undefined;
    }
    // Refresh insertion order for LRU eviction
    this.l1Cache.delete(key);
    this.l1Cache.set(key, entry);
    try {
      return deserializeWithDates<T>(entry.serialized);
    } catch {
      this.l1Cache.delete(key);
      return undefined;
    }
  }

  private writeL1(key: string, serialized: string, ttlMs: number): void {
    const now = Date.now();
    this.l1Cache.delete(key);
    if (this.l1Cache.size >= MAX_L1_ENTRIES) {
      for (const [k, v] of this.l1Cache.entries()) {
        if (now >= v.expiresAt) {
          this.l1Cache.delete(k);
        }
      }
      while (this.l1Cache.size >= MAX_L1_ENTRIES) {
        const oldestKey = this.l1Cache.keys().next().value;
        if (!oldestKey) {
          break;
        }
        this.l1Cache.delete(oldestKey);
      }
    }
    this.l1Cache.set(key, {
      serialized,
      expiresAt: now + Math.max(1, ttlMs),
    });
  }
}
