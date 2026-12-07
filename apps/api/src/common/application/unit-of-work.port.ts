import type { TenantContext } from "../domain/tenant-context.js";

/**
 * Opaque marker representing an active PostgreSQL interactive transaction
 * whose transaction-local RLS GUCs (`app.current_tenant_id`, `app.actor_type`,
 * `app.current_customer_id`) have been set on that exact database connection.
 */
export interface TenantTransactionToken {
  readonly tenantId: string;
  readonly requestId: string;
}

export interface UnitOfWorkOptions {
  readonly timeoutMs?: number;
  readonly maxWaitMs?: number;
  readonly lockTimeoutMs?: number;
}

export type TenantTransactionOptions = UnitOfWorkOptions;

/**
 * Application boundary port for executing multi-step business operations within
 * a single PostgreSQL interactive transaction bound to transaction-local RLS
 * variables (`set_config(..., true)`).
 */
export interface UnitOfWorkPort {
  runInTenantTransaction<T>(
    context: TenantContext,
    work: (txToken: TenantTransactionToken) => Promise<T>,
    options?: UnitOfWorkOptions,
  ): Promise<T>;
}

/**
 * Separate boundary port for pre-tenant `platform` queries (login, slug lookup,
 * platform admin tenant provisioning) that intentionally operate outside `business` RLS.
 */
export interface PlatformUnitOfWorkPort {
  runInPlatformTransaction<T>(work: () => Promise<T>, options?: UnitOfWorkOptions): Promise<T>;
}

export const UNIT_OF_WORK_PORT = Symbol("UNIT_OF_WORK_PORT");
export const PLATFORM_UNIT_OF_WORK_PORT = Symbol("PLATFORM_UNIT_OF_WORK_PORT");
