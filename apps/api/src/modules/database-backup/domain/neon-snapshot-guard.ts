import { randomBytes } from "node:crypto";
import { BackupError, normalizeBackupEnvironment, type BackupEnvironment } from "./backup.types.js";

const PROTECTED_NEON_BRANCH_NAMES = new Set(["production", "prod", "main", "dev", "uat"]);
const SNAPSHOT_BRANCH_NAME_REGEX = /^(dev|uat|production)-backup-snap-\d{8}t\d{6}z-[a-f0-9]{6}$/;

export interface NeonSnapshotPlanInput {
  readonly targetEnv: string | undefined;
  readonly sourceBranchName: string;
  readonly neonApiKeyPresent: boolean;
  readonly neonSnapshotApproved: boolean;
  readonly allowProductionSnapshot?: boolean;
  readonly now?: Date;
}

export interface NeonSnapshotPlan {
  readonly environment: BackupEnvironment;
  readonly sourceBranchName: string;
  readonly snapshotBranchName: string;
  readonly endpointType: "read_only";
  readonly sessionReadOnlyOption: "-c default_transaction_read_only=on";
  readonly cleanupRequired: true;
  readonly privilegeWarning: string;
}

/**
 * Validates safety gates and computes an ephemeral Neon snapshot branch plan.
 *
 * Remote execution remains strictly disabled unless explicit owner approval
 * (`NEON_SNAPSHOT_BACKUP_APPROVED=true`) is present. Does NOT execute any remote
 * Neon API calls by itself.
 */
export function buildNeonSnapshotPlan(input: NeonSnapshotPlanInput): NeonSnapshotPlan {
  const environment = normalizeBackupEnvironment(input.targetEnv);
  if (environment === "test") {
    throw new BackupError(
      "BACKUP_TARGET_ENV_MISMATCH",
      "Neon snapshot branches are not permitted in test environment; use local PostgreSQL test databases.",
    );
  }

  if (!input.neonSnapshotApproved) {
    throw new BackupError(
      "BACKUP_NEON_APPROVAL_REQUIRED",
      "Remote Neon snapshot backup orchestration is disabled until explicit owner approval (NEON_SNAPSHOT_BACKUP_APPROVED=true) and dedicated backup role approval are granted.",
    );
  }

  if (environment === "production" && !input.allowProductionSnapshot) {
    throw new BackupError(
      "BACKUP_PRODUCTION_FORBIDDEN",
      "Refusing Neon Production snapshot backup without explicit allowProductionSnapshot=true approval.",
    );
  }

  if (!input.neonApiKeyPresent) {
    throw new BackupError(
      "BACKUP_NEON_APPROVAL_REQUIRED",
      "NEON_API_KEY must be configured in the approved CI environment before creating ephemeral snapshot branches.",
    );
  }

  const normalizedSource = input.sourceBranchName.trim().toLowerCase();
  if (normalizedSource !== environment) {
    throw new BackupError(
      "BACKUP_TARGET_ENV_MISMATCH",
      `Refusing Neon snapshot: sourceBranchName "${normalizedSource}" does not match target environment "${environment}".`,
    );
  }

  const now = input.now ?? new Date();
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "z")
    .toLowerCase();
  const suffix = randomBytes(3).toString("hex");
  const snapshotBranchName = `${environment}-backup-snap-${stamp}-${suffix}`;

  return {
    environment,
    sourceBranchName: normalizedSource,
    snapshotBranchName,
    endpointType: "read_only",
    sessionReadOnlyOption: "-c default_transaction_read_only=on",
    cleanupRequired: true,
    privilegeWarning:
      "Neon API-created BYPASSRLS roles inherit neon_superuser (including pg_write_all_data). Restrict backup execution strictly to this ephemeral snapshot branch with read-only session enforcement, and never grant BYPASSRLS to retail_erp_app or retail_erp_migrator.",
  };
}

/**
 * Guard invoked before deleting an ephemeral Neon snapshot branch so cleanup logic
 * can NEVER delete long-lived branches (`production`, `dev`, `uat`, `main`).
 */
export function assertDeletableNeonSnapshotBranch(branchName: string): string {
  const normalized = branchName.trim().toLowerCase();
  if (PROTECTED_NEON_BRANCH_NAMES.has(normalized) || !SNAPSHOT_BRANCH_NAME_REGEX.test(normalized)) {
    throw new BackupError(
      "BACKUP_NEON_APPROVAL_REQUIRED",
      `Refusing to delete Neon branch "${branchName}": only ephemeral "<env>-backup-snap-<utc>-<hex>" snapshot branches may be auto-deleted.`,
    );
  }
  return normalized;
}
