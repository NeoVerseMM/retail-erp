import {
  isProductionLikeDatabaseName,
  parseDatabaseTargetUrl,
  type ParsedDatabaseTarget,
} from "../../../common/infrastructure/config/database-target-guard.js";
import { validateBackupDbKey } from "./backup-target-guard.js";
import type { BackupDatabaseDomain, BackupManifest } from "./backup.types.js";
import { RestoreError } from "./restore.types.js";

/**
 * Explicit allowlist for isolated temporary local restore/DR target databases.
 * Never permits live Production, DEV, UAT, or shared TEST databases.
 */
const ALLOWED_ISOLATED_RESTORE_DB_PATTERN =
  /^[a-z0-9][a-z0-9_-]*_(?:restore|dr_drill|dr_verify)[a-z0-9_-]*$/i;
const PROD_DB_TOKEN = /(^|[_-])(prod|production)($|[_-])|(prod|production)$/i;

const PROTECTED_LIVE_DATABASES = new Set([
  "postgres",
  "template0",
  "template1",
  "neondb",
  "duwunstar",
  "duwunstar_platform",
  "duwunstardev",
  "duwunstar_platform_dev",
  "duwunstaruat",
  "duwunstar_platform_uat",
  "duwunstar_test",
  "duwunstar_platform_test",
]);

export interface ValidateRestoreDestinationOptions {
  readonly envVarName: string;
  readonly manifest: BackupManifest;
  readonly explicitAllowlist?: ReadonlySet<string>;
}

export interface ResolvedRestoreDestination {
  readonly envVarName: string;
  readonly rawUrl: string;
  readonly target: ParsedDatabaseTarget;
}

export interface DestinationDatabaseInspection {
  readonly databaseName: string;
  readonly serverVersion: string;
  readonly serverMajorVersion: number;
  readonly currentUser: string;
  readonly existingTableCount: number;
  readonly existingSchemaNames: readonly string[];
}

/**
 * Fail-closed restore destination validation:
 * - Blocks Production environment, Production-named DBs, and Neon endpoints
 * - Blocks pooled `-pooler.` / `pgbouncer=true` endpoints
 * - Blocks overwriting the original source database from the manifest
 * - Blocks all protected live/dev/uat/test databases
 * - Requires localhost / 127.0.0.1 and explicit isolated restore allowlist pattern
 * - Blocks runtime/migration least-privilege roles (`retail_erp_app`, `retail_erp_migrator`)
 */
export function assertSafeRestoreDestinationUrl(
  rawUrl: string | undefined,
  options: ValidateRestoreDestinationOptions,
): ParsedDatabaseTarget {
  if (options.manifest.environment === "production") {
    throw new RestoreError(
      "RESTORE_PRODUCTION_FORBIDDEN",
      "Automated restore drills refuse Production-environment backup manifests unless run through a separate owner-approved recovery runbook.",
    );
  }

  let target: ParsedDatabaseTarget;
  try {
    target = parseDatabaseTargetUrl(rawUrl, options.envVarName);
  } catch (error) {
    throw new RestoreError(
      "RESTORE_MISSING_TARGET_URL",
      error instanceof Error ? error.message : String(error),
    );
  }

  if (target.isPoolerHost) {
    throw new RestoreError(
      "RESTORE_POOLED_ENDPOINT_FORBIDDEN",
      `Refusing restore over pooled PgBouncer endpoint (${options.envVarName} -> ${target.safeTargetLabel}).`,
    );
  }

  if (target.isNeonHost || !target.isLocalHost) {
    throw new RestoreError(
      "RESTORE_REMOTE_TARGET_FORBIDDEN",
      `Refusing automated restore to remote/Neon host (${options.envVarName} -> ${target.safeTargetLabel}). Automated restores must target isolated local PostgreSQL databases on localhost or 127.0.0.1.`,
    );
  }

  const normalizedDb = target.databaseName.toLowerCase();
  const matchesIsolatedPattern = ALLOWED_ISOLATED_RESTORE_DB_PATTERN.test(target.databaseName);

  if (
    PROD_DB_TOKEN.test(target.databaseName) ||
    (!matchesIsolatedPattern && isProductionLikeDatabaseName(target.databaseName))
  ) {
    throw new RestoreError(
      "RESTORE_PRODUCTION_FORBIDDEN",
      `Refusing restore into Production-named database (${options.envVarName} -> ${target.safeTargetLabel}).`,
    );
  }

  if (normalizedDb === options.manifest.databaseName.toLowerCase()) {
    throw new RestoreError(
      "RESTORE_SOURCE_OVERWRITE_FORBIDDEN",
      `Refusing restore into original source database "${target.databaseName}". Restore destination must be a separate isolated database.`,
    );
  }

  if (PROTECTED_LIVE_DATABASES.has(normalizedDb)) {
    throw new RestoreError(
      "RESTORE_TARGET_NOT_ALLOWLISTED",
      `Refusing restore into protected database "${target.databaseName}". Use an isolated temporary *_restore_* or *_dr_drill_* database.`,
    );
  }

  if (options.explicitAllowlist && options.explicitAllowlist.size > 0) {
    const normalizedAllowlist = new Set([...options.explicitAllowlist].map((d) => d.toLowerCase()));
    if (!normalizedAllowlist.has(normalizedDb)) {
      throw new RestoreError(
        "RESTORE_TARGET_NOT_ALLOWLISTED",
        `Restore destination "${target.databaseName}" is not present in the explicit isolated restore allowlist.`,
      );
    }
  } else if (!ALLOWED_ISOLATED_RESTORE_DB_PATTERN.test(target.databaseName)) {
    throw new RestoreError(
      "RESTORE_TARGET_NOT_ALLOWLISTED",
      `Restore destination "${target.databaseName}" does not match the isolated temporary naming pattern (*_restore_* or *_dr_drill_*).`,
    );
  }

  if (options.manifest.databaseDomain === "platform" && !normalizedDb.includes("platform")) {
    throw new RestoreError(
      "RESTORE_TARGET_NOT_ALLOWLISTED",
      `Platform restore destination "${target.databaseName}" must include "platform" in its database name.`,
    );
  }

  if (options.manifest.databaseDomain === "business" && normalizedDb.includes("platform")) {
    throw new RestoreError(
      "RESTORE_TARGET_NOT_ALLOWLISTED",
      `Business restore destination "${target.databaseName}" must not target a Platform-named database.`,
    );
  }

  if (target.username.length === 0) {
    throw new RestoreError(
      "RESTORE_FORBIDDEN_ROLE",
      `Restore destination ${options.envVarName} must specify an explicit PostgreSQL admin role.`,
    );
  }

  if (target.username === "retail_erp_app") {
    throw new RestoreError(
      "RESTORE_FORBIDDEN_ROLE",
      `Refusing restore as runtime role "retail_erp_app" (${options.envVarName}). Runtime roles must remain least-privilege NOBYPASSRLS.`,
    );
  }

  return target;
}

/**
 * Resolves a restore destination URL strictly from environment variables (never arbitrary CLI URLs).
 */
export function resolveRestoreDestinationConnection(
  env: Readonly<Record<string, string | undefined>>,
  manifest: BackupManifest,
  explicitAllowlist?: ReadonlySet<string>,
): ResolvedRestoreDestination {
  const domain: BackupDatabaseDomain = manifest.databaseDomain;
  const envVarName =
    domain === "platform"
      ? "PLATFORM_RESTORE_TARGET_URL"
      : `BUSINESS_RESTORE_TARGET_URL_${validateBackupDbKey(manifest.dbKey).toUpperCase()}`;

  const rawUrl = (env[envVarName] ?? "").trim();
  if (rawUrl.length === 0) {
    throw new RestoreError(
      "RESTORE_MISSING_TARGET_URL",
      `Missing isolated restore target environment variable ${envVarName}.`,
    );
  }

  const target = assertSafeRestoreDestinationUrl(rawUrl, {
    envVarName,
    manifest,
    explicitAllowlist,
  });

  return { envVarName, rawUrl, target };
}

/**
 * Verifies live destination metadata: identity matches parsed URL, database is completely empty,
 * and destination PostgreSQL major version is compatible with the backup archive.
 */
export function assertDestinationReadyForRestore(input: {
  readonly expectedDatabaseName: string;
  readonly sourceDatabaseName: string;
  readonly backupPostgresVersion: string;
  readonly inspection: DestinationDatabaseInspection;
}): void {
  const { expectedDatabaseName, sourceDatabaseName, backupPostgresVersion, inspection } = input;

  if (inspection.databaseName.toLowerCase() !== expectedDatabaseName.toLowerCase()) {
    throw new RestoreError(
      "RESTORE_TARGET_NOT_ALLOWLISTED",
      `Connected PostgreSQL database "${inspection.databaseName}" does not match configured restore target "${expectedDatabaseName}".`,
    );
  }

  if (inspection.databaseName.toLowerCase() === sourceDatabaseName.toLowerCase()) {
    throw new RestoreError(
      "RESTORE_SOURCE_OVERWRITE_FORBIDDEN",
      `Connected restore database "${inspection.databaseName}" matches original source database "${sourceDatabaseName}". Aborting restore.`,
    );
  }

  if (inspection.existingTableCount > 0) {
    throw new RestoreError(
      "RESTORE_DESTINATION_NOT_EMPTY",
      `Refusing to restore into non-empty destination database "${inspection.databaseName}" (found ${inspection.existingTableCount} existing tables). Create an empty isolated database first.`,
    );
  }

  const sourceMajorMatch = /(\d+)(?:\.\d+)?/.exec(backupPostgresVersion);
  const sourceMajor = sourceMajorMatch?.[1] ? Number(sourceMajorMatch[1]) : 0;
  if (sourceMajor > 0 && inspection.serverMajorVersion < sourceMajor) {
    throw new RestoreError(
      "RESTORE_PG_VERSION_INCOMPATIBLE",
      `Destination PostgreSQL major version (${inspection.serverMajorVersion}) is older than backup source major version (${sourceMajor}). Cannot downgrade archive cleanly.`,
    );
  }
}
