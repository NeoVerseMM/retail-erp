import { describe, expect, it, vi } from "vitest";
import { DatabaseBackupService } from "../../../modules/database-backup/application/database-backup.service.js";
import type { BackupStoragePort } from "../../../modules/database-backup/infrastructure/backup-storage.port.js";
import type { PgDumpExecutor } from "../../../modules/database-backup/infrastructure/pg-dump.runner.js";
import type { PlatformRegistryDiscoveryPort } from "../../../modules/database-backup/infrastructure/platform-registry-discovery.js";
import { MultiDbMigrationService } from "../../../modules/database-migration/application/multi-db-migration.service.js";
import type { MigrationRegistryReaderPort } from "../../../modules/database-migration/infrastructure/migration-registry.reader.js";
import type { AdvisoryLockManagerPort } from "../../../modules/database-migration/infrastructure/pg-advisory-lock.manager.js";
import type { PrismaMigrationExecutorPort } from "../../../modules/database-migration/infrastructure/prisma-migration.executor.js";
import { MetricsRegistryService } from "./metrics-registry.service.js";
import {
  classifyOperationalJobFailure,
  OperationalJobMonitor,
  type OperationalJobEvent,
} from "./operational-job-monitor.js";

describe("OperationalJobMonitor", () => {
  it("tracks backup, restore, and migration lifecycle events, durations, last success, and failure classifications", () => {
    const metrics = new MetricsRegistryService();
    const monitor = new OperationalJobMonitor(metrics);
    const receivedEvents: OperationalJobEvent[] = [];
    monitor.registerSink({
      onJobEvent: (event) => receivedEvents.push(event),
    });

    monitor.recordStarted({
      jobType: "backup",
      runId: "run_dev_1",
      environment: "development",
      dbKey: "duwunstardev",
      totalTargets: 2,
      timestampUtc: "2026-12-16T10:00:00.000Z",
    });
    monitor.recordSucceeded({
      jobType: "backup",
      runId: "run_dev_1",
      environment: "development",
      dbKey: "duwunstardev",
      durationMs: 4250,
      totalTargets: 2,
      succeededTargets: 2,
      timestampUtc: "2026-12-16T10:00:04.250Z",
    });

    monitor.recordStarted({
      jobType: "migration",
      runId: "mig_dev_2",
      environment: "development",
      dbKey: "duwunstardev",
      totalTargets: 2,
      timestampUtc: "2026-12-16T10:05:00.000Z",
    });
    monitor.recordFailed({
      jobType: "migration",
      runId: "mig_dev_2",
      environment: "development",
      dbKey: "duwunstardev",
      durationMs: 850,
      totalTargets: 2,
      succeededTargets: 1,
      failedTargets: 1,
      errorCode: "MIGRATION_LOCK_CONTENTION",
      errorMessage:
        "Advisory lock busy on postgresql://retail_erp_migrator:secret@localhost:5432/duwunstardev",
      timestampUtc: "2026-12-16T10:05:00.850Z",
    });

    const snapshot = monitor.getSnapshot();
    expect(snapshot.backup).toMatchObject({
      totalStarted: 1,
      totalSucceeded: 1,
      totalFailed: 0,
      consecutiveFailures: 0,
      lastStatus: "succeeded",
      lastRunId: "run_dev_1",
      lastSucceededAtUtc: "2026-12-16T10:00:04.250Z",
      lastDurationMs: 4250,
      lastFailureClassification: "NONE",
    });
    expect(snapshot.migration).toMatchObject({
      totalStarted: 1,
      totalSucceeded: 0,
      totalFailed: 1,
      consecutiveFailures: 1,
      lastStatus: "failed",
      lastRunId: "mig_dev_2",
      lastFailedAtUtc: "2026-12-16T10:05:00.850Z",
      lastDurationMs: 850,
      lastFailureClassification: "LOCK_CONTENTION",
    });
    expect(snapshot.restore.lastStatus).toBe("never_run");

    // Verify secret redaction in emitted failed event
    const failedEvent = receivedEvents.find((e) => e.phase === "failed");
    expect(failedEvent?.safeSummary).not.toContain("secret");
    expect(failedEvent?.safeSummary).toContain("postgresql://[REDACTED]");

    // Verify MetricsRegistryService synchronization & Prometheus output
    const metricSnap = metrics.getSnapshot();
    expect(metricSnap.operationalJobs.backup.totalSucceeded).toBe(1);
    expect(metricSnap.operationalJobs.migration.totalFailed).toBe(1);
    expect(metricSnap.operationalJobs.migration.lastFailureClassification).toBe("LOCK_CONTENTION");

    const prom = metrics.formatPrometheus();
    expect(prom).toContain(
      'retail_erp_operational_job_runs_total{job_type="backup",status="succeeded"} 1',
    );
    expect(prom).toContain(
      'retail_erp_operational_job_runs_total{job_type="migration",status="failed"} 1',
    );
    expect(prom).toContain(
      'retail_erp_operational_job_last_success_timestamp_seconds{job_type="backup"}',
    );
  });

  it("isolates throwing sinks and throwing metrics registries so jobs never crash", () => {
    const brokenMetrics = {
      recordOperationalJobEvent: vi.fn(() => {
        throw new Error("Telemetry backend crashed");
      }),
    } as unknown as MetricsRegistryService;
    const monitor = new OperationalJobMonitor(brokenMetrics);
    monitor.registerSink({
      onJobEvent: () => {
        throw new Error("Sink exploded");
      },
    });

    expect(() =>
      monitor.recordStarted({
        jobType: "restore",
        runId: "rst_1",
        environment: "test",
        dbKey: "duwunstar_test",
      }),
    ).not.toThrow();

    expect(() =>
      monitor.recordSucceeded({
        jobType: "restore",
        runId: "rst_1",
        environment: "test",
        dbKey: "duwunstar_test",
        durationMs: 1200,
      }),
    ).not.toThrow();
  });

  it("classifies operational job failure reasons accurately", () => {
    expect(classifyOperationalJobFailure("MIGRATION_LOCK_CONTENTION")).toBe("LOCK_CONTENTION");
    expect(classifyOperationalJobFailure("BACKUP_CHECKSUM_MISMATCH")).toBe("CHECKSUM_MISMATCH");
    expect(classifyOperationalJobFailure("BACKUP_DECRYPTION_FAILED")).toBe("ENCRYPTION_ERROR");
    expect(classifyOperationalJobFailure("BACKUP_S3_UPLOAD_FAILED")).toBe("STORAGE_ERROR");
    expect(classifyOperationalJobFailure("RESTORE_INVARIANT_FAILED")).toBe("INVARIANT_FAILED");
    expect(classifyOperationalJobFailure("PRODUCTION_TARGET_REJECTED")).toBe(
      "ENVIRONMENT_GUARD_REJECTED",
    );
    expect(classifyOperationalJobFailure("BACKUP_MISSING_DB_URL")).toBe("CONFIGURATION_ERROR");
    expect(classifyOperationalJobFailure(null, "connect ECONNREFUSED 127.0.0.1:5432")).toBe(
      "DB_UNAVAILABLE",
    );
  });

  it("receives started/failed events directly from DatabaseBackupService and MultiDbMigrationService without touching live DBs", async () => {
    const metrics = new MetricsRegistryService();
    const monitor = new OperationalJobMonitor(metrics);
    const quietLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

    // Mocked backup service failing on pg_dump failure
    const mockPgDump: PgDumpExecutor = {
      inspectTargetMetadata: vi.fn(async () => {
        throw new Error("Simulated pg_dump connection failure");
      }),
      executeAndVerifyCustomDump: vi.fn(),
    };
    const backupService = new DatabaseBackupService(
      {
        discoverBusinessDatabases: vi.fn(async () => [
          { dbKey: "duwunstar_test", databaseName: "duwunstar_test", status: "ACTIVE" },
        ]),
      } as unknown as PlatformRegistryDiscoveryPort,
      mockPgDump,
      { targetType: "local" } as unknown as BackupStoragePort,
      quietLogger,
      monitor,
    );

    const backupSummary = await backupService.runBackup({
      targetEnv: "test",
      env: {
        NODE_ENV: "test",
        BACKUP_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        PLATFORM_BACKUP_DATABASE_URL:
          "postgresql://postgres:pw@127.0.0.1:5432/duwunstar_platform_test",
      },
    });
    expect(backupSummary.overallStatus).toBe("FAILED");

    // Mocked migration service succeeding in status mode
    const mockMigrationExecutor: PrismaMigrationExecutorPort = {
      inspectMigrationState: vi.fn(async () => ({
        databaseName: "duwunstar_platform_test",
        postgresVersion: "15.17",
        postgresMajorVersion: 15,
        committedMigrationCount: 5,
        appliedMigrations: ["20260402000000_add_tenant_db"],
        failedMigrations: [],
        pendingMigrations: [],
      })),
      deployMigrations: vi.fn(async () => undefined),
      verifyPostMigrationInvariants: vi.fn(async () => ({
        passed: true,
        postgresVersion: "15.17",
        appliedMigrationCount: 5,
        failedMigrationCount: 0,
        latestMigration: "20260402000000_add_tenant_db",
        appRoleNoBypassRls: true,
        migratorRoleNoBypassRls: true,
        failureReason: null,
      })),
    };
    const migrationService = new MultiDbMigrationService(
      {
        readTenantDatabaseRegistrations: vi.fn(async () => []),
      } as unknown as MigrationRegistryReaderPort,
      {
        acquireLock: vi.fn(async () => ({
          lockKeyHex: "0x1",
          acquiredAtUtc: new Date().toISOString(),
          release: vi.fn(async () => undefined),
        })),
      } as unknown as AdvisoryLockManagerPort,
      mockMigrationExecutor,
      quietLogger,
      monitor,
    );

    const migSummary = await migrationService.execute({
      targetEnv: "test",
      mode: "status",
      env: {
        NODE_ENV: "test",
        PLATFORM_DIRECT_DATABASE_URL:
          "postgresql://retail_erp_migrator:pw@127.0.0.1:5432/duwunstar_platform_test",
      },
    });
    expect(migSummary.overallStatus).toBe("SUCCEEDED");

    const snap = monitor.getSnapshot();
    expect(snap.backup.totalStarted).toBe(1);
    expect(snap.backup.totalFailed).toBe(1);
    expect(snap.migration.totalStarted).toBe(1);
    expect(snap.migration.totalSucceeded).toBe(1);
    expect(snap.migration.lastSucceededAtUtc).not.toBeNull();
  });
});
