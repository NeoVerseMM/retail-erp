import type { PoolConfig } from "pg";

export interface BuildPgPoolConfigInput {
  connectionString: string;
  configuredMax?: string;
  defaultMax: number;
  isServerless?: boolean;
}

const SERVERLESS_DEFAULT_MAX_POOL_SIZE = 5;
const SERVERLESS_IDLE_TIMEOUT_MS = 10_000;
const SERVERLESS_CONNECTION_TIMEOUT_MS = 10_000;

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

  const parsedConfiguredMax =
    input.configuredMax !== undefined && input.configuredMax.trim() !== ""
      ? Number(input.configuredMax)
      : Number.NaN;

  const fallbackMax = isServerless
    ? Math.min(input.defaultMax, SERVERLESS_DEFAULT_MAX_POOL_SIZE)
    : input.defaultMax;

  const max =
    Number.isFinite(parsedConfiguredMax) && parsedConfiguredMax > 0
      ? Math.floor(parsedConfiguredMax)
      : fallbackMax;

  const poolConfig: PoolConfig = {
    connectionString: input.connectionString,
    max,
  };

  if (isServerless) {
    poolConfig.idleTimeoutMillis = SERVERLESS_IDLE_TIMEOUT_MS;
    poolConfig.connectionTimeoutMillis = SERVERLESS_CONNECTION_TIMEOUT_MS;
    poolConfig.allowExitOnIdle = true;
  }

  // @prisma/adapter-pg strips non-UTC TIMESTAMPTZ offsets when deserializing into JS Date;
  // direct PostgreSQL sessions pin UTC via startup options, whereas pooled endpoints must
  // rely on role-level `ALTER ROLE ... SET timezone TO 'UTC'`.
  if (!isPooledPostgresUrl(input.connectionString)) {
    poolConfig.options = "-c timezone=UTC";
  }

  return poolConfig;
}
