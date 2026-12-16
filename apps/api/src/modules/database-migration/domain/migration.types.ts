import { redactSensitiveBackupText } from "../../database-backup/domain/backup.types.js";

export type MigrationEnvironment = "test" | "dev" | "uat" | "production";
export type MigrationDatabaseDomain = "platform" | "business";
export type MigrationExecutionMode = "status" | "deploy";
export type MigrationFailurePolicy = "stop-on-first-failure" | "continue-on-failure";

export type DatabaseMigrationStatus =
  "UP_TO_DATE" | "MIGRATED" | "PENDING" | "LOCK_CONTENTION" | "SKIPPED" | "FAILED";

export type MigrationErrorCode =
  | "MIGRATION_INVALID_ENVIRONMENT"
  | "MIGRATION_PRODUCTION_APPROVAL_REQUIRED"
  | "MIGRATION_PRODUCTION_FORBIDDEN"
  | "MIGRATION_POOLED_ENDPOINT_FORBIDDEN"
  | "MIGRATION_FORBIDDEN_ROLE"
  | "MIGRATION_TARGET_ENV_MISMATCH"
  | "MIGRATION_SCHEMA_DATABASE_MISMATCH"
  | "MIGRATION_MISSING_DB_URL"
  | "MIGRATION_INVALID_DB_KEY"
  | "MIGRATION_REGISTRY_CONFLICT"
  | "MIGRATION_PG_VERSION_INCOMPATIBLE"
  | "MIGRATION_LOCK_CONTENTION"
  | "MIGRATION_EXECUTION_FAILED"
  | "MIGRATION_VERIFICATION_FAILED";

export class MigrationOrchestrationError extends Error {
  readonly code: MigrationErrorCode;

  constructor(code: MigrationErrorCode, message: string) {
    super(redactSensitiveBackupText(message));
    this.name = "MigrationOrchestrationError";
    this.code = code;
  }
}

export interface MigrationLockStatus {
  readonly lockClassId: number;
  readonly lockObjectId: number;
  readonly acquired: boolean;
  readonly released: boolean;
}

export interface PostMigrationVerificationSummary {
  readonly passed: boolean;
  readonly postgresVersion: string;
  readonly appliedMigrationCount: number;
  readonly failedMigrationCount: number;
  readonly latestMigration: string | null;
  readonly appRoleNoBypassRls: boolean;
  readonly migratorRoleNoBypassRls: boolean;
  readonly businessTableCount?: number;
  readonly forceRlsTableCount?: number;
  readonly failureReason: string | null;
}

/**
 * Credential-free structured execution record per database target.
 */
export interface DatabaseMigrationExecutionRecord {
  readonly runId: string;
  readonly environment: MigrationEnvironment;
  readonly databaseDomain: MigrationDatabaseDomain;
  readonly dbKey: string;
  readonly databaseName: string;
  readonly targetHost: string | null;
  readonly mode: MigrationExecutionMode;
  readonly status: DatabaseMigrationStatus;
  readonly pendingBeforeCount: number | null;
  readonly appliedAfterCount: number | null;
  readonly latestMigrationVersion: string | null;
  readonly startedAtUtc: string;
  readonly completedAtUtc: string;
  readonly durationMs: number;
  readonly lock: MigrationLockStatus | null;
  readonly verification: PostMigrationVerificationSummary | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

export interface ExcludedDatabaseRegistration {
  readonly dbKey: string;
  readonly databaseName: string;
  readonly reason: string;
}

export interface MultiDbMigrationRunSummary {
  readonly runId: string;
  readonly environment: MigrationEnvironment;
  readonly mode: MigrationExecutionMode;
  readonly failurePolicy: MigrationFailurePolicy;
  readonly executionOrder: "sequential";
  readonly startedAtUtc: string;
  readonly completedAtUtc: string;
  readonly durationMs: number;
  readonly totalDiscovered: number;
  readonly totalEligible: number;
  readonly totalExcluded: number;
  readonly totalValidated: number;
  readonly totalUpToDate: number;
  readonly totalMigrated: number;
  readonly totalPending: number;
  readonly totalSkipped: number;
  readonly totalFailed: number;
  readonly overallStatus: "SUCCEEDED" | "FAILED";
  readonly excludedRegistrations: readonly ExcludedDatabaseRegistration[];
  readonly results: readonly DatabaseMigrationExecutionRecord[];
}

export function normalizeMigrationEnvironment(raw: string | undefined): MigrationEnvironment {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower === "dev" || lower === "development") {
    return "dev";
  }
  if (lower === "test") {
    return "test";
  }
  if (lower === "uat" || lower === "staging") {
    return "uat";
  }
  if (lower === "prod" || lower === "production") {
    return "production";
  }
  throw new MigrationOrchestrationError(
    "MIGRATION_INVALID_ENVIRONMENT",
    `Invalid migration target environment "${raw ?? "<unset>"}". Expected one of: test, development (dev), uat, production.`,
  );
}
