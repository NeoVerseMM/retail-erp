import { randomBytes } from "node:crypto";
import type { OperationalJobMonitor } from "../../../common/infrastructure/observability/operational-job-monitor.js";
import { redactSensitiveBackupText } from "../../database-backup/domain/backup.types.js";
import type { BackupLogger } from "../../database-backup/application/database-backup.service.js";
import { computeMigrationAdvisoryLockKey } from "../domain/advisory-lock.key.js";
import { evaluateRegistryBusinessDatabases } from "../domain/migration-registry.validator.js";
import {
  assertMigrationEnvironmentAllowed,
  resolveBusinessMigrationConnection,
  resolvePlatformMigrationConnection,
} from "../domain/migration-target-guard.js";
import {
  MigrationOrchestrationError,
  type DatabaseMigrationExecutionRecord,
  type MigrationDatabaseDomain,
  type MigrationEnvironment,
  type MigrationExecutionMode,
  type MigrationFailurePolicy,
  type MigrationLockStatus,
  type MultiDbMigrationRunSummary,
} from "../domain/migration.types.js";
import type { MigrationRegistryReaderPort } from "../infrastructure/migration-registry.reader.js";
import type {
  AdvisoryLockManagerPort,
  HeldAdvisoryLock,
} from "../infrastructure/pg-advisory-lock.manager.js";
import type { PrismaMigrationExecutorPort } from "../infrastructure/prisma-migration.executor.js";

export interface RunMultiDbMigrationOptions {
  readonly targetEnv: string | undefined;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly mode: MigrationExecutionMode;
  readonly failurePolicy?: MigrationFailurePolicy;
  readonly includePlatform?: boolean;
  readonly allowProductionMigration?: boolean;
  readonly now?: Date;
}

interface PlannedMigrationTarget {
  readonly domain: MigrationDatabaseDomain;
  readonly dbKey: string;
  readonly databaseName: string;
  readonly targetHost: string | null;
  readonly connectionUrl: string | null;
  readonly preflightError: MigrationOrchestrationError | null;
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

export class MultiDbMigrationService {
  private readonly logger: BackupLogger;

  constructor(
    private readonly registryReader: MigrationRegistryReaderPort,
    private readonly lockManager: AdvisoryLockManagerPort,
    private readonly executor: PrismaMigrationExecutorPort,
    logger?: BackupLogger,
    private readonly jobMonitor?: OperationalJobMonitor,
  ) {
    this.logger = logger ?? defaultLogger;
  }

  /**
   * Executes registry-driven, strictly sequential multi-database migration status checks
   * or deployments with per-database PostgreSQL advisory locking, failure isolation, and
   * post-migration RLS & role verification.
   */
  async execute(options: RunMultiDbMigrationOptions): Promise<MultiDbMigrationRunSummary> {
    const startedAt = options.now ?? new Date();
    const startMs = Date.now();
    const allowProduction = options.allowProductionMigration ?? false;
    const failurePolicy: MigrationFailurePolicy = options.failurePolicy ?? "stop-on-first-failure";
    const includePlatform = options.includePlatform ?? true;

    const environment = assertMigrationEnvironmentAllowed({
      rawEnvironment: options.targetEnv,
      nodeEnv: options.env["NODE_ENV"],
      allowProductionMigration: allowProduction,
    });

    const platformConn = resolvePlatformMigrationConnection(
      options.env,
      environment,
      allowProduction,
    );

    const runId = `mig_${environment}_${options.mode}_${startedAt.toISOString().replace(/[-:.]/g, "").toLowerCase()}_${randomBytes(3).toString("hex")}`;

    this.logger.info({
      event: "MIGRATION_RUN_STARTED",
      runId,
      environment,
      mode: options.mode,
      failurePolicy,
      executionOrder: "sequential",
      platformTarget: platformConn.target.safeTargetLabel,
    });
    this.jobMonitor?.recordStarted({
      jobType: "migration",
      runId,
      environment,
      dbKey: "all",
      timestampUtc: startedAt.toISOString(),
    });

    const results: DatabaseMigrationExecutionRecord[] = [];
    let haltedOnFailure = false;
    const effectiveNodeEnv = (
      options.env["NODE_ENV"] ?? (environment === "production" ? "production" : environment)
    ).trim();

    let platformValidatedCount = 0;

    if (includePlatform) {
      const platformTarget: PlannedMigrationTarget = {
        domain: "platform",
        dbKey: "platform",
        databaseName: platformConn.target.databaseName,
        targetHost: platformConn.target.host,
        connectionUrl: platformConn.rawUrl,
        preflightError: null,
      };
      platformValidatedCount = 1;
      const platformRecord = await this.processSingleTarget({
        runId,
        environment,
        mode: options.mode,
        nodeEnv: effectiveNodeEnv,
        target: platformTarget,
      });
      results.push(platformRecord);
      const isPlatformFailure =
        platformRecord.status === "FAILED" || platformRecord.status === "LOCK_CONTENTION";
      if (isPlatformFailure && failurePolicy === "stop-on-first-failure") {
        haltedOnFailure = true;
      }
    }

    let rawRegistrations: Awaited<
      ReturnType<MigrationRegistryReaderPort["readTenantDatabaseRegistrations"]>
    > = [];
    if (haltedOnFailure) {
      try {
        rawRegistrations = await this.registryReader.readTenantDatabaseRegistrations(
          platformConn.rawUrl,
        );
      } catch {
        rawRegistrations = [];
      }
    } else {
      rawRegistrations = await this.registryReader.readTenantDatabaseRegistrations(
        platformConn.rawUrl,
      );
    }
    const registryEval = evaluateRegistryBusinessDatabases(rawRegistrations);

    const businessTargets: PlannedMigrationTarget[] = [];

    for (const eligible of registryEval.eligibleTargets) {
      try {
        const bizConn = resolveBusinessMigrationConnection(
          options.env,
          eligible.dbKey,
          eligible.databaseName,
          environment,
          allowProduction,
        );
        businessTargets.push({
          domain: "business",
          dbKey: eligible.dbKey,
          databaseName: eligible.databaseName,
          targetHost: bizConn.target.host,
          connectionUrl: bizConn.rawUrl,
          preflightError: null,
        });
      } catch (error) {
        businessTargets.push({
          domain: "business",
          dbKey: eligible.dbKey,
          databaseName: eligible.databaseName,
          targetHost: null,
          connectionUrl: null,
          preflightError:
            error instanceof MigrationOrchestrationError
              ? error
              : new MigrationOrchestrationError(
                  "MIGRATION_MISSING_DB_URL",
                  error instanceof Error ? error.message : String(error),
                ),
        });
      }
    }

    const totalValidated =
      platformValidatedCount + businessTargets.filter((t) => t.preflightError === null).length;

    for (const target of businessTargets) {
      if (haltedOnFailure) {
        const skipNow = new Date().toISOString();
        const skippedRecord: DatabaseMigrationExecutionRecord = {
          runId,
          environment,
          databaseDomain: target.domain,
          dbKey: target.dbKey,
          databaseName: target.databaseName,
          targetHost: target.targetHost,
          mode: options.mode,
          status: "SKIPPED",
          pendingBeforeCount: null,
          appliedAfterCount: null,
          latestMigrationVersion: null,
          startedAtUtc: skipNow,
          completedAtUtc: skipNow,
          durationMs: 0,
          lock: null,
          verification: null,
          errorCode: null,
          errorMessage:
            "Skipped due to stop-on-first-failure policy after an earlier database failure.",
        };
        results.push(skippedRecord);
        this.logger.warn({
          event: "MIGRATION_DB_SKIPPED",
          runId,
          databaseDomain: target.domain,
          dbKey: target.dbKey,
          databaseName: target.databaseName,
        });
        continue;
      }

      const record = await this.processSingleTarget({
        runId,
        environment,
        mode: options.mode,
        nodeEnv: effectiveNodeEnv,
        target,
      });
      results.push(record);

      const isFailure = record.status === "FAILED" || record.status === "LOCK_CONTENTION";
      if (isFailure && failurePolicy === "stop-on-first-failure") {
        haltedOnFailure = true;
      }
    }

    const totalUpToDate = results.filter((r) => r.status === "UP_TO_DATE").length;
    const totalMigrated = results.filter((r) => r.status === "MIGRATED").length;
    const totalPending = results.filter((r) => r.status === "PENDING").length;
    const totalSkipped = results.filter((r) => r.status === "SKIPPED").length;
    const totalFailed = results.filter(
      (r) => r.status === "FAILED" || r.status === "LOCK_CONTENTION",
    ).length;

    const overallStatus = totalFailed === 0 && results.length > 0 ? "SUCCEEDED" : "FAILED";
    const completedAt = new Date();
    const summary: MultiDbMigrationRunSummary = {
      runId,
      environment,
      mode: options.mode,
      failurePolicy,
      executionOrder: "sequential",
      startedAtUtc: startedAt.toISOString(),
      completedAtUtc: completedAt.toISOString(),
      durationMs: Math.max(0, Date.now() - startMs),
      totalDiscovered: (includePlatform ? 1 : 0) + registryEval.totalDistinctDbKeys,
      totalEligible: (includePlatform ? 1 : 0) + businessTargets.length,
      totalExcluded: registryEval.excludedRegistrations.length,
      totalValidated,
      totalUpToDate,
      totalMigrated,
      totalPending,
      totalSkipped,
      totalFailed,
      overallStatus,
      excludedRegistrations: registryEval.excludedRegistrations,
      results,
    };

    const logEntry = {
      event: overallStatus === "SUCCEEDED" ? "MIGRATION_RUN_SUCCEEDED" : "MIGRATION_RUN_FAILED",
      runId: summary.runId,
      environment: summary.environment,
      mode: summary.mode,
      failurePolicy: summary.failurePolicy,
      totalDiscovered: summary.totalDiscovered,
      totalEligible: summary.totalEligible,
      totalExcluded: summary.totalExcluded,
      totalValidated: summary.totalValidated,
      totalUpToDate: summary.totalUpToDate,
      totalMigrated: summary.totalMigrated,
      totalPending: summary.totalPending,
      totalSkipped: summary.totalSkipped,
      totalFailed: summary.totalFailed,
      durationMs: summary.durationMs,
      overallStatus: summary.overallStatus,
    };

    if (overallStatus === "SUCCEEDED") {
      this.logger.info(logEntry);
      this.jobMonitor?.recordSucceeded({
        jobType: "migration",
        runId: summary.runId,
        environment: summary.environment,
        dbKey: "all",
        durationMs: summary.durationMs,
        totalTargets: summary.totalEligible,
        succeededTargets: summary.totalUpToDate + summary.totalMigrated + summary.totalPending,
        timestampUtc: summary.completedAtUtc,
      });
    } else {
      this.logger.error(logEntry);
      const firstFailed = results.find(
        (r) => r.status === "FAILED" || r.status === "LOCK_CONTENTION",
      );
      this.jobMonitor?.recordFailed({
        jobType: "migration",
        runId: summary.runId,
        environment: summary.environment,
        dbKey: firstFailed?.dbKey ?? "all",
        durationMs: summary.durationMs,
        totalTargets: summary.totalEligible,
        succeededTargets: summary.totalUpToDate + summary.totalMigrated + summary.totalPending,
        failedTargets: summary.totalFailed,
        errorCode: firstFailed?.errorCode ?? "MIGRATION_FAILED",
        errorMessage: firstFailed?.errorMessage ?? "One or more database migrations failed.",
        timestampUtc: summary.completedAtUtc,
      });
    }

    return summary;
  }

  private async processSingleTarget(input: {
    readonly runId: string;
    readonly environment: MigrationEnvironment;
    readonly mode: MigrationExecutionMode;
    readonly nodeEnv: string;
    readonly target: PlannedMigrationTarget;
  }): Promise<DatabaseMigrationExecutionRecord> {
    const startedAt = new Date();
    const startMs = Date.now();
    const { target, runId, environment, mode, nodeEnv } = input;

    if (target.preflightError || !target.connectionUrl) {
      const err =
        target.preflightError ??
        new MigrationOrchestrationError(
          "MIGRATION_MISSING_DB_URL",
          `Missing direct migration connection URL for "${target.dbKey}".`,
        );
      return this.finalizeErrorRecord({
        runId,
        environment,
        mode,
        target,
        startedAt,
        startMs,
        status: "FAILED",
        pendingBeforeCount: null,
        lock: null,
        verification: null,
        errorCode: err.code,
        errorMessage: err.message,
      });
    }

    const lockKey = computeMigrationAdvisoryLockKey(
      target.domain,
      target.dbKey,
      target.databaseName,
    );

    let heldLock: HeldAdvisoryLock | null = null;
    let lockStatus: MigrationLockStatus = {
      lockClassId: lockKey.classId,
      lockObjectId: lockKey.objectId,
      acquired: false,
      released: false,
    };
    let pendingBeforeCount: number | null = null;

    const releaseLockIfHeld = async (): Promise<void> => {
      if (!heldLock) {
        return;
      }
      const lockToRelease = heldLock;
      heldLock = null;
      const unlocked = await lockToRelease.release().catch(() => false);
      lockStatus = { ...lockStatus, released: unlocked };
    };

    try {
      // Acquire per-DB advisory lock before deploy (in status mode we inspect read-only
      // without blocking an active migration).
      if (mode === "deploy") {
        heldLock = await this.lockManager.tryAcquire(target.connectionUrl, lockKey);
        if (!heldLock) {
          return this.finalizeErrorRecord({
            runId,
            environment,
            mode,
            target,
            startedAt,
            startMs,
            status: "LOCK_CONTENTION",
            pendingBeforeCount: null,
            lock: lockStatus,
            verification: null,
            errorCode: "MIGRATION_LOCK_CONTENTION",
            errorMessage: `Another migration process already holds advisory lock (${lockKey.classId}, ${lockKey.objectId}) for "${target.dbKey}" (${target.databaseName}).`,
          });
        }
        lockStatus = {
          lockClassId: lockKey.classId,
          lockObjectId: lockKey.objectId,
          acquired: true,
          released: false,
        };
      }

      const preState = await this.executor.inspectMigrationState(
        target.connectionUrl,
        target.domain,
      );
      pendingBeforeCount = preState.pendingMigrations.length;

      if (preState.failedMigrations.length > 0) {
        await releaseLockIfHeld();
        return this.finalizeErrorRecord({
          runId,
          environment,
          mode,
          target,
          startedAt,
          startMs,
          status: "FAILED",
          pendingBeforeCount,
          lock: mode === "deploy" ? lockStatus : null,
          verification: null,
          errorCode: "MIGRATION_VERIFICATION_FAILED",
          errorMessage: `Database "${target.databaseName}" has unresolved failed migration(s): [${preState.failedMigrations.join(", ")}]. Resolve manually before re-running.`,
        });
      }

      if (mode === "status") {
        const verification = await this.executor.verifyPostMigrationInvariants(
          target.connectionUrl,
          target.domain,
        );
        const status =
          pendingBeforeCount > 0 ? "PENDING" : verification.passed ? "UP_TO_DATE" : "FAILED";
        const completedAt = new Date();
        const record: DatabaseMigrationExecutionRecord = {
          runId,
          environment,
          databaseDomain: target.domain,
          dbKey: target.dbKey,
          databaseName: target.databaseName,
          targetHost: target.targetHost,
          mode,
          status,
          pendingBeforeCount,
          appliedAfterCount: verification.appliedMigrationCount,
          latestMigrationVersion: verification.latestMigration,
          startedAtUtc: startedAt.toISOString(),
          completedAtUtc: completedAt.toISOString(),
          durationMs: Math.max(0, Date.now() - startMs),
          lock: null,
          verification,
          errorCode: status === "FAILED" ? "MIGRATION_VERIFICATION_FAILED" : null,
          errorMessage: status === "FAILED" ? verification.failureReason : null,
        };
        this.logger.info({
          event: "MIGRATION_DB_STATUS",
          runId,
          databaseDomain: target.domain,
          dbKey: target.dbKey,
          databaseName: target.databaseName,
          status: record.status,
          pendingBeforeCount,
          appliedAfterCount: record.appliedAfterCount,
          durationMs: record.durationMs,
        });
        return record;
      }

      // Deploy mode: apply only when pending migrations exist; still verify invariants even when already up to date.
      const hadPending = pendingBeforeCount > 0;
      if (hadPending) {
        await this.executor.deployMigrations(target.connectionUrl, target.domain, nodeEnv);
      }

      const verification = await this.executor.verifyPostMigrationInvariants(
        target.connectionUrl,
        target.domain,
      );

      if (!verification.passed) {
        await releaseLockIfHeld();
        return this.finalizeErrorRecord({
          runId,
          environment,
          mode,
          target,
          startedAt,
          startMs,
          status: "FAILED",
          pendingBeforeCount,
          lock: lockStatus,
          verification,
          errorCode: "MIGRATION_VERIFICATION_FAILED",
          errorMessage:
            verification.failureReason ?? "Post-migration invariant verification failed.",
        });
      }

      await releaseLockIfHeld();

      const finalStatus = hadPending ? "MIGRATED" : "UP_TO_DATE";
      const completedAt = new Date();
      const record: DatabaseMigrationExecutionRecord = {
        runId,
        environment,
        databaseDomain: target.domain,
        dbKey: target.dbKey,
        databaseName: target.databaseName,
        targetHost: target.targetHost,
        mode,
        status: finalStatus,
        pendingBeforeCount,
        appliedAfterCount: verification.appliedMigrationCount,
        latestMigrationVersion: verification.latestMigration,
        startedAtUtc: startedAt.toISOString(),
        completedAtUtc: completedAt.toISOString(),
        durationMs: Math.max(0, Date.now() - startMs),
        lock: lockStatus,
        verification,
        errorCode: null,
        errorMessage: null,
      };

      this.logger.info({
        event: finalStatus === "MIGRATED" ? "MIGRATION_DB_MIGRATED" : "MIGRATION_DB_UP_TO_DATE",
        runId,
        databaseDomain: target.domain,
        dbKey: target.dbKey,
        databaseName: target.databaseName,
        pendingBeforeCount,
        appliedAfterCount: verification.appliedMigrationCount,
        latestMigrationVersion: verification.latestMigration,
        durationMs: record.durationMs,
      });

      return record;
    } catch (error) {
      await releaseLockIfHeld();
      const code =
        error instanceof MigrationOrchestrationError ? error.code : "MIGRATION_EXECUTION_FAILED";
      const msg = redactSensitiveBackupText(error instanceof Error ? error.message : String(error));
      return this.finalizeErrorRecord({
        runId,
        environment,
        mode,
        target,
        startedAt,
        startMs,
        status: "FAILED",
        pendingBeforeCount,
        lock: mode === "deploy" ? lockStatus : null,
        verification: null,
        errorCode: code,
        errorMessage: msg,
      });
    } finally {
      await releaseLockIfHeld();
    }
  }

  private finalizeErrorRecord(input: {
    readonly runId: string;
    readonly environment: MigrationEnvironment;
    readonly mode: MigrationExecutionMode;
    readonly target: PlannedMigrationTarget;
    readonly startedAt: Date;
    readonly startMs: number;
    readonly status: "FAILED" | "LOCK_CONTENTION";
    readonly pendingBeforeCount: number | null;
    readonly lock: MigrationLockStatus | null;
    readonly verification: DatabaseMigrationExecutionRecord["verification"];
    readonly errorCode: string;
    readonly errorMessage: string;
  }): DatabaseMigrationExecutionRecord {
    const completedAt = new Date();
    const safeMessage = redactSensitiveBackupText(input.errorMessage);
    const record: DatabaseMigrationExecutionRecord = {
      runId: input.runId,
      environment: input.environment,
      databaseDomain: input.target.domain,
      dbKey: input.target.dbKey,
      databaseName: input.target.databaseName,
      targetHost: input.target.targetHost,
      mode: input.mode,
      status: input.status,
      pendingBeforeCount: input.pendingBeforeCount,
      appliedAfterCount: input.verification?.appliedMigrationCount ?? null,
      latestMigrationVersion: input.verification?.latestMigration ?? null,
      startedAtUtc: input.startedAt.toISOString(),
      completedAtUtc: completedAt.toISOString(),
      durationMs: Math.max(0, Date.now() - input.startMs),
      lock: input.lock,
      verification: input.verification,
      errorCode: input.errorCode,
      errorMessage: safeMessage,
    };

    this.logger.error({
      event:
        input.status === "LOCK_CONTENTION" ? "MIGRATION_DB_LOCK_CONTENTION" : "MIGRATION_DB_FAILED",
      runId: input.runId,
      databaseDomain: input.target.domain,
      dbKey: input.target.dbKey,
      databaseName: input.target.databaseName,
      errorCode: input.errorCode,
      errorMessage: safeMessage,
      durationMs: record.durationMs,
    });

    return record;
  }
}
