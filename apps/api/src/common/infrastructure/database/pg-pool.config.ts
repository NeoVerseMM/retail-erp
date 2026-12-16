import type { Logger } from "@nestjs/common";
import type { Pool, PoolClient, PoolConfig } from "pg";
import { requestCorrelationStorage } from "../../application/request-context.store.js";
import type { MetricsRegistryService } from "../observability/metrics-registry.service.js";
import { formatStructuredLog, redactSensitiveString } from "../observability/structured-logger.js";

export interface BuildPgPoolConfigInput {
  connectionString: string;
  configuredMax?: string;
  configuredConnectionTimeoutMs?: string;
  configuredIdleTimeoutMs?: string;
  configuredIdleInTxSessionTimeoutMs?: string;
  options?: string;
  defaultMax: number;
  isServerless?: boolean;
}

const SERVERLESS_DEFAULT_MAX_POOL_SIZE = 5;
const SERVERLESS_IDLE_TIMEOUT_MS = 10_000;
const NON_SERVERLESS_IDLE_TIMEOUT_MS = 30_000;
const SERVERLESS_CONNECTION_TIMEOUT_MS = 5_000;
const NON_SERVERLESS_CONNECTION_TIMEOUT_MS = 8_000;
const DEFAULT_IDLE_IN_TX_SESSION_TIMEOUT_MS = 30_000;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

/**
 * Returns true when the PostgreSQL URL targets PgBouncer / Neon's `-pooler` endpoint,
 * which rejects startup `options` parameters such as `-c timezone=UTC`.
 */
export function isPooledPostgresUrl(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    if (parsed.hostname.toLowerCase().includes("-pooler.")) {
      return true;
    }
    return parsed.searchParams.get("pgbouncer")?.toLowerCase() === "true";
  } catch {
    return /(-pooler\.|[?&]pgbouncer=true)/i.test(connectionString);
  }
}

/**
 * Builds a `pg.Pool` configuration that is safe for both direct PostgreSQL connections
 * and Neon/PgBouncer pooled serverless environments (e.g. Vercel Fluid Compute).
 */
export function buildPgPoolConfig(input: BuildPgPoolConfigInput): PoolConfig {
  const isServerless =
    input.isServerless ??
    (process.env["VERCEL"] === "1" || Boolean(process.env["AWS_LAMBDA_FUNCTION_NAME"]));

  const fallbackMax = isServerless
    ? Math.min(input.defaultMax, SERVERLESS_DEFAULT_MAX_POOL_SIZE)
    : input.defaultMax;

  const max = parsePositiveInt(input.configuredMax, fallbackMax);

  const connectionTimeoutMillis = parsePositiveInt(
    input.configuredConnectionTimeoutMs ?? process.env["DB_POOL_CONNECTION_TIMEOUT_MS"],
    isServerless ? SERVERLESS_CONNECTION_TIMEOUT_MS : NON_SERVERLESS_CONNECTION_TIMEOUT_MS,
  );

  const idleTimeoutMillis = parsePositiveInt(
    input.configuredIdleTimeoutMs ?? process.env["DB_POOL_IDLE_TIMEOUT_MS"],
    isServerless ? SERVERLESS_IDLE_TIMEOUT_MS : NON_SERVERLESS_IDLE_TIMEOUT_MS,
  );

  const poolConfig: PoolConfig = {
    connectionString: input.connectionString,
    max,
    connectionTimeoutMillis,
    idleTimeoutMillis,
  };

  if (isServerless) {
    poolConfig.allowExitOnIdle = true;
  }

  // @prisma/adapter-pg strips non-UTC TIMESTAMPTZ offsets when deserializing into JS Date;
  // direct PostgreSQL sessions pin UTC and idle_in_transaction_session_timeout via startup options,
  // whereas pooled endpoints must rely on role-level `ALTER ROLE ... SET ...`.
  if (input.options !== undefined) {
    poolConfig.options = input.options;
  } else if (!isPooledPostgresUrl(input.connectionString)) {
    const idleInTxMs = parsePositiveInt(
      input.configuredIdleInTxSessionTimeoutMs ?? process.env["DB_IDLE_IN_TX_SESSION_TIMEOUT_MS"],
      DEFAULT_IDLE_IN_TX_SESSION_TIMEOUT_MS,
    );
    poolConfig.options = `-c timezone=UTC -c idle_in_transaction_session_timeout=${idleInTxMs}`;
  }

  return poolConfig;
}

const instrumentedClients = new WeakSet<object>();
const instrumentedPools = new WeakSet<object>();

const POOL_ACQUISITION_TIMEOUT_PATTERN =
  /(timeout exceeded when trying to connect|connection timeout|timed out)/i;

function resolveSlowQueryThresholdMs(explicitThresholdMs?: number): number {
  if (explicitThresholdMs !== undefined) {
    return explicitThresholdMs;
  }
  return parsePositiveInt(process.env["DB_SLOW_QUERY_THRESHOLD_MS"], 100);
}

function extractSafeSqlVerb(queryArg: unknown): string {
  const rawText =
    typeof queryArg === "string"
      ? queryArg
      : typeof queryArg === "object" &&
          queryArg !== null &&
          typeof (queryArg as { text?: unknown }).text === "string"
        ? (queryArg as { text: string }).text
        : "";
  const match = /^\s*(?:\/\*[\s\S]*?\*\/\s*)*([A-Za-z_]+)/.exec(rawText);
  return match?.[1]?.toUpperCase() ?? "QUERY";
}

function extractDbKeyFromPoolKey(poolKey: string, correlationDbKey?: string): string {
  if (poolKey === "platform") {
    return "platform";
  }
  if (poolKey.startsWith("business:")) {
    const suffix = poolKey.slice("business:".length).trim();
    if (suffix.length > 0) {
      return suffix;
    }
  }
  return correlationDbKey ?? poolKey;
}

/**
 * Hooks `pg.Pool` client checkouts, query execution, and error events to observe:
 * - Rolling DB query duration & slow queries exceeding `thresholdMs` (`default: 100ms` or `DB_SLOW_QUERY_THRESHOLD_MS`)
 * - Idle client pool errors (`DB_POOL_ERROR`)
 * - Pool connection acquisition timeouts and connect errors
 *
 * Strictly redacts credentials/PII and isolates telemetry errors so monitoring never crashes DB calls.
 */
export function instrumentPgPoolForSlowQueries(
  pool: Pool,
  poolKey: string,
  logger: Logger,
  metricsRegistry?: MetricsRegistryService,
  thresholdMs?: number,
): void {
  if (typeof pool.on !== "function" || instrumentedPools.has(pool)) {
    return;
  }
  instrumentedPools.add(pool);

  const effectiveThresholdMs = resolveSlowQueryThresholdMs(thresholdMs);

  pool.on("error", (err: Error) => {
    try {
      metricsRegistry?.recordDbConnectionError();
      const correlation = requestCorrelationStorage.getStore();
      const dbKey = extractDbKeyFromPoolKey(poolKey, correlation?.dbKey);
      logger.error(
        formatStructuredLog({
          severity: "ERROR",
          event: "DB_POOL_ERROR",
          requestId: correlation?.requestId ?? "system",
          tenantId: correlation?.tenantId ?? null,
          dbKey,
          fields: {
            poolKey,
            errorName: err?.name ?? "Error",
            reason: redactSensitiveString(err?.message ?? "Idle pg.Pool client error"),
          },
        }),
      );
    } catch {
      // Never propagate logging/metrics failures from pool error handlers.
    }
  });

  if (typeof pool.connect === "function") {
    const origConnect = pool.connect.bind(pool) as (...args: unknown[]) => unknown;
    (pool as unknown as { connect: (...args: unknown[]) => unknown }).connect = (
      ...args: unknown[]
    ): unknown => {
      const result = origConnect(...args);
      if (
        result &&
        typeof result === "object" &&
        typeof (result as Promise<unknown>).catch === "function"
      ) {
        return (result as Promise<unknown>).catch((err: unknown) => {
          try {
            const msg = err instanceof Error ? err.message : String(err);
            if (POOL_ACQUISITION_TIMEOUT_PATTERN.test(msg)) {
              metricsRegistry?.recordDbPoolAcquisitionTimeout();
            } else {
              metricsRegistry?.recordDbConnectionError();
            }
          } catch {
            // Isolate telemetry failure.
          }
          throw err;
        });
      }
      return result;
    };
  }

  pool.on("connect", (client: PoolClient) => {
    if (!client || instrumentedClients.has(client)) {
      return;
    }
    instrumentedClients.add(client);

    const origQuery = client.query.bind(client) as (...args: unknown[]) => unknown;
    (client as unknown as { query: (...args: unknown[]) => unknown }).query = (
      ...args: unknown[]
    ): unknown => {
      const startNs = process.hrtime.bigint();
      const correlationAtInvoke = requestCorrelationStorage.getStore();
      const result = origQuery(...args);
      if (
        result &&
        typeof result === "object" &&
        typeof (result as Promise<unknown>).finally === "function"
      ) {
        return (result as Promise<unknown>).finally(() => {
          try {
            const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
            metricsRegistry?.recordDbQueryDuration(durationMs);
            if (durationMs >= effectiveThresholdMs) {
              const correlation = requestCorrelationStorage.getStore() ?? correlationAtInvoke;
              const tenantId = correlation?.tenantId;
              const requestId = correlation?.requestId ?? "system";
              const dbKey = extractDbKeyFromPoolKey(poolKey, correlation?.dbKey);
              metricsRegistry?.recordSlowQuery(tenantId);
              const verb = extractSafeSqlVerb(args[0]);
              logger.warn(
                formatStructuredLog({
                  severity: "WARN",
                  event: "SLOW_DB_QUERY",
                  requestId,
                  tenantId: tenantId ?? null,
                  dbKey,
                  fields: {
                    poolKey,
                    verb,
                    durationMs: Number(durationMs.toFixed(2)),
                    thresholdMs: effectiveThresholdMs,
                  },
                }),
              );
            }
          } catch {
            // Never propagate monitoring failures into active DB queries.
          }
        });
      }
      return result;
    };
  });
}
