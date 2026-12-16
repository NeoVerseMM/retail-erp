import {
  redactSensitiveBackupText,
  type BackupDatabaseDomain,
  type BackupEnvironment,
  type BackupManifest,
} from "./backup.types.js";

export type RestoreErrorCode =
  | "RESTORE_PRODUCTION_FORBIDDEN"
  | "RESTORE_SOURCE_OVERWRITE_FORBIDDEN"
  | "RESTORE_REMOTE_TARGET_FORBIDDEN"
  | "RESTORE_POOLED_ENDPOINT_FORBIDDEN"
  | "RESTORE_TARGET_NOT_ALLOWLISTED"
  | "RESTORE_DESTINATION_NOT_EMPTY"
  | "RESTORE_MISSING_TARGET_URL"
  | "RESTORE_FORBIDDEN_ROLE"
  | "RESTORE_PG_VERSION_INCOMPATIBLE"
  | "RESTORE_ARCHIVE_INVALID"
  | "RESTORE_EXECUTION_FAILED"
  | "RESTORE_INVARIANT_FAILED"
  | "RESTORE_MANIFEST_INVALID"
  | "RESTORE_ROUTING_INVALID";

export class RestoreError extends Error {
  readonly code: RestoreErrorCode;

  constructor(code: RestoreErrorCode, message: string) {
    super(redactSensitiveBackupText(message));
    this.name = "RestoreError";
    this.code = code;
  }
}

export interface RestoreInvariantCheck {
  readonly name: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface RoleSeparationVerification {
  readonly passed: boolean;
  readonly appRoleExists: boolean;
  readonly appRoleNoSuper: boolean;
  readonly appRoleNoBypassRls: boolean;
  readonly migratorRoleExists: boolean;
  readonly migratorRoleNoSuper: boolean;
  readonly migratorRoleNoBypassRls: boolean;
  readonly appIsolatedFromMigrator: boolean;
  readonly appIsolatedFromOwners: boolean;
  readonly checks: readonly RestoreInvariantCheck[];
}

export interface PlatformInvariantVerification {
  readonly passed: boolean;
  readonly databaseName: string;
  readonly postgresVersion: string;
  readonly extensions: readonly string[];
  readonly tableCount: number;
  readonly indexCount: number;
  readonly constraintCount: number;
  readonly appliedMigrationCount: number;
  readonly failedMigrationCount: number;
  readonly tenantCount: number;
  readonly activeDatabaseRegistrations: ReadonlyArray<{
    readonly dbKey: string;
    readonly databaseName: string;
    readonly status: string;
    readonly tenantCount: number;
  }>;
  readonly baselineSuperadminPresent: boolean;
  readonly baselinePlanCount: number;
  readonly checks: readonly RestoreInvariantCheck[];
}

export interface BusinessInvariantVerification {
  readonly passed: boolean;
  readonly databaseName: string;
  readonly postgresVersion: string;
  readonly extensions: readonly string[];
  readonly tableCount: number;
  readonly rlsEnabledCount: number;
  readonly rlsForcedCount: number;
  readonly tablesWithPoliciesCount: number;
  readonly totalPolicyCount: number;
  readonly missingTenantIdCount: number;
  readonly indexCount: number;
  readonly totalForeignKeyCount: number;
  readonly compositeTenantForeignKeyCount: number;
  readonly appliedMigrationCount: number;
  readonly failedMigrationCount: number;
  readonly appendOnlyTablesProtected: boolean;
  readonly liveRlsIsolationPassed: boolean;
  readonly checks: readonly RestoreInvariantCheck[];
}

export interface TenantRoutingVerification {
  readonly passed: boolean;
  readonly verifiedDbKeys: readonly string[];
  readonly missingDbKeys: readonly string[];
  readonly mismatchedDatabaseNames: readonly string[];
  readonly checks: readonly RestoreInvariantCheck[];
}

export interface RpoRtoMeasurement {
  readonly environmentType: "local_lab_drill";
  readonly backupCreatedAtUtc: string;
  readonly backupCompletedAtUtc: string;
  readonly recoveryStartedAtUtc: string;
  readonly recoveryCompletedAtUtc: string;
  readonly restoreDurationMs: number;
  readonly verificationDurationMs: number;
  readonly totalRecoveryDurationMs: number;
  readonly backupAgeAtRecoveryMs: number;
  readonly measuredDataLossWindowMs: number | null;
}

export interface DatabaseRestoreReport {
  readonly restoreId: string;
  readonly backupId: string;
  readonly sourceEnvironment: BackupEnvironment;
  readonly databaseDomain: BackupDatabaseDomain;
  readonly dbKey: string;
  readonly sourceDatabaseName: string;
  readonly destinationDatabaseName: string;
  readonly status: "VERIFIED" | "FAILED";
  readonly tocEntryCount: number;
  readonly postgresVersion: string;
  readonly rpoRto: RpoRtoMeasurement;
  readonly roleSeparation: RoleSeparationVerification;
  readonly platformInvariants?: PlatformInvariantVerification;
  readonly businessInvariants?: BusinessInvariantVerification;
  readonly rowCountParityChecks: readonly RestoreInvariantCheck[];
  readonly manifest: BackupManifest;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

export interface FullEnvironmentRestoreReport {
  readonly restoreRunId: string;
  readonly status: "VERIFIED" | "FAILED";
  readonly startedAtUtc: string;
  readonly finishedAtUtc: string;
  readonly totalDurationMs: number;
  readonly platformReport: DatabaseRestoreReport;
  readonly businessReports: readonly DatabaseRestoreReport[];
  readonly tenantRouting: TenantRoutingVerification;
}
