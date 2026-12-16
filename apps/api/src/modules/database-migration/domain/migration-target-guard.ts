import {
  isProductionLikeDatabaseName,
  parseDatabaseTargetUrl,
  type ParsedDatabaseTarget,
} from "../../../common/infrastructure/config/database-target-guard.js";
import {
  MigrationOrchestrationError,
  normalizeMigrationEnvironment,
  type MigrationDatabaseDomain,
  type MigrationEnvironment,
} from "./migration.types.js";

const VALID_DB_KEY_REGEX = /^[a-z][a-z0-9_]{1,63}$/;
const TEST_DB_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*_test(?:_[a-z0-9_-]+)?$/i;
const DEV_DB_TOKEN = /(^|[_-])dev($|[_-])|dev$/i;
const UAT_DB_TOKEN = /(^|[_-])uat($|[_-])|uat$/i;
const PREVIEW_DB_TOKEN = /(^|[_-])(preview|staging)($|[_-])|(preview|staging)$/i;
const PROD_DB_TOKEN = /(^|[_-])(prod|production)($|[_-])|(prod|production)$/i;

export interface MigrationTargetGuardOptions {
  readonly environment: MigrationEnvironment;
  readonly domain: MigrationDatabaseDomain;
  readonly envVarName: string;
  readonly nodeEnv?: string;
  readonly allowProductionMigration?: boolean;
}

export interface ResolvedMigrationConnection {
  readonly envVarName: string;
  readonly rawUrl: string;
  readonly target: ParsedDatabaseTarget;
}

export function validateMigrationDbKey(dbKey: string): string {
  const normalized = dbKey.trim().toLowerCase();
  if (!VALID_DB_KEY_REGEX.test(normalized)) {
    throw new MigrationOrchestrationError(
      "MIGRATION_INVALID_DB_KEY",
      `Invalid Business database db_key "${dbKey}". Must match /^[a-z][a-z0-9_]{1,63}$/.`,
    );
  }
  return normalized;
}

export function assertMigrationEnvironmentAllowed(input: {
  readonly rawEnvironment: string | undefined;
  readonly nodeEnv?: string;
  readonly allowProductionMigration?: boolean;
}): MigrationEnvironment {
  const env = normalizeMigrationEnvironment(input.rawEnvironment);
  if (env === "production") {
    if (!input.allowProductionMigration) {
      throw new MigrationOrchestrationError(
        "MIGRATION_PRODUCTION_APPROVAL_REQUIRED",
        "Refusing Production migration without explicit owner approval (allowProductionMigration=true).",
      );
    }
    const normalizedNodeEnv = (input.nodeEnv ?? "").trim().toLowerCase();
    if (normalizedNodeEnv !== "production") {
      throw new MigrationOrchestrationError(
        "MIGRATION_PRODUCTION_APPROVAL_REQUIRED",
        `Refusing Production migration when NODE_ENV="${normalizedNodeEnv || "<unset>"}". Production migrations require NODE_ENV="production".`,
      );
    }
  }
  return env;
}

/**
 * Fail-closed validation for direct migration URLs:
 * - Blocks pooled `-pooler.` / `pgbouncer=true` endpoints
 * - Strictly requires `retail_erp_migrator` role (rejects `retail_erp_app`, `neondb_owner`, `postgres`, etc.)
 * - Enforces Platform vs. Business schema parity
 * - Enforces strict environment <-> database name isolation
 * - Rejects Production DB targets unless explicitly approved
 */
export function assertSafeMigrationConnectionUrl(
  rawUrl: string | undefined,
  options: MigrationTargetGuardOptions,
): ParsedDatabaseTarget {
  const env = assertMigrationEnvironmentAllowed({
    rawEnvironment: options.environment,
    nodeEnv: options.nodeEnv,
    allowProductionMigration: options.allowProductionMigration,
  });

  let target: ParsedDatabaseTarget;
  try {
    target = parseDatabaseTargetUrl(rawUrl, options.envVarName);
  } catch (error) {
    throw new MigrationOrchestrationError(
      "MIGRATION_MISSING_DB_URL",
      error instanceof Error ? error.message : String(error),
    );
  }

  if (target.isPoolerHost) {
    throw new MigrationOrchestrationError(
      "MIGRATION_POOLED_ENDPOINT_FORBIDDEN",
      `Refusing migration over pooled PgBouncer endpoint (${options.envVarName} -> ${target.safeTargetLabel}). Migrations require a direct unpooled endpoint.`,
    );
  }

  if (target.username !== "retail_erp_migrator") {
    throw new MigrationOrchestrationError(
      "MIGRATION_FORBIDDEN_ROLE",
      `Refusing migration as role "${target.username || "<empty>"}" on ${options.envVarName} (${target.safeTargetLabel}). Migrations must connect exclusively as retail_erp_migrator (never runtime retail_erp_app or admin roles).`,
    );
  }

  const dbLower = target.databaseName.toLowerCase();
  if (options.domain === "platform" && !dbLower.includes("platform")) {
    throw new MigrationOrchestrationError(
      "MIGRATION_SCHEMA_DATABASE_MISMATCH",
      `Refusing Platform migration: ${options.envVarName} (${target.safeTargetLabel}) must target a Platform database.`,
    );
  }
  if (options.domain === "business" && dbLower.includes("platform")) {
    throw new MigrationOrchestrationError(
      "MIGRATION_SCHEMA_DATABASE_MISMATCH",
      `Refusing Business migration: ${options.envVarName} (${target.safeTargetLabel}) must target a Business database, not a Platform database.`,
    );
  }

  const isProdNamed =
    PROD_DB_TOKEN.test(target.databaseName) || isProductionLikeDatabaseName(target.databaseName);

  if (isProdNamed && !options.allowProductionMigration) {
    throw new MigrationOrchestrationError(
      "MIGRATION_PRODUCTION_FORBIDDEN",
      `Refusing migration targeting Production-named database (${options.envVarName} -> ${target.safeTargetLabel}) in "${env}" environment.`,
    );
  }

  if (env === "test") {
    if (target.isNeonHost || !target.isLocalHost) {
      throw new MigrationOrchestrationError(
        "MIGRATION_TARGET_ENV_MISMATCH",
        `Refusing test migration against remote/Neon host (${options.envVarName} -> ${target.safeTargetLabel}). Test migrations must target localhost or 127.0.0.1.`,
      );
    }
    if (!TEST_DB_NAME_PATTERN.test(target.databaseName)) {
      throw new MigrationOrchestrationError(
        "MIGRATION_TARGET_ENV_MISMATCH",
        `Refusing test migration against non-_test database (${options.envVarName} -> ${target.safeTargetLabel}).`,
      );
    }
    return target;
  }

  if (env === "dev") {
    if (
      !DEV_DB_TOKEN.test(target.databaseName) ||
      UAT_DB_TOKEN.test(target.databaseName) ||
      TEST_DB_NAME_PATTERN.test(target.databaseName)
    ) {
      throw new MigrationOrchestrationError(
        "MIGRATION_TARGET_ENV_MISMATCH",
        `Refusing dev migration against non-DEV database (${options.envVarName} -> ${target.safeTargetLabel}).`,
      );
    }
    return target;
  }

  if (env === "uat") {
    if (
      (!UAT_DB_TOKEN.test(target.databaseName) && !PREVIEW_DB_TOKEN.test(target.databaseName)) ||
      DEV_DB_TOKEN.test(target.databaseName) ||
      TEST_DB_NAME_PATTERN.test(target.databaseName)
    ) {
      throw new MigrationOrchestrationError(
        "MIGRATION_TARGET_ENV_MISMATCH",
        `Refusing uat migration against non-UAT database (${options.envVarName} -> ${target.safeTargetLabel}).`,
      );
    }
    return target;
  }

  // production (only reachable when allowProductionMigration === true && NODE_ENV === "production")
  if (!isProdNamed) {
    throw new MigrationOrchestrationError(
      "MIGRATION_TARGET_ENV_MISMATCH",
      `Refusing production migration against non-production database (${options.envVarName} -> ${target.safeTargetLabel}).`,
    );
  }
  return target;
}

export function resolvePlatformMigrationConnection(
  env: Readonly<Record<string, string | undefined>>,
  environment: MigrationEnvironment,
  allowProductionMigration = false,
): ResolvedMigrationConnection {
  const envVarName = "PLATFORM_DIRECT_DATABASE_URL";
  const rawUrl = (env[envVarName] ?? "").trim();
  if (rawUrl.length === 0) {
    throw new MigrationOrchestrationError(
      "MIGRATION_MISSING_DB_URL",
      `Missing required Platform migration connection variable ${envVarName}.`,
    );
  }
  const target = assertSafeMigrationConnectionUrl(rawUrl, {
    environment,
    domain: "platform",
    envVarName,
    nodeEnv: env["NODE_ENV"],
    allowProductionMigration,
  });
  return { envVarName, rawUrl, target };
}

/**
 * Resolves a Business DB direct migration URL strictly from validated `db_key`:
 *   1. `BUSINESS_DIRECT_DB_URL_<UPPER_SNAKE_DB_KEY>` (canonical multi-DB key)
 *   2. Falls back to `BUSINESS_DIRECT_DATABASE_URL` ONLY for the default db_key
 *      (`DEFAULT_BUSINESS_DB_KEY`, default `duwunstar`) for backward compatibility.
 * Never accepts arbitrary CLI URLs.
 */
export function resolveBusinessMigrationConnection(
  env: Readonly<Record<string, string | undefined>>,
  dbKey: string,
  expectedDatabaseName: string,
  environment: MigrationEnvironment,
  allowProductionMigration = false,
): ResolvedMigrationConnection {
  const normalizedKey = validateMigrationDbKey(dbKey);
  const perKeyEnvVar = `BUSINESS_DIRECT_DB_URL_${normalizedKey.toUpperCase()}`;
  const defaultKey = (env["DEFAULT_BUSINESS_DB_KEY"] ?? "duwunstar").trim().toLowerCase();

  let envVarName = perKeyEnvVar;
  let rawUrl = (env[perKeyEnvVar] ?? "").trim();

  if (rawUrl.length === 0 && normalizedKey === defaultKey) {
    envVarName = "BUSINESS_DIRECT_DATABASE_URL";
    rawUrl = (env[envVarName] ?? "").trim();
  }

  if (rawUrl.length === 0) {
    throw new MigrationOrchestrationError(
      "MIGRATION_MISSING_DB_URL",
      `Registered eligible Business DB "${normalizedKey}" (database_name="${expectedDatabaseName}") has no configured direct migration URL (${perKeyEnvVar}).`,
    );
  }

  const target = assertSafeMigrationConnectionUrl(rawUrl, {
    environment,
    domain: "business",
    envVarName,
    nodeEnv: env["NODE_ENV"],
    allowProductionMigration,
  });

  if (
    expectedDatabaseName.trim().length > 0 &&
    target.databaseName.toLowerCase() !== expectedDatabaseName.trim().toLowerCase()
  ) {
    throw new MigrationOrchestrationError(
      "MIGRATION_REGISTRY_CONFLICT",
      `Registry mismatch for db_key "${normalizedKey}": platform.tenant_databases expects database "${expectedDatabaseName}", but ${envVarName} targets "${target.databaseName}".`,
    );
  }

  return { envVarName, rawUrl, target };
}
