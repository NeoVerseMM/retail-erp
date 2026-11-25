import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient as PlatformPrismaClient } from "../../../generated/prisma-platform/client.js";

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

  constructor(configService: ConfigService) {
    const databaseUrl = configService.get<string>("PLATFORM_DATABASE_URL")?.trim();
    if (!databaseUrl) {
      throw new Error(
        "PLATFORM_DATABASE_URL must be configured for PlatformPrismaService (retail_erp_app role).",
      );
    }

    const pool = new Pool({
      connectionString: databaseUrl,
      max: Number(
        configService.get<string>("PLATFORM_DB_POOL_MAX") ??
          configService.get<string>("DB_POOL_MAX") ??
          "15",
      ),
      // @prisma/adapter-pg strips non-UTC TIMESTAMPTZ offsets when deserializing into JS Date;
      // pinning the PostgreSQL session timezone to UTC keeps ORM and $queryRaw timestamps exact.
      options: "-c timezone=UTC",
    });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pgPool = pool;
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
    } catch {
      return false;
    }
  }

  getPoolStats(): {
    readonly totalCount: number;
    readonly idleCount: number;
    readonly waitingCount: number;
  } {
    return {
      totalCount: this.pgPool.totalCount,
      idleCount: this.pgPool.idleCount,
      waitingCount: this.pgPool.waitingCount,
    };
  }
}
