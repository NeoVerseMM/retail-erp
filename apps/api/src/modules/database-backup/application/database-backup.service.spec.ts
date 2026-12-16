import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackupError, type BackupManifest } from "../domain/backup.types.js";
import type { BackupStoragePort } from "../infrastructure/backup-storage.port.js";
import { LocalBackupStorageAdapter } from "../infrastructure/local-backup-storage.adapter.js";
import type {
  DatabaseMetadataSnapshot,
  DumpExecutionResult,
  PgDumpExecutor,
} from "../infrastructure/pg-dump.runner.js";
import type {
  DiscoveredBusinessDatabase,
  PlatformRegistryDiscoveryPort,
} from "../infrastructure/platform-registry-discovery.js";
import { DatabaseBackupService, type BackupLogger } from "./database-backup.service.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "bkp-svc-spec-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

function createSilentLogger(): {
  readonly logger: BackupLogger;
  readonly entries: Record<string, unknown>[];
} {
  const entries: Record<string, unknown>[] = [];
  return {
    entries,
    logger: {
      info: (e) => entries.push(e),
      warn: (e) => entries.push(e),
      error: (e) => entries.push(e),
    },
  };
}

function buildFakePgDump(options?: {
  readonly failOnDbName?: string;
  readonly failTocOnDbName?: string;
}): PgDumpExecutor {
  return {
    async inspectTargetMetadata(connectionUrl: string): Promise<DatabaseMetadataSnapshot> {
      const dbName = new URL(connectionUrl).pathname.replace(/^\/+/, "");
      return {
        databaseName: dbName,
        postgresVersion: "15.17 (Homebrew)",
        postgresMajorVersion: 15,
        schemaMigrationState: {
          appliedCount: dbName.includes("platform") ? 5 : 15,
          failedCount: 0,
          latestMigration: "20261215_latest",
        },
      };
    },
    async executeAndVerifyCustomDump(
      connectionUrl: string,
      outputDumpPath: string,
    ): Promise<DumpExecutionResult> {
      const dbName = new URL(connectionUrl).pathname.replace(/^\/+/, "");
      // Write plaintext dump file first so failure tests can verify guaranteed temp cleanup
      await writeFile(
        outputDumpPath,
        Buffer.from(`PGDMP-DATA-${dbName}-${randomBytes(64).toString("hex")}`),
      );
      if (options?.failOnDbName === dbName) {
        throw new BackupError("BACKUP_DUMP_FAILED", `Simulated pg_dump failure on ${dbName}`);
      }
      if (options?.failTocOnDbName === dbName) {
        throw new BackupError(
          "BACKUP_TOC_VERIFICATION_FAILED",
          `Simulated pg_restore --list failure on ${dbName}`,
        );
      }
      return {
        backupToolVersion: "pg_dump (PostgreSQL) 15.17 (Homebrew)",
        pgDumpMajorVersion: 15,
        tocEntryCount: dbName.includes("platform") ? 93 : 965,
      };
    },
  };
}

describe("DatabaseBackupService Orchestration", () => {
  it("discovers and backs up Platform + multiple registered Business DBs and cleans all temporary plaintext files", async () => {
    const storeDir = await makeTempDir();
    const workBaseDir = await makeTempDir();
    const { logger, entries } = createSilentLogger();

    const discovery: PlatformRegistryDiscoveryPort = {
      async discoverBusinessDatabases(): Promise<readonly DiscoveredBusinessDatabase[]> {
        return [
          { dbKey: "duwunstar", databaseName: "duwunstar_test", status: "ACTIVE", tenantCount: 2 },
          {
            dbKey: "pool_01",
            databaseName: "duwunstar_pool_01_test",
            status: "ACTIVE",
            tenantCount: 15,
          },
          {
            dbKey: "archived_db",
            databaseName: "duwunstar_old_test",
            status: "SUSPENDED",
            tenantCount: 0,
          },
        ];
      },
    };

    const storage = new LocalBackupStorageAdapter(storeDir);
    const service = new DatabaseBackupService(discovery, buildFakePgDump(), storage, logger);
    const encKey = randomBytes(32).toString("hex");

    const summary = await service.runBackup({
      targetEnv: "test",
      env: {
        BACKUP_ENCRYPTION_KEY: encKey,
        BACKUP_ENCRYPTION_KEY_VERSION: "v1",
        PLATFORM_BACKUP_DATABASE_URL:
          "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_platform_test",
        BUSINESS_BACKUP_DB_URL_DUWUNSTAR:
          "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_test",
        BUSINESS_BACKUP_DB_URL_POOL_01:
          "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_pool_01_test",
      },
      tempBaseDir: workBaseDir,
    });

    expect(summary.overallStatus).toBe("COMPLETED");
    expect(summary.totalDiscovered).toBe(3);
    expect(summary.totalSucceeded).toBe(3);
    expect(summary.totalFailed).toBe(0);
    expect(summary.skippedNonActiveKeys).toEqual(["archived_db"]);
    expect(summary.results.map((r) => `${r.databaseDomain}:${r.dbKey}`)).toEqual([
      "platform:platform",
      "business:duwunstar",
      "business:pool_01",
    ]);

    // Temporary plaintext workspaces must be completely cleaned up
    expect(await readdir(workBaseDir)).toEqual([]);

    // No secrets or encryption keys in structured logs
    const serializedLogs = JSON.stringify(entries);
    expect(serializedLogs).not.toContain(encKey);
    expect(serializedLogs).not.toContain("local_pw");
    expect(serializedLogs).not.toContain("postgresql://");
  });

  it("isolates single Business DB failure (missing config or TOC error), still reports all others, fails overall status, and cleans plaintext", async () => {
    const storeDir = await makeTempDir();
    const workBaseDir = await makeTempDir();
    const { logger } = createSilentLogger();

    const discovery: PlatformRegistryDiscoveryPort = {
      async discoverBusinessDatabases(): Promise<readonly DiscoveredBusinessDatabase[]> {
        return [
          { dbKey: "duwunstar", databaseName: "duwunstar_test", status: "ACTIVE", tenantCount: 2 },
          {
            dbKey: "pool_01",
            databaseName: "duwunstar_pool_01_test",
            status: "ACTIVE",
            tenantCount: 5,
          },
          {
            dbKey: "pool_02",
            databaseName: "duwunstar_pool_02_test",
            status: "ACTIVE",
            tenantCount: 3,
          },
        ];
      },
    };

    const storage = new LocalBackupStorageAdapter(storeDir);
    const service = new DatabaseBackupService(
      discovery,
      buildFakePgDump({ failTocOnDbName: "duwunstar_pool_01_test" }),
      storage,
      logger,
    );

    const summary = await service.runBackup({
      targetEnv: "test",
      env: {
        BACKUP_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
        PLATFORM_BACKUP_DATABASE_URL:
          "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_platform_test",
        BUSINESS_BACKUP_DB_URL_DUWUNSTAR:
          "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_test",
        BUSINESS_BACKUP_DB_URL_POOL_01:
          "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_pool_01_test",
        // pool_02 intentionally omitted to test missing DB configuration failure
      },
      tempBaseDir: workBaseDir,
    });

    expect(summary.overallStatus).toBe("FAILED");
    expect(summary.totalDiscovered).toBe(4);
    expect(summary.totalSucceeded).toBe(2);
    expect(summary.totalFailed).toBe(2);

    const byKey = new Map(summary.results.map((r) => [r.dbKey, r]));
    expect(byKey.get("platform")?.status).toBe("COMPLETED");
    expect(byKey.get("duwunstar")?.status).toBe("COMPLETED");
    expect(byKey.get("pool_01")?.errorCode).toBe("BACKUP_TOC_VERIFICATION_FAILED");
    expect(byKey.get("pool_02")?.errorCode).toBe("BACKUP_MISSING_DB_URL");

    // Temp plaintext dir MUST be empty even after TOC verification failure
    expect(await readdir(workBaseDir)).toEqual([]);
  });

  it("fails run and cleans temp workspace when storage upload fails", async () => {
    const workBaseDir = await makeTempDir();
    const { logger } = createSilentLogger();

    const discovery: PlatformRegistryDiscoveryPort = {
      async discoverBusinessDatabases(): Promise<readonly DiscoveredBusinessDatabase[]> {
        return [
          { dbKey: "duwunstar", databaseName: "duwunstar_test", status: "ACTIVE", tenantCount: 1 },
        ];
      },
    };

    const failingStorage: BackupStoragePort = {
      targetType: "s3",
      locationLabel: "s3://private-bucket",
      saveBackup: vi.fn(async () => {
        throw new BackupError("BACKUP_STORAGE_FAILED", "Simulated S3 upload outage");
      }),
      verifyStoredBackup: vi.fn(async () => undefined),
      listBackupRecords: vi.fn(async () => []),
      downloadArtifact: vi.fn(async () => undefined),
      deleteBackup: vi.fn(async () => undefined),
    };

    const service = new DatabaseBackupService(discovery, buildFakePgDump(), failingStorage, logger);
    const summary = await service.runBackup({
      targetEnv: "test",
      env: {
        BACKUP_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
        PLATFORM_BACKUP_DATABASE_URL:
          "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_platform_test",
        BUSINESS_BACKUP_DB_URL_DUWUNSTAR:
          "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_test",
      },
      tempBaseDir: workBaseDir,
    });

    expect(summary.overallStatus).toBe("FAILED");
    expect(summary.totalFailed).toBe(2);
    expect(summary.results.every((r) => r.errorCode === "BACKUP_STORAGE_FAILED")).toBe(true);
    expect(await readdir(workBaseDir)).toEqual([]);
  });

  it("supports retention dry-run by default and deletes only verified expired backups on explicit execute", async () => {
    const storeDir = await makeTempDir();
    const { logger } = createSilentLogger();
    const discovery: PlatformRegistryDiscoveryPort = {
      async discoverBusinessDatabases() {
        return [
          { dbKey: "duwunstar", databaseName: "duwunstar_test", status: "ACTIVE", tenantCount: 1 },
        ];
      },
    };
    const storage = new LocalBackupStorageAdapter(storeDir);
    const service = new DatabaseBackupService(discovery, buildFakePgDump(), storage, logger);
    const env = {
      BACKUP_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
      PLATFORM_BACKUP_DATABASE_URL:
        "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_platform_test",
      BUSINESS_BACKUP_DB_URL_DUWUNSTAR:
        "postgresql://local_su:local_pw@127.0.0.1:5432/duwunstar_test",
    };

    // Create 1 old backup (2024) and 1 recent backup (2026)
    await service.runBackup({ targetEnv: "test", env, now: new Date("2024-01-01T00:00:00.000Z") });
    await service.runBackup({ targetEnv: "test", env, now: new Date("2026-12-15T00:00:00.000Z") });

    const dryRunPlan = await service.runRetention({
      targetEnv: "test",
      now: new Date("2026-12-15T12:00:00.000Z"),
    });
    expect(dryRunPlan.dryRun).toBe(true);
    expect(dryRunPlan.retained).toHaveLength(2);
    expect(dryRunPlan.candidatesForDeletion).toHaveLength(2);
    expect(dryRunPlan.deletedObjectKeys).toHaveLength(0);

    const execPlan = await service.runRetention({
      targetEnv: "test",
      execute: true,
      now: new Date("2026-12-15T12:00:00.000Z"),
    });
    expect(execPlan.dryRun).toBe(false);
    expect(execPlan.deletedObjectKeys).toHaveLength(2);

    // Second run must retain the remaining 2 backups forever (last verified backup protection)
    const afterPlan = await service.runRetention({
      targetEnv: "test",
      execute: true,
      now: new Date("2035-01-01T00:00:00.000Z"),
    });
    expect(afterPlan.retained).toHaveLength(2);
    expect(afterPlan.candidatesForDeletion).toHaveLength(0);
    expect(afterPlan.deletedObjectKeys).toHaveLength(0);
    const manifests: (BackupManifest | null)[] = afterPlan.retained.map((r) => r.manifest);
    expect(manifests.every((m) => m !== null)).toBe(true);
  });
});
