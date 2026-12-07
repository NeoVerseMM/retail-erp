import {
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient as PlatformPrismaClient } from "../../../generated/prisma-platform/client.js";
import { MetricsRegistryService } from "../observability/metrics-registry.service.js";
import { buildPgPoolConfig, instrumentPgPoolForSlowQueries } from "./pg-pool.config.js";

/**
 * Runtime Prisma client bound strictly to `PLATFORM_DATABASE_URL` (`retail_erp_app`).
 * Never falls back to `PLATFORM_DIRECT_DATABASE_URL` (`retail_erp_migrator`).
 */
@Injectable()
export class PlatformPrismaService
  extends PlatformPrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PlatformPrismaService.name);
  private readonly pgPool: Pool;
  private readonly maxPoolSize: number;

  constructor(configService: ConfigService, @Optional() metricsRegistry?: MetricsRegistryService) {
    const databaseUrl = configService.get<string>("PLATFORM_DATABASE_URL")?.trim();
    if (!databaseUrl) {
      throw new Error(
        "PLATFORM_DATABASE_URL must be configured for PlatformPrismaService (retail_erp_app role).",
      );
    }

    const poolConfig = buildPgPoolConfig({
      connectionString: databaseUrl,
      configuredMax:
        configService.get<string>("PLATFORM_DB_POOL_MAX") ??
        configService.get<string>("DB_POOL_MAX"),
      configuredConnectionTimeoutMs: configService.get<string>("DB_POOL_CONNECTION_TIMEOUT_MS"),
      configuredIdleTimeoutMs: configService.get<string>("DB_POOL_IDLE_TIMEOUT_MS"),
      defaultMax: 15,
    });
    const pool = new Pool(poolConfig);
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pgPool = pool;
    this.maxPoolSize = poolConfig.max ?? 15;
    instrumentPgPoolForSlowQueries(pool, "platform", this.logger, metricsRegistry);
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pgPool.end();
    this.logger.log("Disconnected Platform PostgreSQL pool cleanly.");
  }

  async checkReadiness(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      const reason =
        error instanceof Error
          ? `${error.name}: ${error.message.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")}`
          : "UnknownError";
      this.logger.warn(`Platform PostgreSQL readiness check failed [reason=${reason}].`);
      return false;
    }
  }

  getPoolStats(): {
    readonly totalCount: number;
    readonly idleCount: number;
    readonly waitingCount: number;
    readonly max: number;
  } {
    return {
      totalCount: this.pgPool.totalCount,
      idleCount: this.pgPool.idleCount,
      waitingCount: this.pgPool.waitingCount,
      max: this.maxPoolSize,
    };
  }
}
