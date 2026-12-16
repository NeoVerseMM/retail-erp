import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OperationalJobMonitor } from "../../../common/infrastructure/observability/operational-job-monitor.js";
import { decryptBackupFile, parseBackupEncryptionKey } from "../domain/backup-crypto.js";
import {
  BackupError,
  validateBackupManifest,
  type BackupManifest,
} from "../domain/backup.types.js";
import {
  assertDestinationReadyForRestore,
  resolveRestoreDestinationConnection,
} from "../domain/restore-target-guard.js";
import {
  RestoreError,
  type BusinessInvariantVerification,
  type DatabaseRestoreReport,
  type FullEnvironmentRestoreReport,
  type PlatformInvariantVerification,
  type RestoreInvariantCheck,
  type RpoRtoMeasurement,
} from "../domain/restore.types.js";
import type { BackupStoragePort } from "../infrastructure/backup-storage.port.js";
import type { PgRestoreExecutor } from "../infrastructure/pg-restore.runner.js";
import type {
  ExpectedBaselineCounts,
  RestoreInvariantVerifierPort,
} from "../infrastructure/restore-invariant.verifier.js";
import type { BackupLogger } from "./database-backup.service.js";

export interface RestoreSingleDatabaseOptions {
  readonly rawManifest: unknown;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly explicitAllowlist?: ReadonlySet<string>;
  readonly runtimeAppConnectionUrl?: string;
  readonly sampleTenantId?: string;
  readonly sourceAdminUrlForParity?: string;
  readonly parityTables?: readonly string[];
  readonly expectedBaseline?: ExpectedBaselineCounts;
  readonly lastWriteBeforeIncidentUtc?: string;
  readonly tempBaseDir?: string;
}

export interface RestoreFullEnvironmentOptions {
  readonly rawPlatformManifest: unknown;
  readonly rawBusinessManifests: readonly unknown[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly explicitAllowlist?: ReadonlySet<string>;
  readonly platformRuntimeAppUrl?: string;
  readonly businessRuntimeAppUrlsByDbKey?: ReadonlyMap<string, string>;
  readonly expectedBaseline?: ExpectedBaselineCounts;
  readonly tempBaseDir?: string;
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

function buildRestoreId(manifest: BackupManifest, now: Date): string {
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "z")
    .toLowerCase();
  return `rst_${manifest.databaseDomain}_${manifest.dbKey}_${stamp}_${randomBytes(3).toString("hex")}`;
}

export class DatabaseRestoreService {
  private readonly logger: BackupLogger;

  constructor(
    private readonly storage: BackupStoragePort,
    private readonly pgRestore: PgRestoreExecutor,
    private readonly verifier: RestoreInvariantVerifierPort,
    logger?: BackupLogger,
    private readonly jobMonitor?: OperationalJobMonitor,
  ) {
    this.logger = logger ?? defaultLogger;
  }

  /**
   * Executes the full 13-step isolated restore pipeline with guaranteed plaintext cleanup
   * in every success and failure path, strict invariant verification, and measured RPO/RTO.
   */
  async restoreDatabase(options: RestoreSingleDatabaseOptions): Promise<DatabaseRestoreReport> {
    const recoveryStartedAt = new Date();
    const recoveryStartMs = Date.now();

    // Steps 1-2: Load and validate backup manifest
    let manifest: BackupManifest;
    try {
      manifest = validateBackupManifest(options.rawManifest);
    } catch (error) {
      throw new RestoreError(
        "RESTORE_MANIFEST_INVALID",
        error instanceof Error ? error.message : String(error),
      );
    }

    if (manifest.backupStatus !== "COMPLETED" || manifest.verificationStatus !== "VERIFIED") {
      throw new RestoreError(
        "RESTORE_MANIFEST_INVALID",
        `Refusing restore of unverified/incomplete backup "${manifest.backupId}" (status=${manifest.backupStatus}, verification=${manifest.verificationStatus}).`,
      );
    }

    // Step 3: Validate encryption key & destination target safety BEFORE touching disk or DB
    const keyMaterial = parseBackupEncryptionKey(
      options.env["BACKUP_ENCRYPTION_KEY"],
      manifest.encryptionKeyVersion,
    );

    const destination = resolveRestoreDestinationConnection(
      options.env,
      manifest,
      options.explicitAllowlist,
    );

    const restoreId = buildRestoreId(manifest, recoveryStartedAt);
    this.logger.info({
      event: "RESTORE_STARTED",
      restoreId,
      backupId: manifest.backupId,
      databaseDomain: manifest.databaseDomain,
      dbKey: manifest.dbKey,
      sourceDatabaseName: manifest.databaseName,
      destinationTarget: destination.target.safeTargetLabel,
    });
    this.jobMonitor?.recordStarted({
      jobType: "restore",
      runId: restoreId,
      environment: manifest.environment,
      dbKey: manifest.dbKey,
      totalTargets: 1,
      timestampUtc: recoveryStartedAt.toISOString(),
    });

    const tempRoot = options.tempBaseDir ?? tmpdir();
    const workDir = await mkdtemp(join(tempRoot, "duwunstar-rst-"));
    await chmod(workDir, 0o700).catch(() => undefined);

    const downloadedEncryptedPath = join(workDir, "artifact.dump.enc");
    const decryptedPlaintextPath = join(workDir, "artifact.dump");

    try {
      // Step 4-6: Download encrypted artifact, verify SHA-256, and decrypt with AES-256-GCM
      await this.storage.downloadArtifact(manifest.storageObjectKey, downloadedEncryptedPath);

      const decResult = await decryptBackupFile(
        downloadedEncryptedPath,
        decryptedPlaintextPath,
        keyMaterial,
        {
          expectedEncryptedSha256: manifest.encryptedSha256,
          expectedKeyVersion: manifest.encryptionKeyVersion,
        },
      );

      if (
        decResult.plaintextSha256 !== manifest.plaintextSha256 ||
        decResult.plaintextSizeBytes !== manifest.plaintextSizeBytes
      ) {
        throw new BackupError(
          "BACKUP_CHECKSUM_MISMATCH",
          "Decrypted plaintext dump does not match manifest plaintext SHA-256 or byte size.",
        );
      }

      // Step 7-8: Validate pg_restore archive & PG version compatibility
      const archiveCheck = await this.pgRestore.validateArchive(decryptedPlaintextPath);

      // Step 9: Inspect live destination DB (must match identity, be empty, and be PG-compatible)
      const destInspection = await this.pgRestore.inspectDestination(destination.rawUrl);
      assertDestinationReadyForRestore({
        expectedDatabaseName: destination.target.databaseName,
        sourceDatabaseName: manifest.databaseName,
        backupPostgresVersion: manifest.postgresVersion,
        inspection: destInspection,
      });

      // Step 10: Execute isolated pg_restore + canonical least-privilege grants
      const restoreExecStartMs = Date.now();
      await this.pgRestore.executeRestoreAndApplyGrants(
        destination.rawUrl,
        decryptedPlaintextPath,
        manifest.databaseDomain,
        archiveCheck.archivePgMajorVersion,
        destInspection.serverMajorVersion,
      );
      const restoreDurationMs = Math.max(0, Date.now() - restoreExecStartMs);

      // Remove plaintext dump immediately after pg_restore finishes
      await rm(decryptedPlaintextPath, { force: true });

      // Step 11: Post-restore invariant verification
      const verifyStartMs = Date.now();
      const roleSeparation = await this.verifier.verifyRoleSeparation(destination.rawUrl);

      let platformInvariants: PlatformInvariantVerification | undefined;
      let businessInvariants: BusinessInvariantVerification | undefined;

      if (manifest.databaseDomain === "platform") {
        platformInvariants = await this.verifier.verifyPlatformDatabase(
          destination.rawUrl,
          options.runtimeAppConnectionUrl,
          options.expectedBaseline,
        );
      } else {
        businessInvariants = await this.verifier.verifyBusinessDatabase(
          destination.rawUrl,
          options.runtimeAppConnectionUrl,
          options.sampleTenantId,
          options.expectedBaseline,
        );
      }

      let rowCountParityChecks: readonly RestoreInvariantCheck[] = [];
      if (
        options.sourceAdminUrlForParity &&
        options.parityTables &&
        options.parityTables.length > 0
      ) {
        rowCountParityChecks = await this.verifier.verifyRowCountParity(
          options.sourceAdminUrlForParity,
          destination.rawUrl,
          manifest.databaseDomain,
          options.parityTables,
        );
      }

      const verificationDurationMs = Math.max(0, Date.now() - verifyStartMs);
      const recoveryCompletedAt = new Date();
      const totalRecoveryDurationMs = Math.max(0, Date.now() - recoveryStartMs);

      const backupCreatedMs = Date.parse(manifest.createdAtUtc);
      const backupAgeAtRecoveryMs = Math.max(0, recoveryStartedAt.getTime() - backupCreatedMs);
      const measuredDataLossWindowMs = options.lastWriteBeforeIncidentUtc
        ? Math.max(0, Date.parse(options.lastWriteBeforeIncidentUtc) - backupCreatedMs)
        : null;

      const rpoRto: RpoRtoMeasurement = {
        environmentType: "local_lab_drill",
        backupCreatedAtUtc: manifest.createdAtUtc,
        backupCompletedAtUtc: manifest.createdAtUtc,
        recoveryStartedAtUtc: recoveryStartedAt.toISOString(),
        recoveryCompletedAtUtc: recoveryCompletedAt.toISOString(),
        restoreDurationMs,
        verificationDurationMs,
        totalRecoveryDurationMs,
        backupAgeAtRecoveryMs,
        measuredDataLossWindowMs,
      };

      const domainPassed =
        manifest.databaseDomain === "platform"
          ? Boolean(platformInvariants?.passed)
          : Boolean(businessInvariants?.passed);
      const parityPassed = rowCountParityChecks.every((c) => c.passed);
      const allPassed = roleSeparation.passed && domainPassed && parityPassed;

      const failedChecks = [
        ...roleSeparation.checks.filter((c) => !c.passed),
        ...(platformInvariants?.checks.filter((c) => !c.passed) ?? []),
        ...(businessInvariants?.checks.filter((c) => !c.passed) ?? []),
        ...rowCountParityChecks.filter((c) => !c.passed),
      ];

      const report: DatabaseRestoreReport = {
        restoreId,
        backupId: manifest.backupId,
        sourceEnvironment: manifest.environment,
        databaseDomain: manifest.databaseDomain,
        dbKey: manifest.dbKey,
        sourceDatabaseName: manifest.databaseName,
        destinationDatabaseName: destInspection.databaseName,
        status: allPassed ? "VERIFIED" : "FAILED",
        tocEntryCount: archiveCheck.tocEntryCount,
        postgresVersion: destInspection.serverVersion,
        rpoRto,
        roleSeparation,
        ...(platformInvariants ? { platformInvariants } : {}),
        ...(businessInvariants ? { businessInvariants } : {}),
        rowCountParityChecks,
        manifest,
        errorCode: allPassed ? null : "RESTORE_INVARIANT_FAILED",
        errorMessage: allPassed
          ? null
          : `Post-restore invariant check(s) failed: ${failedChecks.map((c) => `${c.name}(${c.detail})`).join("; ")}`,
      };

      if (allPassed) {
        this.logger.info({
          event: "RESTORE_VERIFIED",
          restoreId,
          backupId: manifest.backupId,
          destinationDatabaseName: destInspection.databaseName,
          restoreDurationMs,
          verificationDurationMs,
          totalRecoveryDurationMs,
        });
        this.jobMonitor?.recordSucceeded({
          jobType: "restore",
          runId: restoreId,
          environment: manifest.environment,
          dbKey: manifest.dbKey,
          durationMs: totalRecoveryDurationMs,
          totalTargets: 1,
          succeededTargets: 1,
          timestampUtc: recoveryCompletedAt.toISOString(),
        });
      } else {
        this.logger.error({
          event: "RESTORE_INVARIANT_FAILED",
          restoreId,
          backupId: manifest.backupId,
          destinationDatabaseName: destInspection.databaseName,
          failedChecks: failedChecks.map((c) => c.name),
        });
        this.jobMonitor?.recordFailed({
          jobType: "restore",
          runId: restoreId,
          environment: manifest.environment,
          dbKey: manifest.dbKey,
          durationMs: totalRecoveryDurationMs,
          totalTargets: 1,
          succeededTargets: 0,
          failedTargets: 1,
          errorCode: report.errorCode ?? "RESTORE_INVARIANT_FAILED",
          errorMessage: report.errorMessage,
          timestampUtc: recoveryCompletedAt.toISOString(),
        });
      }

      return report;
    } catch (error) {
      const errorCode =
        error instanceof RestoreError || error instanceof BackupError
          ? error.code
          : "RESTORE_FAILED";
      this.jobMonitor?.recordFailed({
        jobType: "restore",
        runId: restoreId,
        environment: manifest.environment,
        dbKey: manifest.dbKey,
        durationMs: Math.max(0, Date.now() - recoveryStartMs),
        totalTargets: 1,
        succeededTargets: 0,
        failedTargets: 1,
        errorCode,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      // Step 13: Guaranteed cleanup of temporary plaintext & downloaded encrypted artifacts
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /**
   * Restores a complete isolated environment (Platform DB + every registered Business DB)
   * and verifies cross-database tenant routing parity.
   */
  async restoreFullEnvironment(
    options: RestoreFullEnvironmentOptions,
  ): Promise<FullEnvironmentRestoreReport> {
    const startedAt = new Date();
    const startMs = Date.now();
    const restoreRunId = `rstrun_${startedAt.toISOString().replace(/[-:.]/g, "").toLowerCase()}_${randomBytes(3).toString("hex")}`;

    const platformReport = await this.restoreDatabase({
      rawManifest: options.rawPlatformManifest,
      env: options.env,
      explicitAllowlist: options.explicitAllowlist,
      runtimeAppConnectionUrl: options.platformRuntimeAppUrl,
      expectedBaseline: options.expectedBaseline,
      tempBaseDir: options.tempBaseDir,
    });

    const businessReports: DatabaseRestoreReport[] = [];
    const restoredByKey = new Map<string, string>();

    for (const rawBizManifest of options.rawBusinessManifests) {
      const validated = validateBackupManifest(rawBizManifest);
      const report = await this.restoreDatabase({
        rawManifest: validated,
        env: options.env,
        explicitAllowlist: options.explicitAllowlist,
        runtimeAppConnectionUrl: options.businessRuntimeAppUrlsByDbKey?.get(validated.dbKey),
        expectedBaseline: options.expectedBaseline,
        tempBaseDir: options.tempBaseDir,
      });
      businessReports.push(report);
      if (report.status === "VERIFIED") {
        restoredByKey.set(report.dbKey.toLowerCase(), report.destinationDatabaseName);
      }
    }

    const platformInvariants = platformReport.platformInvariants;
    const tenantRouting = platformInvariants
      ? this.verifier.verifyTenantRouting(platformInvariants, restoredByKey)
      : {
          passed: false,
          verifiedDbKeys: [],
          missingDbKeys: [],
          mismatchedDatabaseNames: [],
          checks: [
            {
              name: "platform_invariants_missing",
              passed: false,
              detail: "Platform invariants unavailable for routing verification.",
            },
          ],
        };

    const allVerified =
      platformReport.status === "VERIFIED" &&
      businessReports.length > 0 &&
      businessReports.every((r) => r.status === "VERIFIED") &&
      tenantRouting.passed;

    const finishedAt = new Date();
    return {
      restoreRunId,
      status: allVerified ? "VERIFIED" : "FAILED",
      startedAtUtc: startedAt.toISOString(),
      finishedAtUtc: finishedAt.toISOString(),
      totalDurationMs: Math.max(0, Date.now() - startMs),
      platformReport,
      businessReports,
      tenantRouting,
    };
  }
}
