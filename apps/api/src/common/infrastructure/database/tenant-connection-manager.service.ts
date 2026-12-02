import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient as BusinessPrismaClient } from "../../../generated/prisma-business/client.js";
import { ForbiddenDomainError } from "../../domain/domain-error.js";
import { buildPgPoolConfig } from "./pg-pool.config.js";
import { PlatformPrismaService } from "./platform-prisma.service.js";

const VALID_DB_KEY_REGEX = /^[a-z][a-z0-9_]{1,63}$/;
const TENANT_ROUTE_CACHE_TTL_MS = 30_000;

interface CachedTenantRoute {
  readonly dbKey: string;
  readonly expiresAt: number;
}

interface PooledBusinessClient {
  readonly client: BusinessPrismaClient;
  readonly pool: Pool;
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

  constructor(
    private readonly platformPrisma: PlatformPrismaService,
    private readonly configService: ConfigService,
  ) {}

  resolveBusinessDbUrl(dbKey: string): string {
    if (!VALID_DB_KEY_REGEX.test(dbKey)) {
      throw new ForbiddenDomainError("Invalid tenant database key.", "INVALID_TENANT_DB_KEY");
    }

    const envKey = `BUSINESS_DB_URL_${dbKey.toUpperCase()}`;
    const url = this.configService.get<string>(envKey)?.trim();
    if (!url) {
      throw new ServiceUnavailableException({
        code: "TENANT_DATABASE_NOT_CONFIGURED",
        message: `Business database configuration for alias "${dbKey}" is unavailable.`,
      });
    }

    return url;
  }

  async getBusinessClientForTenant(tenantId: string): Promise<BusinessPrismaClient> {
    const now = Date.now();
    const cached = this.tenantRouteCache.get(tenantId);
    let dbKey: string;

    if (cached && cached.expiresAt > now) {
      dbKey = cached.dbKey;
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

      if (
        !tenant ||
        tenant.isArchivedWorkspace ||
        (tenant.status !== "ACTIVE" && tenant.status !== "TRIAL")
      ) {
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
      this.tenantRouteCache.set(tenantId, {
        dbKey,
        expiresAt: now + TENANT_ROUTE_CACHE_TTL_MS,
      });
    }

    const pooled = await this.getOrCreatePoolForDbKey(dbKey);
    return pooled.client;
  }

  async getBusinessClientByDbKey(dbKey: string): Promise<BusinessPrismaClient> {
    const pooled = await this.getOrCreatePoolForDbKey(dbKey);
    return pooled.client;
  }

  invalidateTenant(tenantId: string): void {
    this.tenantRouteCache.delete(tenantId);
  }

  async checkReadiness(): Promise<boolean> {
    const defaultDbKey = (this.configService.get<string>("DEFAULT_BUSINESS_DB_KEY") ?? "duwunstar")
      .trim()
      .toLowerCase();

    try {
      const client = await this.getBusinessClientByDbKey(defaultDbKey);
      await client.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  getPoolStats(): ReadonlyArray<{
    readonly dbKey: string;
    readonly totalCount: number;
    readonly idleCount: number;
    readonly waitingCount: number;
  }> {
    return [...this.clientPoolsByKey.entries()].map(([dbKey, entry]) => ({
      dbKey,
      totalCount: entry.pool.totalCount,
      idleCount: entry.pool.idleCount,
      waitingCount: entry.pool.waitingCount,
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

  private async getOrCreatePoolForDbKey(dbKey: string): Promise<PooledBusinessClient> {
    const existing = this.clientPoolsByKey.get(dbKey);
    if (existing) {
      return existing;
    }

    const inflight = this.inflightPoolByKey.get(dbKey);
    if (inflight) {
      return inflight;
    }

    const creation = (async (): Promise<PooledBusinessClient> => {
      const connectionString = this.resolveBusinessDbUrl(dbKey);
      const pool = new Pool(
        buildPgPoolConfig({
          connectionString,
          configuredMax:
            this.configService.get<string>("BUSINESS_DB_POOL_MAX") ??
            this.configService.get<string>("DB_POOL_MAX"),
          defaultMax: 20,
        }),
      );
      const adapter = new PrismaPg(pool);
      const client = new BusinessPrismaClient({ adapter });
      await client.$connect();

      const entry: PooledBusinessClient = { client, pool };
      this.clientPoolsByKey.set(dbKey, entry);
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
