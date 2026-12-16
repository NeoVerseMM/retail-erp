import { AsyncLocalStorage } from "node:async_hooks";
import { Injectable, Optional } from "@nestjs/common";
import type { Prisma as BusinessPrisma } from "../../../generated/prisma-business/client.js";
import type { Prisma as PlatformPrisma } from "../../../generated/prisma-platform/client.js";
import {
  requestCorrelationStorage,
  setRequestCorrelationTenant,
} from "../../application/request-context.store.js";
import type {
  PlatformUnitOfWorkPort,
  TenantTransactionOptions,
  TenantTransactionToken,
  UnitOfWorkOptions,
  UnitOfWorkPort,
} from "../../application/unit-of-work.port.js";
import { DomainError } from "../../domain/domain-error.js";
import type { TenantContext } from "../../domain/tenant-context.js";
import { MetricsRegistryService } from "../observability/metrics-registry.service.js";
import { PlatformPrismaService } from "./platform-prisma.service.js";
import { translateDatabaseError } from "./prisma-error-translator.js";
import { TenantConnectionManager } from "./tenant-connection-manager.service.js";

const DEFAULT_TX_TIMEOUT_MS = 20_000;
const DEFAULT_TX_MAX_WAIT_MS = 10_000;
const DEFAULT_TX_LOCK_TIMEOUT_MS = 5_000;

@Injectable()
export class PrismaUnitOfWork implements UnitOfWorkPort, PlatformUnitOfWorkPort {
  private readonly businessTxStorage = new AsyncLocalStorage<BusinessPrisma.TransactionClient>();
  private readonly platformTxStorage = new AsyncLocalStorage<PlatformPrisma.TransactionClient>();

  constructor(
    private readonly platformPrisma: PlatformPrismaService,
    private readonly tenantConnectionManager: TenantConnectionManager,
    @Optional() private readonly metricsRegistry?: MetricsRegistryService,
  ) {}

  private recordTransactionFailureSafely(error: unknown): void {
    // Expected 4xx domain/business-rule rejections are normal application behavior, not DB transaction failures.
    if (error instanceof DomainError && error.statusCode < 500) {
      return;
    }
    try {
      const translated = translateDatabaseError(error);
      if (
        translated &&
        translated.statusCode < 500 &&
        translated.code !== "CONCURRENT_MODIFICATION_CONFLICT"
      ) {
        return;
      }
      this.metricsRegistry?.recordDbTransactionFailure();
      if (translated?.code === "DATABASE_UNAVAILABLE") {
        this.metricsRegistry?.recordDbConnectionError();
      }
    } catch {
      // Never allow telemetry errors to mask the original transaction error.
    }
  }

  /**
   * Executes `work` inside one PostgreSQL interactive transaction on the tenant's
   * resolved Business Database, bound to transaction-local RLS GUCs (`is_local = true`)
   * plus bounded `lock_timeout` and `statement_timeout`.
   */
  async runInTenantTransaction<T>(
    context: TenantContext,
    work: (txToken: TenantTransactionToken) => Promise<T>,
    options?: TenantTransactionOptions,
  ): Promise<T> {
    const customerId = context.actorType === "CUSTOMER" ? context.customerId : "";
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TX_TIMEOUT_MS;
    const maxWaitMs = options?.maxWaitMs ?? DEFAULT_TX_MAX_WAIT_MS;
    const lockTimeoutMs = options?.lockTimeoutMs ?? DEFAULT_TX_LOCK_TIMEOUT_MS;
    const lockTimeoutSetting = `${Math.max(1, Math.floor(lockTimeoutMs))}ms`;
    const statementTimeoutSetting = `${Math.max(1, Math.floor(timeoutMs))}ms`;

    const execute = async (): Promise<T> => {
      setRequestCorrelationTenant(context.tenantId);

      const businessClient = await this.tenantConnectionManager.getBusinessClientForTenant(
        context.tenantId,
      );

      try {
        return await businessClient.$transaction(
          async (tx) => {
            await tx.$queryRaw`
              SELECT
                set_config('app.current_tenant_id', ${context.tenantId}, true),
                set_config('app.actor_type', ${context.actorType}, true),
                set_config('app.current_customer_id', ${customerId}, true),
                set_config('lock_timeout', ${lockTimeoutSetting}, true),
                set_config('statement_timeout', ${statementTimeoutSetting}, true)
            `;

            const token: TenantTransactionToken = {
              tenantId: context.tenantId,
              requestId: context.requestId,
            };

            return this.businessTxStorage.run(tx, () => work(token));
          },
          {
            timeout: timeoutMs,
            maxWait: maxWaitMs,
          },
        );
      } catch (error) {
        this.recordTransactionFailureSafely(error);
        throw error;
      }
    };

    if (requestCorrelationStorage.getStore()) {
      return execute();
    }
    return requestCorrelationStorage.run(
      { requestId: context.requestId, tenantId: context.tenantId },
      execute,
    );
  }

  /**
   * Runs `platform` database operations inside an interactive transaction on the
   * separated Platform Database (`duwunstar_platform_*`) with bounded lock and statement timeouts.
   */
  async runInPlatformTransaction<T>(
    work: () => Promise<T>,
    options?: UnitOfWorkOptions,
  ): Promise<T> {
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TX_TIMEOUT_MS;
    const maxWaitMs = options?.maxWaitMs ?? DEFAULT_TX_MAX_WAIT_MS;
    const lockTimeoutMs = options?.lockTimeoutMs ?? DEFAULT_TX_LOCK_TIMEOUT_MS;
    const lockTimeoutSetting = `${Math.max(1, Math.floor(lockTimeoutMs))}ms`;
    const statementTimeoutSetting = `${Math.max(1, Math.floor(timeoutMs))}ms`;

    try {
      return await this.platformPrisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`
            SELECT
              set_config('lock_timeout', ${lockTimeoutSetting}, true),
              set_config('statement_timeout', ${statementTimeoutSetting}, true)
          `;

          return this.platformTxStorage.run(tx, work);
        },
        {
          timeout: timeoutMs,
          maxWait: maxWaitMs,
        },
      );
    } catch (error) {
      this.recordTransactionFailureSafely(error);
      throw error;
    }
  }

  /**
   * Returns the active Business Database interactive transaction client for repositories,
   * failing closed if invoked outside an active `runInTenantTransaction` transaction.
   */
  getActiveTransaction(): BusinessPrisma.TransactionClient {
    const activeTx = this.businessTxStorage.getStore();
    if (!activeTx) {
      throw new Error(
        "Business repository operation attempted outside an active UnitOfWork tenant transaction.",
      );
    }
    return activeTx;
  }

  /**
   * Returns the active Platform Database interactive transaction client, failing closed
   * if invoked outside an active `runInPlatformTransaction` transaction.
   */
  getActivePlatformTransaction(): PlatformPrisma.TransactionClient {
    const activeTx = this.platformTxStorage.getStore();
    if (!activeTx) {
      throw new Error(
        "Platform repository write attempted outside an active PlatformUnitOfWork transaction.",
      );
    }
    return activeTx;
  }

  /**
   * Accessor strictly for Platform Database queries inside `runInPlatformTransaction`
   * or read-only platform lookups.
   */
  getPlatformClient(): PlatformPrisma.TransactionClient | PlatformPrismaService {
    return this.platformTxStorage.getStore() ?? this.platformPrisma;
  }
}
