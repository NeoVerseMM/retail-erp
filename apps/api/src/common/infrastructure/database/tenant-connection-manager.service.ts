import {
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient as BusinessPrismaClient } from "../../../generated/prisma-business/client.js";
import {
  setRequestCorrelationDbKey,
  setRequestCorrelationTenant,
} from "../../application/request-context.store.js";
import { ForbiddenDomainError } from "../../domain/domain-error.js";
import { MetricsRegistryService } from "../observability/metrics-registry.service.js";
import { formatStructuredLog, redactSensitiveString } from "../observability/structured-logger.js";
import { RedisRateLimitStore } from "../security/redis-rate-limit.store.js";
import { buildPgPoolConfig, instrumentPgPoolForSlowQueries } from "./pg-pool.config.js";
import { PlatformPrismaService } from "./platform-prisma.service.js";

const VALID_DB_KEY_REGEX = /^[a-z][a-z0-9_]{1,63}$/;
const TENANT_ROUTE_CACHE_TTL_MS = 30_000;
const ROUTE_EPOCH_TTL_SECONDS = 120;
const MAX_ROUTE_CACHE_ENTRIES = 2_000;
const DEFAULT_MAX_ACTIVE_POOLS = 32;
const MAX_READINESS_BUSINESS_POOLS = 5;
const DEFAULT_IDLE_POOL_EVICTION_MS = 10 * 60_000;
const ALLOWED_TENANT_STATUSES = new Set(["ACTIVE", "TRIAL", "PAST_DUE"]);

interface CachedTenantRoute {
  readonly dbKey: string;
  readonly routeEpoch: string | null;
  readonly expiresAt: number;
}

interface PooledBusinessClient {
  readonly client: BusinessPrismaClient;
  readonly pool: Pool;
  readonly max: number;
  lastUsedAt: number;
}

/**
 * Resolves a verified tenant's Business Database connection pool using backend-controlled
 * `platform.tenant_databases.db_key` aliases (`BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`).
 *
 * Never constructs database names or connection strings from client-supplied input.
 */
@Injectable()
export class TenantConnectionManager implements OnModuleDestroy {
  private readonly logger = new Logger(TenantConnectionManager.name);
  private readonly tenantRouteCache = new Map<string, CachedTenantRoute>();
  private readonly clientPoolsByKey = new Map<string, PooledBusinessClient>();
  private readonly inflightPoolByKey = new Map<string, Promise<PooledBusinessClient>>();

  private readonly envPrefix: string;

  constructor(
    private readonly platformPrisma: PlatformPrismaService,
    private readonly configService: ConfigService,
    @Optional() private readonly metricsRegistry?: MetricsRegistryService,
    @Optional() private readonly redisStore?: RedisRateLimitStore,
  ) {
    const rawEnv =
      configService && typeof configService.get === "function"
        ? (configService.get<string>("NODE_ENV") ?? "development")
        : "development";
    this.envPrefix = rawEnv.trim().toLowerCase() || "development";
  }

  private routeEpochKey(tenantId: string): string {
    return `erp:v1:${this.envPrefix}:route-epoch:t:${tenantId}`;
  }

  private async readRouteEpoch(tenantId: string): Promise<string | null> {
    if (!this.redisStore?.isConfigured()) {
      return null;
    }
    try {
      return await this.redisStore.get(this.routeEpochKey(tenantId));
    } catch {
      return null;
    }
  }

  resolveBusinessDbUrl(dbKey: string): string {
    if (!VALID_DB_KEY_REGEX.test(dbKey)) {
      throw new ForbiddenDomainError("Invalid tenant database key.", "INVALID_TENANT_DB_KEY");
    }

    const envKey = `BUSINESS_DB_URL_${dbKey.toUpperCase()}`;
    const url = this.configService.get<string>(envKey)?.trim();
    if (!url) {
      this.logger.error(
        `Business database URL environment variable "${envKey}" for alias "${dbKey}" is not configured.`,
      );
      throw new ServiceUnavailableException({
        code: "TENANT_DATABASE_UNAVAILABLE",
        message: "Tenant business database is temporarily unavailable.",
      });
    }

    return url;
  }

  async getBusinessClientForTenant(tenantId: string): Promise<BusinessPrismaClient> {
    const now = Date.now();
    const cached = this.tenantRouteCache.get(tenantId);
    const liveEpoch = await this.readRouteEpoch(tenantId);
    let dbKey: string;

    if (cached && cached.expiresAt > now && cached.routeEpoch === liveEpoch) {
      dbKey = cached.dbKey;
      // Refresh LRU insertion order
      this.tenantRouteCache.delete(tenantId);
      this.tenantRouteCache.set(tenantId, cached);
    } else {
      const tenant = await this.platformPrisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          status: true,
          isArchivedWorkspace: true,
          database: {
            select: {
              dbKey: true,
              status: true,
            },
          },
        },
      });

      if (!tenant) {
        this.tenantRouteCache.delete(tenantId);
        throw new ForbiddenDomainError(
          "Tenant workspace is missing or inactive.",
          "TENANT_INACTIVE",
        );
      }

      if (tenant.isArchivedWorkspace) {
        this.tenantRouteCache.delete(tenantId);
        throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
      }

      if (tenant.status === "SUSPENDED") {
        this.tenantRouteCache.delete(tenantId);
        throw new ForbiddenDomainError("Tenant account is suspended.", "TENANT_SUSPENDED");
      }

      if (!ALLOWED_TENANT_STATUSES.has(tenant.status)) {
        this.tenantRouteCache.delete(tenantId);
        throw new ForbiddenDomainError(
          "Tenant workspace is missing or inactive.",
          "TENANT_INACTIVE",
        );
      }

      if (!tenant.database || tenant.database.status !== "ACTIVE") {
        this.tenantRouteCache.delete(tenantId);
        throw new ForbiddenDomainError(
          "Tenant business database is unavailable.",
          "TENANT_DATABASE_UNAVAILABLE",
        );
      }

      dbKey = tenant.database.dbKey;
      this.setTenantRouteCache(tenantId, {
        dbKey,
        routeEpoch: liveEpoch,
        expiresAt: now + TENANT_ROUTE_CACHE_TTL_MS,
      });
    }

    setRequestCorrelationTenant(tenantId);
    setRequestCorrelationDbKey(dbKey);

    const pooled = await this.getOrCreatePoolForDbKey(dbKey);
    return pooled.client;
  }

  async getBusinessClientByDbKey(dbKey: string): Promise<BusinessPrismaClient> {
    const pooled = await this.getOrCreatePoolForDbKey(dbKey);
    return pooled.client;
  }

  invalidateTenant(tenantId: string): void {
    this.tenantRouteCache.delete(tenantId);
    if (this.redisStore?.isConfigured()) {
      const epoch = `${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
      void this.redisStore
        .setEx(this.routeEpochKey(tenantId), ROUTE_EPOCH_TTL_SECONDS, epoch)
        .catch(() => undefined);
    }
  }

  async checkReadiness(): Promise<boolean> {
    const defaultDbKey = this.getDefaultDbKey();
    // Bounded probe set: always probe the default Business DB plus at most
    // (MAX_READINESS_BUSINESS_POOLS - 1) most-recently-used warm pools.
    // Never enumerate all rows in `platform.tenant_databases` on health checks.
    const recentWarmKeys = [...this.clientPoolsByKey.keys()].reverse();
    const keysToCheck: string[] = [defaultDbKey];
    for (const key of recentWarmKeys) {
      if (keysToCheck.length >= MAX_READINESS_BUSINESS_POOLS) {
        break;
      }
      if (!keysToCheck.includes(key)) {
        keysToCheck.push(key);
      }
    }

    const probeResults = await Promise.all(
      keysToCheck.map(async (dbKey): Promise<boolean> => {
        try {
          const client = await this.getBusinessClientByDbKey(dbKey);
          await client.$queryRaw`SELECT 1`;
          try {
            this.metricsRegistry?.recordBusinessDbAvailability(dbKey, true);
          } catch {
            // Isolate telemetry failure.
          }
          return true;
        } catch (error) {
          try {
            this.metricsRegistry?.recordBusinessDbAvailability(dbKey, false);
            this.metricsRegistry?.recordDbConnectionError();
          } catch {
            // Isolate telemetry failure.
          }
          const reason =
            error instanceof Error
              ? `${error.name}: ${redactSensitiveString(error.message)}`
              : "UnknownError";
          this.logger.warn(
            formatStructuredLog({
              severity: "WARN",
              event: "BUSINESS_DB_READINESS_FAILED",
              dbKey,
              fields: {
                message: `Business PostgreSQL readiness check failed [dbKey=${dbKey}]`,
                reason,
              },
            }),
          );
          return false;
        }
      }),
    );

    return probeResults.every(Boolean);
  }

  getPoolStats(): ReadonlyArray<{
    readonly dbKey: string;
    readonly totalCount: number;
    readonly idleCount: number;
    readonly waitingCount: number;
    readonly max: number;
  }> {
    return [...this.clientPoolsByKey.entries()].map(([dbKey, entry]) => ({
      dbKey,
      totalCount: entry.pool.totalCount,
      idleCount: entry.pool.idleCount,
      waitingCount: entry.pool.waitingCount,
      max: entry.max,
    }));
  }

  async onModuleDestroy(): Promise<void> {
    for (const [dbKey, entry] of this.clientPoolsByKey.entries()) {
      await entry.client.$disconnect();
      await entry.pool.end();
      this.logger.log(`Disconnected Business PostgreSQL pool for alias "${dbKey}".`);
    }
    this.clientPoolsByKey.clear();
    this.tenantRouteCache.clear();
  }

  getDefaultDbKey(): string {
    return (this.configService.get<string>("DEFAULT_BUSINESS_DB_KEY") ?? "duwunstar")
      .trim()
      .toLowerCase();
  }

  /**
   * Lists server-side configured Business DB shard aliases (`BUSINESS_DB_URL_<KEY>`)
   * without exposing connection strings or credentials.
   */
  listConfiguredBusinessDbKeys(): ReadonlyArray<{
    readonly dbKey: string;
    readonly isDefault: boolean;
  }> {
    const defaultDbKey = this.getDefaultDbKey();
    const keys = new Set<string>();

    for (const [envKey, rawVal] of Object.entries(process.env)) {
      if (!envKey.startsWith("BUSINESS_DB_URL_") || !rawVal || rawVal.trim().length === 0) {
        continue;
      }
      const candidate = envKey.slice("BUSINESS_DB_URL_".length).toLowerCase();
      if (VALID_DB_KEY_REGEX.test(candidate)) {
        keys.add(candidate);
      }
    }

    if (VALID_DB_KEY_REGEX.test(defaultDbKey)) {
      const defaultConfigured = this.configService
        .get<string>(`BUSINESS_DB_URL_${defaultDbKey.toUpperCase()}`)
        ?.trim();
      if (defaultConfigured) {
        keys.add(defaultDbKey);
      }
    }

    return [...keys]
      .sort((a, b) => {
        if (a === defaultDbKey) return -1;
        if (b === defaultDbKey) return 1;
        return a.localeCompare(b);
      })
      .map((dbKey) => ({
        dbKey,
        isDefault: dbKey === defaultDbKey,
      }));
  }

  private setTenantRouteCache(tenantId: string, entry: CachedTenantRoute): void {
    const now = Date.now();
    this.tenantRouteCache.delete(tenantId);
    if (this.tenantRouteCache.size >= MAX_ROUTE_CACHE_ENTRIES) {
      for (const [k, v] of this.tenantRouteCache.entries()) {
        if (now >= v.expiresAt) {
          this.tenantRouteCache.delete(k);
        }
      }
      while (this.tenantRouteCache.size >= MAX_ROUTE_CACHE_ENTRIES) {
        const oldest = this.tenantRouteCache.keys().next().value;
        if (!oldest) {
          break;
        }
        this.tenantRouteCache.delete(oldest);
      }
    }
    this.tenantRouteCache.set(tenantId, entry);
  }

  private evictIdlePoolsIfNeeded(now: number): void {
    const defaultDbKey = this.getDefaultDbKey();
    const rawMaxPools = Number(this.configService.get<string>("MAX_ACTIVE_TENANT_POOLS"));
    const maxActivePools =
      Number.isFinite(rawMaxPools) && rawMaxPools > 0
        ? Math.floor(rawMaxPools)
        : DEFAULT_MAX_ACTIVE_POOLS;

    for (const [key, entry] of this.clientPoolsByKey.entries()) {
      if (key === defaultDbKey) {
        continue;
      }
      const isIdleExpired = now - entry.lastUsedAt >= DEFAULT_IDLE_POOL_EVICTION_MS;
      const isOverCap = this.clientPoolsByKey.size > maxActivePools;
      if (
        (isIdleExpired || isOverCap) &&
        entry.pool.waitingCount === 0 &&
        entry.pool.totalCount === entry.pool.idleCount
      ) {
        this.clientPoolsByKey.delete(key);
        void entry.client
          .$disconnect()
          .then(() => entry.pool.end())
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : "UnknownError";
            this.logger.warn(`Failed closing evicted idle Business pool "${key}": ${msg}`);
          });
      }
    }
  }

  private async getOrCreatePoolForDbKey(dbKey: string): Promise<PooledBusinessClient> {
    const now = Date.now();
    const existing = this.clientPoolsByKey.get(dbKey);
    if (existing) {
      existing.lastUsedAt = now;
      // Refresh LRU insertion order
      this.clientPoolsByKey.delete(dbKey);
      this.clientPoolsByKey.set(dbKey, existing);
      this.evictIdlePoolsIfNeeded(now);
      return existing;
    }

    const inflight = this.inflightPoolByKey.get(dbKey);
    if (inflight) {
      return inflight;
    }

    const creation = (async (): Promise<PooledBusinessClient> => {
      const connectionString = this.resolveBusinessDbUrl(dbKey);
      const poolConfig = buildPgPoolConfig({
        connectionString,
        configuredMax:
          this.configService.get<string>("BUSINESS_DB_POOL_MAX") ??
          this.configService.get<string>("DB_POOL_MAX"),
        configuredConnectionTimeoutMs: this.configService.get<string>(
          "DB_POOL_CONNECTION_TIMEOUT_MS",
        ),
        configuredIdleTimeoutMs: this.configService.get<string>("DB_POOL_IDLE_TIMEOUT_MS"),
        defaultMax: 20,
      });
      const pool = new Pool(poolConfig);
      instrumentPgPoolForSlowQueries(pool, `business:${dbKey}`, this.logger, this.metricsRegistry);
      const adapter = new PrismaPg(pool);
      const client = new BusinessPrismaClient({ adapter });
      await client.$connect();

      const createdAt = Date.now();
      const entry: PooledBusinessClient = {
        client,
        pool,
        max: poolConfig.max ?? 20,
        lastUsedAt: createdAt,
      };
      this.clientPoolsByKey.set(dbKey, entry);
      this.evictIdlePoolsIfNeeded(createdAt);
      return entry;
    })();

    this.inflightPoolByKey.set(dbKey, creation);
    try {
      return await creation;
    } finally {
      this.inflightPoolByKey.delete(dbKey);
    }
  }
}
