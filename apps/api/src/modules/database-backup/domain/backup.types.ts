export type BackupEnvironment = "test" | "dev" | "uat" | "production";
export type BackupDatabaseDomain = "platform" | "business";
export type BackupFormat = "pg_custom";
export type BackupEncryptionAlgorithm = "aes-256-gcm";
export type BackupStorageTarget = "local" | "s3";
export type BackupVerificationStatus = "VERIFIED" | "FAILED";
export type BackupStatus = "COMPLETED" | "FAILED";

export type BackupErrorCode =
  | "BACKUP_INVALID_ENVIRONMENT"
  | "BACKUP_PRODUCTION_FORBIDDEN"
  | "BACKUP_FORBIDDEN_ROLE"
  | "BACKUP_POOLED_ENDPOINT_FORBIDDEN"
  | "BACKUP_TARGET_ENV_MISMATCH"
  | "BACKUP_SCHEMA_DATABASE_MISMATCH"
  | "BACKUP_MISSING_DB_URL"
  | "BACKUP_INVALID_DB_KEY"
  | "BACKUP_INVALID_ENCRYPTION_KEY"
  | "BACKUP_DECRYPTION_FAILED"
  | "BACKUP_CHECKSUM_MISMATCH"
  | "BACKUP_MANIFEST_INVALID"
  | "BACKUP_DUMP_FAILED"
  | "BACKUP_PG_VERSION_MISMATCH"
  | "BACKUP_TOC_VERIFICATION_FAILED"
  | "BACKUP_STORAGE_FAILED"
  | "BACKUP_PATH_TRAVERSAL"
  | "BACKUP_RETENTION_UNSAFE"
  | "BACKUP_NEON_APPROVAL_REQUIRED";

export class BackupError extends Error {
  readonly code: BackupErrorCode;

  constructor(code: BackupErrorCode, message: string) {
    super(redactSensitiveBackupText(message));
    this.name = "BackupError";
    this.code = code;
  }
}

export interface SchemaMigrationState {
  readonly appliedCount: number;
  readonly failedCount: number;
  readonly latestMigration: string | null;
}

/**
 * Operational metadata manifest stored alongside each encrypted backup artifact.
 * Strictly prohibits credentials, connection URLs, encryption keys, or customer rows.
 */
export interface BackupManifest {
  readonly schemaVersion: 1;
  readonly backupId: string;
  readonly environment: BackupEnvironment;
  readonly databaseDomain: BackupDatabaseDomain;
  readonly dbKey: string;
  readonly databaseName: string;
  readonly neonBranchId: string | null;
  readonly createdAtUtc: string;
  readonly postgresVersion: string;
  readonly backupToolVersion: string;
  readonly backupFormat: BackupFormat;
  readonly schemaMigrationState: SchemaMigrationState;
  readonly plaintextSizeBytes: number;
  readonly encryptedSizeBytes: number;
  readonly plaintextSha256: string;
  readonly encryptedSha256: string;
  readonly encryptionAlgorithm: BackupEncryptionAlgorithm;
  readonly encryptionKeyVersion: string;
  readonly storageTarget: BackupStorageTarget;
  readonly storageObjectKey: string;
  readonly tocEntryCount: number;
  readonly verificationStatus: BackupVerificationStatus;
  readonly backupStatus: BackupStatus;
}

export interface DatabaseBackupResult {
  readonly databaseDomain: BackupDatabaseDomain;
  readonly dbKey: string;
  readonly databaseName: string;
  readonly status: BackupStatus;
  readonly verificationStatus: BackupVerificationStatus;
  readonly backupId: string | null;
  readonly storageObjectKey: string | null;
  readonly encryptedSizeBytes: number | null;
  readonly encryptedSha256: string | null;
  readonly tocEntryCount: number | null;
  readonly durationMs: number;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly manifest: BackupManifest | null;
}

export interface BackupRunSummary {
  readonly runId: string;
  readonly environment: BackupEnvironment;
  readonly storageTarget: BackupStorageTarget;
  readonly startedAtUtc: string;
  readonly finishedAtUtc: string;
  readonly durationMs: number;
  readonly totalDiscovered: number;
  readonly totalSucceeded: number;
  readonly totalFailed: number;
  readonly skippedNonActiveKeys: readonly string[];
  readonly overallStatus: BackupStatus;
  readonly results: readonly DatabaseBackupResult[];
}

const VALID_ENVIRONMENTS = new Set<string>(["test", "dev", "uat", "production"]);
const VALID_DOMAINS = new Set<string>(["platform", "business"]);
const VALID_STORAGE_TARGETS = new Set<string>(["local", "s3"]);
const VALID_VERIFICATION_STATUSES = new Set<string>(["VERIFIED", "FAILED"]);
const VALID_BACKUP_STATUSES = new Set<string>(["COMPLETED", "FAILED"]);
const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;
const SAFE_BACKUP_ID_REGEX = /^[a-z0-9][a-z0-9_-]{7,127}$/i;
const SAFE_KEY_VERSION_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const SAFE_DB_IDENTIFIER_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;

const SECRET_LEAK_PATTERNS: readonly RegExp[] = [
  /postgres(?:ql)?:\/\/[^\s"'`]+/gi,
  /\bnpg_[A-Za-z0-9_-]{6,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /(?:password|passwd|secret|token|encryption[_-]?key)\s*[:=]\s*[^\s,;'"`]+/gi,
];

/**
 * Redacts connection strings, passwords, Neon tokens, and key material from
 * logs, errors, and structured summaries.
 */
export function redactSensitiveBackupText(input: string): string {
  let sanitized = input;
  sanitized = sanitized.replace(
    /postgres(?:ql)?:\/\/[^@\s"'`]+@([^\s"'`/?#]+)(\/[^\s"'`?#]*)?(?:\?[^\s"'`#]*)?/gi,
    "postgresql://[REDACTED]@$1$2",
  );
  sanitized = sanitized.replace(/\bnpg_[A-Za-z0-9_-]{6,}\b/g, "[REDACTED_NEON_TOKEN]");
  sanitized = sanitized.replace(/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED_AWS_KEY]");
  sanitized = sanitized.replace(
    /(PGPASSWORD|BACKUP_ENCRYPTION_KEY|BACKUP_S3_SECRET_KEY|S3_SECRET_KEY|NEON_API_KEY|password|secret)\s*[:=]\s*[^\s,;'"`]+/gi,
    "$1=[REDACTED]",
  );
  return sanitized;
}

export function assertSafeStorageObjectKey(objectKey: string): string {
  const trimmed = objectKey.trim();
  if (
    trimmed.length === 0 ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("\\") ||
    trimmed.includes("\\") ||
    trimmed.includes("\0") ||
    trimmed.includes("..")
  ) {
    throw new BackupError(
      "BACKUP_PATH_TRAVERSAL",
      `Unsafe backup storage object key rejected: "${trimmed.slice(0, 80)}".`,
    );
  }
  const segments = trimmed.split("/");
  for (const segment of segments) {
    if (segment.length === 0 || segment === "." || segment === "..") {
      throw new BackupError(
        "BACKUP_PATH_TRAVERSAL",
        `Unsafe backup storage object key segment rejected in "${trimmed.slice(0, 80)}".`,
      );
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(segment)) {
      throw new BackupError(
        "BACKUP_PATH_TRAVERSAL",
        `Storage object key contains disallowed characters: "${trimmed.slice(0, 80)}".`,
      );
    }
  }
  return trimmed;
}

export function normalizeBackupEnvironment(raw: string | undefined): BackupEnvironment {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower === "development" || lower === "dev") {
    return "dev";
  }
  if (lower === "test") {
    return "test";
  }
  if (lower === "uat" || lower === "staging") {
    return "uat";
  }
  if (lower === "production" || lower === "prod") {
    return "production";
  }
  throw new BackupError(
    "BACKUP_INVALID_ENVIRONMENT",
    `Invalid backup target environment "${raw ?? "<unset>"}". Expected one of: test, development (dev), uat, production.`,
  );
}

function assertNoEmbeddedSecrets(serialized: string): void {
  for (const pattern of SECRET_LEAK_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(serialized)) {
      throw new BackupError(
        "BACKUP_MANIFEST_INVALID",
        "Backup manifest rejected because it contains a prohibited secret or connection URL pattern.",
      );
    }
  }
}

export function validateBackupManifest(raw: unknown): BackupManifest {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new BackupError("BACKUP_MANIFEST_INVALID", "Backup manifest must be a JSON object.");
  }

  const obj = raw as Record<string, unknown>;
  assertNoEmbeddedSecrets(JSON.stringify(obj));

  if (obj["schemaVersion"] !== 1) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Unsupported backup manifest schemaVersion "${String(obj["schemaVersion"])}".`,
    );
  }

  const readRequiredString = (key: string): string => {
    const val = obj[key];
    if (typeof val !== "string" || val.trim().length === 0) {
      throw new BackupError(
        "BACKUP_MANIFEST_INVALID",
        `Backup manifest field "${key}" must be a non-empty string.`,
      );
    }
    return val.trim();
  };

  const readNonNegativeInt = (key: string): number => {
    const val = obj[key];
    if (typeof val !== "number" || !Number.isSafeInteger(val) || val < 0) {
      throw new BackupError(
        "BACKUP_MANIFEST_INVALID",
        `Backup manifest field "${key}" must be a non-negative integer.`,
      );
    }
    return val;
  };

  const backupId = readRequiredString("backupId");
  if (!SAFE_BACKUP_ID_REGEX.test(backupId)) {
    throw new BackupError("BACKUP_MANIFEST_INVALID", `Invalid backupId "${backupId}".`);
  }

  const environment = readRequiredString("environment");
  if (!VALID_ENVIRONMENTS.has(environment)) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Invalid manifest environment "${environment}".`,
    );
  }

  const databaseDomain = readRequiredString("databaseDomain");
  if (!VALID_DOMAINS.has(databaseDomain)) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Invalid manifest databaseDomain "${databaseDomain}".`,
    );
  }

  const dbKey = readRequiredString("dbKey");
  if (!SAFE_DB_IDENTIFIER_REGEX.test(dbKey)) {
    throw new BackupError("BACKUP_MANIFEST_INVALID", `Invalid manifest dbKey "${dbKey}".`);
  }

  const databaseName = readRequiredString("databaseName");
  if (!SAFE_DB_IDENTIFIER_REGEX.test(databaseName)) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Invalid manifest databaseName "${databaseName}".`,
    );
  }

  const rawNeonBranchId = obj["neonBranchId"];
  let neonBranchId: string | null = null;
  if (rawNeonBranchId !== null && rawNeonBranchId !== undefined) {
    if (typeof rawNeonBranchId !== "string" || !/^[a-zA-Z0-9_-]{2,128}$/.test(rawNeonBranchId)) {
      throw new BackupError("BACKUP_MANIFEST_INVALID", "Invalid manifest neonBranchId.");
    }
    neonBranchId = rawNeonBranchId;
  }

  const createdAtUtc = readRequiredString("createdAtUtc");
  if (Number.isNaN(Date.parse(createdAtUtc))) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Invalid manifest createdAtUtc "${createdAtUtc}".`,
    );
  }

  const postgresVersion = readRequiredString("postgresVersion");
  const backupToolVersion = readRequiredString("backupToolVersion");
  const backupFormat = readRequiredString("backupFormat");
  if (backupFormat !== "pg_custom") {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Unsupported backupFormat "${backupFormat}". Expected "pg_custom".`,
    );
  }

  const rawMig = obj["schemaMigrationState"];
  if (typeof rawMig !== "object" || rawMig === null || Array.isArray(rawMig)) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      "Backup manifest field schemaMigrationState must be an object.",
    );
  }
  const migObj = rawMig as Record<string, unknown>;
  const appliedCount = migObj["appliedCount"];
  const failedCount = migObj["failedCount"];
  const latestMigration = migObj["latestMigration"];
  if (
    typeof appliedCount !== "number" ||
    !Number.isSafeInteger(appliedCount) ||
    appliedCount < 0 ||
    typeof failedCount !== "number" ||
    !Number.isSafeInteger(failedCount) ||
    failedCount < 0 ||
    (latestMigration !== null && typeof latestMigration !== "string")
  ) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      "Backup manifest schemaMigrationState has invalid fields.",
    );
  }

  const plaintextSizeBytes = readNonNegativeInt("plaintextSizeBytes");
  const encryptedSizeBytes = readNonNegativeInt("encryptedSizeBytes");
  const tocEntryCount = readNonNegativeInt("tocEntryCount");

  const plaintextSha256 = readRequiredString("plaintextSha256");
  const encryptedSha256 = readRequiredString("encryptedSha256");
  if (!SHA256_HEX_REGEX.test(plaintextSha256) || !SHA256_HEX_REGEX.test(encryptedSha256)) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      "Backup manifest SHA-256 digests must be 64 lowercase hexadecimal characters.",
    );
  }

  const encryptionAlgorithm = readRequiredString("encryptionAlgorithm");
  if (encryptionAlgorithm !== "aes-256-gcm") {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Unsupported encryptionAlgorithm "${encryptionAlgorithm}".`,
    );
  }

  const encryptionKeyVersion = readRequiredString("encryptionKeyVersion");
  if (!SAFE_KEY_VERSION_REGEX.test(encryptionKeyVersion)) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Invalid encryptionKeyVersion "${encryptionKeyVersion}".`,
    );
  }

  const storageTarget = readRequiredString("storageTarget");
  if (!VALID_STORAGE_TARGETS.has(storageTarget)) {
    throw new BackupError("BACKUP_MANIFEST_INVALID", `Invalid storageTarget "${storageTarget}".`);
  }

  const storageObjectKey = assertSafeStorageObjectKey(readRequiredString("storageObjectKey"));

  const verificationStatus = readRequiredString("verificationStatus");
  if (!VALID_VERIFICATION_STATUSES.has(verificationStatus)) {
    throw new BackupError(
      "BACKUP_MANIFEST_INVALID",
      `Invalid verificationStatus "${verificationStatus}".`,
    );
  }

  const backupStatus = readRequiredString("backupStatus");
  if (!VALID_BACKUP_STATUSES.has(backupStatus)) {
    throw new BackupError("BACKUP_MANIFEST_INVALID", `Invalid backupStatus "${backupStatus}".`);
  }

  return {
    schemaVersion: 1,
    backupId,
    environment: environment as BackupEnvironment,
    databaseDomain: databaseDomain as BackupDatabaseDomain,
    dbKey,
    databaseName,
    neonBranchId,
    createdAtUtc,
    postgresVersion,
    backupToolVersion,
    backupFormat: "pg_custom",
    schemaMigrationState: {
      appliedCount,
      failedCount,
      latestMigration,
    },
    plaintextSizeBytes,
    encryptedSizeBytes,
    plaintextSha256,
    encryptedSha256,
    encryptionAlgorithm: "aes-256-gcm",
    encryptionKeyVersion,
    storageTarget: storageTarget as BackupStorageTarget,
    storageObjectKey,
    tocEntryCount,
    verificationStatus: verificationStatus as BackupVerificationStatus,
    backupStatus: backupStatus as BackupStatus,
  };
}
