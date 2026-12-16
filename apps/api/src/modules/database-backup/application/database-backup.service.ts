import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OperationalJobMonitor } from "../../../common/infrastructure/observability/operational-job-monitor.js";
import {
  encryptBackupFile,
  parseBackupEncryptionKey,
  type ParsedBackupEncryptionKey,
} from "../domain/backup-crypto.js";
import {
  assertBackupEnvironmentAllowed,
  resolveBusinessBackupConnection,
  resolvePlatformBackupConnection,
  validateBackupDbKey,
} from "../domain/backup-target-guard.js";
import {
  assertSafeStorageObjectKey,
  BackupError,
  redactSensitiveBackupText,
  type BackupDatabaseDomain,
  type BackupEnvironment,
  type BackupManifest,
  type BackupRunSummary,
  type DatabaseBackupResult,
  validateBackupManifest,
} from "../domain/backup.types.js";
import {
  buildRetentionPlan,
  type RetentionPlanResult,
  type RetentionPolicyConfig,
} from "../domain/retention-planner.js";
import type { BackupStoragePort } from "../infrastructure/backup-storage.port.js";
import type { PgDumpExecutor } from "../infrastructure/pg-dump.runner.js";
import type { PlatformRegistryDiscoveryPort } from "../infrastructure/platform-registry-discovery.js";

const ACTIVE_BACKUP_DB_STATUSES = new Set(["ACTIVE", "READ_ONLY"]);

export interface BackupLogger {
  info(entry: Record<string, unknown>): void;
  warn(entry: Record<string, unknown>): void;
  error(entry: Record<string, unknown>): void;
}

export interface RunBackupOptions {
  readonly targetEnv: string | undefined;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly allowProductionBackup?: boolean;
  readonly neonBranchId?: string | null;
  readonly tempBaseDir?: string;
  readonly now?: Date;
}

export interface RunRetentionOptions {
  readonly targetEnv: string | undefined;
  readonly policy?: RetentionPolicyConfig;
  readonly execute?: boolean;
  readonly allowProductionRetention?: boolean;
  readonly now?: Date;
}

interface BackupTargetPlanItem {
  readonly domain: BackupDatabaseDomain;
  readonly dbKey: string;
  readonly expectedDatabaseName: string | null;
  readonly connectionUrl: string | null;
  readonly preflightError: BackupError | null;
}

const defaultLogger: BackupLogger = {
  info(entry) {
    process.stdout.write(`${JSON.stringify(entry)}\n`);
  },
  warn(entry) {
    process.stderr.write(`${JSON.stringify(entry)}\n`);
  },
  error(entry) {
    process.stderr.write(`${JSON.stringify(entry)}\n`);
  },
};

function buildBackupId(
  environment: BackupEnvironment,
  domain: BackupDatabaseDomain,
  dbKey: string,
  now: Date,
): string {
  const compactUtc = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "z")
    .toLowerCase();
  const rand = randomBytes(4).toString("hex");
  return `bkp_${environment}_${domain}_${dbKey}_${compactUtc}_${rand}`;
}

function buildStorageObjectKey(
  environment: BackupEnvironment,
  domain: BackupDatabaseDomain,
  dbKey: string,
  backupId: string,
  now: Date,
): string {
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  return assertSafeStorageObjectKey(
    `${environment}/${domain}/${dbKey}/${yyyy}/${mm}/${dd}/${backupId}.dump.enc`,
  );
}

export class DatabaseBackupService {
  private readonly logger: BackupLogger;

  constructor(
    private readonly discovery: PlatformRegistryDiscoveryPort,
    private readonly pgDump: PgDumpExecutor,
    private readonly storage: BackupStoragePort,
    logger?: BackupLogger,
    private readonly jobMonitor?: OperationalJobMonitor,
  ) {
    this.logger = logger ?? defaultLogger;
  }

  /**
   * Executes the full 11-step encrypted backup pipeline for Platform DB and every
   * active Business DB registered in `platform.tenant_databases`.
   */
  async runBackup(options: RunBackupOptions): Promise<BackupRunSummary> {
    const startedAt = options.now ?? new Date();
    const startMs = Date.now();
    const allowProduction = options.allowProductionBackup ?? false;
    const environment = assertBackupEnvironmentAllowed(options.targetEnv, allowProduction);

    const keyMaterial: ParsedBackupEncryptionKey = parseBackupEncryptionKey(
      options.env["BACKUP_ENCRYPTION_KEY"],
      options.env["BACKUP_ENCRYPTION_KEY_VERSION"] ?? "v1",
    );

    const platformConn = resolvePlatformBackupConnection(options.env, environment, allowProduction);
    const runId = `run_${environment}_${startedAt.toISOString().replace(/[-:.]/g, "").toLowerCase()}_${randomBytes(3).toString("hex")}`;

    this.logger.info({
      event: "BACKUP_RUN_STARTED",
      runId,
      environment,
      storageTarget: this.storage.targetType,
      platformTarget: platformConn.target.safeTargetLabel,
      encryptionKeyVersion: keyMaterial.keyVersion,
    });
    this.jobMonitor?.recordStarted({
      jobType: "backup",
      runId,
      environment,
      dbKey: "all",
      timestampUtc: startedAt.toISOString(),
    });

    const discoveredRows = await this.discovery.discoverBusinessDatabases(platformConn.rawUrl);
    const activeBusinessByKey = new Map<string, string>();
    const nonActiveKeys = new Set<string>();

    for (const row of discoveredRows) {
      const normalizedKey = validateBackupDbKey(row.dbKey);
      if (ACTIVE_BACKUP_DB_STATUSES.has(row.status.toUpperCase())) {
        activeBusinessByKey.set(normalizedKey, row.databaseName);
      } else {
        nonActiveKeys.add(normalizedKey);
      }
    }

    // Remove keys that have at least one active registration from skipped list
    for (const activeKey of activeBusinessByKey.keys()) {
      nonActiveKeys.delete(activeKey);
    }

    const targets: BackupTargetPlanItem[] = [
      {
        domain: "platform",
        dbKey: "platform",
        expectedDatabaseName: platformConn.target.databaseName,
        connectionUrl: platformConn.rawUrl,
        preflightError: null,
      },
    ];

    for (const [dbKey, expectedDbName] of [...activeBusinessByKey.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      try {
        const bizConn = resolveBusinessBackupConnection(
          options.env,
          dbKey,
          environment,
          allowProduction,
        );
        targets.push({
          domain: "business",
          dbKey,
          expectedDatabaseName: expectedDbName,
          connectionUrl: bizConn.rawUrl,
          preflightError: null,
        });
      } catch (error) {
        targets.push({
          domain: "business",
          dbKey,
          expectedDatabaseName: expectedDbName,
          connectionUrl: null,
          preflightError:
            error instanceof BackupError
              ? error
              : new BackupError(
                  "BACKUP_MISSING_DB_URL",
                  error instanceof Error ? error.message : String(error),
                ),
        });
      }
    }

    const results: DatabaseBackupResult[] = [];
    for (const item of targets) {
      const result = await this.backupSingleDatabase({
        runId,
        environment,
        item,
        keyMaterial,
        neonBranchId: options.neonBranchId ?? null,
        tempBaseDir: options.tempBaseDir,
        now: options.now,
      });
      results.push(result);
    }

    const totalSucceeded = results.filter((r) => r.status === "COMPLETED").length;
    const totalFailed = results.length - totalSucceeded;
    const overallStatus = totalFailed === 0 && results.length > 0 ? "COMPLETED" : "FAILED";
    const finishedAt = new Date();
    const summary: BackupRunSummary = {
      runId,
      environment,
      storageTarget: this.storage.targetType,
      startedAtUtc: startedAt.toISOString(),
      finishedAtUtc: finishedAt.toISOString(),
      durationMs: Math.max(0, Date.now() - startMs),
      totalDiscovered: targets.length,
      totalSucceeded,
      totalFailed,
      skippedNonActiveKeys: [...nonActiveKeys].sort(),
      overallStatus,
      results,
    };

    const logPayload = {
      event: overallStatus === "COMPLETED" ? "BACKUP_RUN_COMPLETED" : "BACKUP_RUN_FAILED",
      runId: summary.runId,
      environment: summary.environment,
      storageTarget: summary.storageTarget,
      totalDiscovered: summary.totalDiscovered,
      totalSucceeded: summary.totalSucceeded,
      totalFailed: summary.totalFailed,
      durationMs: summary.durationMs,
      overallStatus: summary.overallStatus,
    };

    if (overallStatus === "COMPLETED") {
      this.logger.info(logPayload);
      this.jobMonitor?.recordSucceeded({
        jobType: "backup",
        runId: summary.runId,
        environment: summary.environment,
        dbKey: "all",
        durationMs: summary.durationMs,
        totalTargets: summary.totalDiscovered,
        succeededTargets: summary.totalSucceeded,
        timestampUtc: summary.finishedAtUtc,
      });
    } else {
      this.logger.error(logPayload);
      const firstFailed = results.find((r) => r.status !== "COMPLETED");
      this.jobMonitor?.recordFailed({
        jobType: "backup",
        runId: summary.runId,
        environment: summary.environment,
        dbKey: firstFailed?.dbKey ?? "all",
        durationMs: summary.durationMs,
        totalTargets: summary.totalDiscovered,
        succeededTargets: summary.totalSucceeded,
        failedTargets: summary.totalFailed,
        errorCode: firstFailed?.errorCode ?? "BACKUP_FAILED",
        errorMessage: firstFailed?.errorMessage ?? "One or more database backups failed.",
        timestampUtc: summary.finishedAtUtc,
      });
    }

    return summary;
  }

  private async backupSingleDatabase(input: {
    readonly runId: string;
    readonly environment: BackupEnvironment;
    readonly item: BackupTargetPlanItem;
    readonly keyMaterial: ParsedBackupEncryptionKey;
    readonly neonBranchId: string | null;
    readonly tempBaseDir?: string;
    readonly now?: Date;
  }): Promise<DatabaseBackupResult> {
    const startedMs = Date.now();
    const { item, environment, keyMaterial } = input;

    if (item.preflightError || !item.connectionUrl) {
      const err =
        item.preflightError ??
        new BackupError("BACKUP_MISSING_DB_URL", `Missing connection URL for "${item.dbKey}".`);
      this.logger.error({
        event: "BACKUP_DB_FAILED",
        runId: input.runId,
        environment,
        databaseDomain: item.domain,
        dbKey: item.dbKey,
        databaseName: item.expectedDatabaseName ?? "<unknown>",
        errorCode: err.code,
        errorMessage: redactSensitiveBackupText(err.message),
      });
      return {
        databaseDomain: item.domain,
        dbKey: item.dbKey,
        databaseName: item.expectedDatabaseName ?? "<unknown>",
        status: "FAILED",
        verificationStatus: "FAILED",
        backupId: null,
        storageObjectKey: null,
        encryptedSizeBytes: null,
        encryptedSha256: null,
        tocEntryCount: null,
        durationMs: Math.max(0, Date.now() - startedMs),
        errorCode: err.code,
        errorMessage: redactSensitiveBackupText(err.message),
        manifest: null,
      };
    }

    const tempRoot = input.tempBaseDir ?? tmpdir();
    const workDir = await mkdtemp(join(tempRoot, "duwunstar-bkp-"));
    await chmod(workDir, 0o700).catch(() => undefined);

    const plaintextDumpPath = join(workDir, "backup.dump");
    const encryptedDumpPath = join(workDir, "backup.dump.enc");
    let resolvedDbName = item.expectedDatabaseName ?? item.dbKey;

    try {
      const timestamp = input.now ?? new Date();
      const metadata = await this.pgDump.inspectTargetMetadata(item.connectionUrl);
      if (metadata.databaseName.length > 0) {
        resolvedDbName = metadata.databaseName;
      }

      const backupId = buildBackupId(environment, item.domain, item.dbKey, timestamp);
      const storageObjectKey = buildStorageObjectKey(
        environment,
        item.domain,
        item.dbKey,
        backupId,
        timestamp,
      );

      const dumpResult = await this.pgDump.executeAndVerifyCustomDump(
        item.connectionUrl,
        plaintextDumpPath,
        metadata.postgresMajorVersion,
      );

      const encryptedResult = await encryptBackupFile(
        plaintextDumpPath,
        encryptedDumpPath,
        keyMaterial,
      );

      // Remove plaintext immediately after encryption (before network upload)
      await rm(plaintextDumpPath, { force: true });

      const manifest: BackupManifest = validateBackupManifest({
        schemaVersion: 1,
        backupId,
        environment,
        databaseDomain: item.domain,
        dbKey: item.dbKey,
        databaseName: resolvedDbName,
        neonBranchId: input.neonBranchId,
        createdAtUtc: timestamp.toISOString(),
        postgresVersion: metadata.postgresVersion,
        backupToolVersion: dumpResult.backupToolVersion,
        backupFormat: "pg_custom",
        schemaMigrationState: metadata.schemaMigrationState,
        plaintextSizeBytes: encryptedResult.plaintextSizeBytes,
        encryptedSizeBytes: encryptedResult.encryptedSizeBytes,
        plaintextSha256: encryptedResult.plaintextSha256,
        encryptedSha256: encryptedResult.encryptedSha256,
        encryptionAlgorithm: encryptedResult.algorithm,
        encryptionKeyVersion: encryptedResult.keyVersion,
        storageTarget: this.storage.targetType,
        storageObjectKey,
        tocEntryCount: dumpResult.tocEntryCount,
        verificationStatus: "VERIFIED",
        backupStatus: "COMPLETED",
      });

      await this.storage.saveBackup(encryptedDumpPath, manifest);
      await this.storage.verifyStoredBackup(manifest);

      const durationMs = Math.max(0, Date.now() - startedMs);
      this.logger.info({
        event: "BACKUP_DB_COMPLETED",
        runId: input.runId,
        backupId,
        environment,
        databaseDomain: item.domain,
        dbKey: item.dbKey,
        databaseName: resolvedDbName,
        storageTarget: this.storage.targetType,
        storageObjectKey,
        encryptedSizeBytes: manifest.encryptedSizeBytes,
        encryptedSha256: manifest.encryptedSha256,
        tocEntryCount: manifest.tocEntryCount,
        durationMs,
      });

      return {
        databaseDomain: item.domain,
        dbKey: item.dbKey,
        databaseName: resolvedDbName,
        status: "COMPLETED",
        verificationStatus: "VERIFIED",
        backupId,
        storageObjectKey,
        encryptedSizeBytes: manifest.encryptedSizeBytes,
        encryptedSha256: manifest.encryptedSha256,
        tocEntryCount: manifest.tocEntryCount,
        durationMs,
        errorCode: null,
        errorMessage: null,
        manifest,
      };
    } catch (error) {
      const code = error instanceof BackupError ? error.code : "BACKUP_DUMP_FAILED";
      const safeMessage = redactSensitiveBackupText(
        error instanceof Error ? error.message : String(error),
      );
      const durationMs = Math.max(0, Date.now() - startedMs);

      this.logger.error({
        event: "BACKUP_DB_FAILED",
        runId: input.runId,
        environment,
        databaseDomain: item.domain,
        dbKey: item.dbKey,
        databaseName: resolvedDbName,
        errorCode: code,
        errorMessage: safeMessage,
        durationMs,
      });

      return {
        databaseDomain: item.domain,
        dbKey: item.dbKey,
        databaseName: resolvedDbName,
        status: "FAILED",
        verificationStatus: "FAILED",
        backupId: null,
        storageObjectKey: null,
        encryptedSizeBytes: null,
        encryptedSha256: null,
        tocEntryCount: null,
        durationMs,
        errorCode: code,
        errorMessage: safeMessage,
        manifest: null,
      };
    } finally {
      // Guaranteed cleanup of plaintext + encrypted temporary workspace in all paths
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /**
   * Evaluates and optionally executes retention pruning. Defaults strictly to dry-run (`execute=false`).
   */
  async runRetention(options: RunRetentionOptions): Promise<RetentionPlanResult> {
    const environment = assertBackupEnvironmentAllowed(
      options.targetEnv,
      options.allowProductionRetention ?? false,
    );
    const execute = options.execute ?? false;
    const records = await this.storage.listBackupRecords(environment);
    const plan = buildRetentionPlan({
      environment,
      records,
      policy: options.policy,
      now: options.now,
      dryRun: !execute,
    });

    if (!execute || plan.candidatesForDeletion.length === 0) {
      this.logger.info({
        event: "BACKUP_RETENTION_PLANNED",
        environment,
        dryRun: true,
        totalInspected: plan.totalInspected,
        retainedCount: plan.retained.length,
        deletionCandidateCount: plan.candidatesForDeletion.length,
        protectedInvalidCount: plan.protectedInvalid.length,
      });
      return plan;
    }

    const deletedObjectKeys: string[] = [];
    for (const candidate of plan.candidatesForDeletion) {
      if (!candidate.manifest) {
        continue;
      }
      if (candidate.manifest.environment !== environment) {
        throw new BackupError(
          "BACKUP_RETENTION_UNSAFE",
          `Refusing cross-environment deletion of "${candidate.manifest.backupId}".`,
        );
      }
      await this.storage.deleteBackup(candidate.manifest, candidate.manifestObjectKey);
      deletedObjectKeys.push(candidate.manifest.storageObjectKey);
    }

    this.logger.info({
      event: "BACKUP_RETENTION_EXECUTED",
      environment,
      dryRun: false,
      totalInspected: plan.totalInspected,
      retainedCount: plan.retained.length,
      deletedCount: deletedObjectKeys.length,
      protectedInvalidCount: plan.protectedInvalid.length,
    });

    return {
      ...plan,
      dryRun: false,
      deletedObjectKeys,
    };
  }
}
