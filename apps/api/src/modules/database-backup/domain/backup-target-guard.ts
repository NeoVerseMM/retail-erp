import {
  isProductionLikeDatabaseName,
  parseDatabaseTargetUrl,
  type ParsedDatabaseTarget,
} from "../../../common/infrastructure/config/database-target-guard.js";
import {
  BackupError,
  normalizeBackupEnvironment,
  type BackupDatabaseDomain,
  type BackupEnvironment,
} from "./backup.types.js";

const VALID_DB_KEY_REGEX = /^[a-z][a-z0-9_]{1,63}$/;
const TEST_DB_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*_test$/i;
const DEV_DB_TOKEN = /(^|[_-])dev($|[_-])|dev$/i;
const UAT_DB_TOKEN = /(^|[_-])uat($|[_-])|uat$/i;
const PREVIEW_DB_TOKEN = /(^|[_-])(preview|staging)($|[_-])|(preview|staging)$/i;

export interface ValidateBackupTargetOptions {
  readonly environment: BackupEnvironment;
  readonly domain: BackupDatabaseDomain;
  readonly envVarName: string;
  readonly allowProductionBackup?: boolean;
}

export interface ResolvedBackupConnection {
  readonly envVarName: string;
  readonly rawUrl: string;
  readonly target: ParsedDatabaseTarget;
}

export function validateBackupDbKey(dbKey: string): string {
  const normalized = dbKey.trim().toLowerCase();
  if (!VALID_DB_KEY_REGEX.test(normalized)) {
    throw new BackupError(
      "BACKUP_INVALID_DB_KEY",
      `Invalid Business database db_key "${dbKey}". Must match /^[a-z][a-z0-9_]{1,63}$/.`,
    );
  }
  return normalized;
}

export function assertBackupEnvironmentAllowed(
  rawEnvironment: string | undefined,
  allowProductionBackup = false,
): BackupEnvironment {
  const env = normalizeBackupEnvironment(rawEnvironment);
  if (env === "production" && !allowProductionBackup) {
    throw new BackupError(
      "BACKUP_PRODUCTION_FORBIDDEN",
      "Refusing backup execution against Production without explicit owner approval (allowProductionBackup=true).",
    );
  }
  return env;
}

/**
 * Validates a PostgreSQL URL for backup execution:
 * - Never allows pooled `-pooler.` / `pgbouncer=true` endpoints
 * - Never allows `retail_erp_app` (NOBYPASSRLS runtime role)
 * - Never allows `retail_erp_migrator` for Business DBs (FORCE RLS + NOBYPASSRLS causes partial/failed dumps)
 * - Enforces strict target environment & Platform-vs-Business database parity
 * - Blocks Production database targets unless explicitly approved
 */
export function assertSafeBackupTargetUrl(
  rawUrl: string | undefined,
  options: ValidateBackupTargetOptions,
): ParsedDatabaseTarget {
  const env = assertBackupEnvironmentAllowed(options.environment, options.allowProductionBackup);

  let target: ParsedDatabaseTarget;
  try {
    target = parseDatabaseTargetUrl(rawUrl, options.envVarName);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new BackupError("BACKUP_MISSING_DB_URL", msg);
  }

  if (target.isPoolerHost) {
    throw new BackupError(
      "BACKUP_POOLED_ENDPOINT_FORBIDDEN",
      `Refusing backup over pooled PgBouncer endpoint (${options.envVarName} -> ${target.safeTargetLabel}). Backups require a direct unpooled endpoint.`,
    );
  }

  if (target.username.length === 0) {
    throw new BackupError(
      "BACKUP_FORBIDDEN_ROLE",
      `Refusing backup without an explicit PostgreSQL role (${options.envVarName} -> ${target.safeTargetLabel}).`,
    );
  }

  if (target.username === "retail_erp_app") {
    throw new BackupError(
      "BACKUP_FORBIDDEN_ROLE",
      `Refusing backup using runtime role "retail_erp_app" (${options.envVarName} -> ${target.safeTargetLabel}). Runtime roles are NOBYPASSRLS and must never perform backups.`,
    );
  }

  if (options.domain === "business" && target.username === "retail_erp_migrator") {
    throw new BackupError(
      "BACKUP_FORBIDDEN_ROLE",
      `Refusing Business DB backup using migration role "retail_erp_migrator" (${options.envVarName} -> ${target.safeTargetLabel}). FORCE ROW LEVEL SECURITY blocks complete Business DB dumps for NOBYPASSRLS roles.`,
    );
  }

  const dbLower = target.databaseName.toLowerCase();
  if (options.domain === "platform" && !dbLower.includes("platform")) {
    throw new BackupError(
      "BACKUP_SCHEMA_DATABASE_MISMATCH",
      `Refusing Platform backup: ${options.envVarName} (${target.safeTargetLabel}) must target a Platform database.`,
    );
  }
  if (options.domain === "business" && dbLower.includes("platform")) {
    throw new BackupError(
      "BACKUP_SCHEMA_DATABASE_MISMATCH",
      `Refusing Business backup: ${options.envVarName} (${target.safeTargetLabel}) must target a Business database, not a Platform database.`,
    );
  }

  const isProdNamed = isProductionLikeDatabaseName(target.databaseName);
  if (isProdNamed && !options.allowProductionBackup) {
    throw new BackupError(
      "BACKUP_PRODUCTION_FORBIDDEN",
      `Refusing backup targeting Production-named database (${options.envVarName} -> ${target.safeTargetLabel}) in "${env}" environment.`,
    );
  }

  if (env === "test") {
    if (target.isNeonHost || !target.isLocalHost) {
      throw new BackupError(
        "BACKUP_TARGET_ENV_MISMATCH",
        `Refusing test backup against remote/Neon host (${options.envVarName} -> ${target.safeTargetLabel}). Test backups must target localhost or 127.0.0.1.`,
      );
    }
    if (!TEST_DB_NAME_PATTERN.test(target.databaseName)) {
      throw new BackupError(
        "BACKUP_TARGET_ENV_MISMATCH",
        `Refusing test backup against non-_test database (${options.envVarName} -> ${target.safeTargetLabel}).`,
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
      throw new BackupError(
        "BACKUP_TARGET_ENV_MISMATCH",
        `Refusing dev backup against non-DEV database (${options.envVarName} -> ${target.safeTargetLabel}).`,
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
      throw new BackupError(
        "BACKUP_TARGET_ENV_MISMATCH",
        `Refusing uat backup against non-UAT database (${options.envVarName} -> ${target.safeTargetLabel}).`,
      );
    }
    return target;
  }

  // production (only reachable when allowProductionBackup === true)
  if (!isProdNamed) {
    throw new BackupError(
      "BACKUP_TARGET_ENV_MISMATCH",
      `Refusing production backup against non-production database (${options.envVarName} -> ${target.safeTargetLabel}).`,
    );
  }
  return target;
}

/**
 * Resolves and validates the Platform backup connection URL exclusively from environment config.
 */
export function resolvePlatformBackupConnection(
  env: Readonly<Record<string, string | undefined>>,
  environment: BackupEnvironment,
  allowProductionBackup = false,
): ResolvedBackupConnection {
  const envVarName = "PLATFORM_BACKUP_DATABASE_URL";
  const rawUrl = (env[envVarName] ?? "").trim();
  if (rawUrl.length === 0) {
    throw new BackupError(
      "BACKUP_MISSING_DB_URL",
      `Missing required backup connection variable ${envVarName}.`,
    );
  }
  const target = assertSafeBackupTargetUrl(rawUrl, {
    environment,
    domain: "platform",
    envVarName,
    allowProductionBackup,
  });
  return { envVarName, rawUrl, target };
}

/**
 * Resolves and validates a Business DB backup connection URL strictly by validated `db_key`
 * (`BUSINESS_BACKUP_DB_URL_<UPPER_SNAKE_DB_KEY>`), never accepting arbitrary user-provided URLs.
 */
export function resolveBusinessBackupConnection(
  env: Readonly<Record<string, string | undefined>>,
  dbKey: string,
  environment: BackupEnvironment,
  allowProductionBackup = false,
): ResolvedBackupConnection {
  const normalizedKey = validateBackupDbKey(dbKey);
  const envVarName = `BUSINESS_BACKUP_DB_URL_${normalizedKey.toUpperCase()}`;
  const rawUrl = (env[envVarName] ?? "").trim();

  if (rawUrl.length === 0) {
    throw new BackupError(
      "BACKUP_MISSING_DB_URL",
      `Registered active Business DB alias "${normalizedKey}" has no configured backup connection (${envVarName}). Refusing to silently skip.`,
    );
  }

  const target = assertSafeBackupTargetUrl(rawUrl, {
    environment,
    domain: "business",
    envVarName,
    allowProductionBackup,
  });

  return { envVarName, rawUrl, target };
}
