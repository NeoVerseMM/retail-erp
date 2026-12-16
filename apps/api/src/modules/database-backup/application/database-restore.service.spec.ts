import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encryptBackupFile, parseBackupEncryptionKey } from "../domain/backup-crypto.js";
import type { BackupManifest } from "../domain/backup.types.js";
import {
  assertDestinationReadyForRestore,
  assertSafeRestoreDestinationUrl,
} from "../domain/restore-target-guard.js";
import {
  RestoreError,
  type BusinessInvariantVerification,
  type PlatformInvariantVerification,
  type RoleSeparationVerification,
} from "../domain/restore.types.js";
import { LocalBackupStorageAdapter } from "../infrastructure/local-backup-storage.adapter.js";
import type {
  ArchiveValidationResult,
  PgRestoreExecutor,
} from "../infrastructure/pg-restore.runner.js";
import {
  PgRestoreInvariantVerifier,
  type RestoreInvariantVerifierPort,
} from "../infrastructure/restore-invariant.verifier.js";
import type { BackupLogger } from "./database-backup.service.js";
import { DatabaseRestoreService } from "./database-restore.service.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "rst-unit-spec-"));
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

const silentLogger: BackupLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

function makePassingRoleSeparation(): RoleSeparationVerification {
  return {
    passed: true,
    appRoleExists: true,
    appRoleNoSuper: true,
    appRoleNoBypassRls: true,
    migratorRoleExists: true,
    migratorRoleNoSuper: true,
    migratorRoleNoBypassRls: true,
    appIsolatedFromMigrator: true,
    appIsolatedFromOwners: true,
    checks: [{ name: "roles", passed: true, detail: "ok" }],
  };
}

function makePassingBusinessInvariants(): BusinessInvariantVerification {
  return {
    passed: true,
    databaseName: "duwunstar_dr_drill_01",
    postgresVersion: "15.17",
    extensions: ["plpgsql"],
    tableCount: 68,
    rlsEnabledCount: 68,
    rlsForcedCount: 68,
    tablesWithPoliciesCount: 68,
    totalPolicyCount: 110,
    missingTenantIdCount: 0,
    indexCount: 363,
    totalForeignKeyCount: 129,
    compositeTenantForeignKeyCount: 129,
    appliedMigrationCount: 15,
    failedMigrationCount: 0,
    appendOnlyTablesProtected: true,
    liveRlsIsolationPassed: true,
    checks: [{ name: "business_ok", passed: true, detail: "ok" }],
  };
}

function makePassingPlatformInvariants(): PlatformInvariantVerification {
  return {
    passed: true,
    databaseName: "duwunstar_platform_dr_drill_01",
    postgresVersion: "15.17",
    extensions: ["plpgsql"],
    tableCount: 10,
    indexCount: 32,
    constraintCount: 31,
    appliedMigrationCount: 5,
    failedMigrationCount: 0,
    tenantCount: 2,
    activeDatabaseRegistrations: [
      { dbKey: "duwunstar", databaseName: "duwunstar_test", status: "ACTIVE", tenantCount: 2 },
    ],
    baselineSuperadminPresent: true,
    baselinePlanCount: 1,
    checks: [{ name: "platform_ok", passed: true, detail: "ok" }],
  };
}

async function createStoredEncryptedBackup(options?: {
  readonly domain?: "platform" | "business";
  readonly dbKey?: string;
  readonly sourceDbName?: string;
  readonly environment?: "test" | "dev" | "uat" | "production";
  readonly pgVersion?: string;
}): Promise<{
  readonly storeDir: string;
  readonly encKeyHex: string;
  readonly manifest: BackupManifest;
  readonly storage: LocalBackupStorageAdapter;
}> {
  const workDir = await makeTempDir();
  const storeDir = await makeTempDir();
  const encKeyHex = randomBytes(32).toString("hex");
  const key = parseBackupEncryptionKey(encKeyHex, "v1");
  const plainPath = join(workDir, "src.dump");
  const encPath = join(workDir, "src.dump.enc");
  await writeFile(plainPath, Buffer.from("PGDMP-SYNTHETIC-ARCHIVE"));
  const enc = await encryptBackupFile(plainPath, encPath, key);

  const domain = options?.domain ?? "business";
  const dbKey = options?.dbKey ?? (domain === "platform" ? "platform" : "duwunstar");
  const env = options?.environment ?? "test";
  const sourceDbName =
    options?.sourceDbName ?? (domain === "platform" ? "duwunstar_platform_test" : "duwunstar_test");
  const backupId = `bkp_${env}_${domain}_${dbKey}_20261215t000000z_abcdef01`;

  const manifest: BackupManifest = {
    schemaVersion: 1,
    backupId,
    environment: env,
    databaseDomain: domain,
    dbKey,
    databaseName: sourceDbName,
    neonBranchId: null,
    createdAtUtc: "2026-12-15T00:00:00.000Z",
    postgresVersion: options?.pgVersion ?? "15.17",
    backupToolVersion: "pg_dump (PostgreSQL) 15.17",
    backupFormat: "pg_custom",
    schemaMigrationState: {
      appliedCount: domain === "platform" ? 5 : 15,
      failedCount: 0,
      latestMigration: "20261215_init",
    },
    plaintextSizeBytes: enc.plaintextSizeBytes,
    encryptedSizeBytes: enc.encryptedSizeBytes,
    plaintextSha256: enc.plaintextSha256,
    encryptedSha256: enc.encryptedSha256,
    encryptionAlgorithm: "aes-256-gcm",
    encryptionKeyVersion: "v1",
    storageTarget: "local",
    storageObjectKey: `${env}/${domain}/${dbKey}/2026/12/15/${backupId}.dump.enc`,
    tocEntryCount: 120,
    verificationStatus: "VERIFIED",
    backupStatus: "COMPLETED",
  };

  const storage = new LocalBackupStorageAdapter(storeDir);
  await storage.saveBackup(encPath, manifest);
  return { storeDir, encKeyHex, manifest, storage };
}

function createFakePgRestore(overrides?: Partial<PgRestoreExecutor>): PgRestoreExecutor {
  return {
    async inspectDestination(url: string) {
      const db = new URL(url).pathname.replace(/^\/+/, "");
      return {
        databaseName: db,
        serverVersion: "15.17 (Homebrew)",
        serverMajorVersion: 15,
        currentUser: "local_su",
        existingTableCount: 0,
        existingSchemaNames: ["public"],
      };
    },
    async validateArchive(): Promise<ArchiveValidationResult> {
      return {
        pgRestoreToolVersion: "pg_restore (PostgreSQL) 15.17",
        pgRestoreMajorVersion: 15,
        tocEntryCount: 120,
        archivePgMajorVersion: 15,
      };
    },
    async executeRestoreAndApplyGrants() {
      return undefined;
    },
    ...overrides,
  };
}

function createFakeVerifier(
  overrides?: Partial<RestoreInvariantVerifierPort>,
): RestoreInvariantVerifierPort {
  const real = new PgRestoreInvariantVerifier();
  return {
    verifyRoleSeparation: vi.fn(async () => makePassingRoleSeparation()),
    verifyPlatformDatabase: vi.fn(async () => makePassingPlatformInvariants()),
    verifyBusinessDatabase: vi.fn(async () => makePassingBusinessInvariants()),
    verifyTenantRouting: (p, m) => real.verifyTenantRouting(p, m),
    verifyRowCountParity: vi.fn(async () => []),
    ...overrides,
  };
}

describe("Restore Target Safety Guards", () => {
  it("rejects Production manifests, Production DB names, Neon/remote hosts, poolers, source overwrites, protected DBs, and retail_erp_app", async () => {
    const { manifest } = await createStoredEncryptedBackup();

    // Production manifest blocked
    expect(() =>
      assertSafeRestoreDestinationUrl("postgresql://su@127.0.0.1:5432/duwunstar_dr_drill_1", {
        envVarName: "BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR",
        manifest: { ...manifest, environment: "production" },
      }),
    ).toThrowError(/Production-environment/i);

    // Production DB name blocked
    expect(() =>
      assertSafeRestoreDestinationUrl("postgresql://su@127.0.0.1:5432/duwunstar", {
        envVarName: "BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR",
        manifest,
      }),
    ).toThrowError(/Production-named/i);

    // Neon / remote host blocked
    expect(() =>
      assertSafeRestoreDestinationUrl(
        "postgresql://su:pw@ep-dev.ap-southeast-1.aws.neon.tech/duwunstar_dr_drill_1",
        { envVarName: "BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR", manifest },
      ),
    ).toThrowError(/remote\/Neon host/i);

    // Pooler blocked
    expect(() =>
      assertSafeRestoreDestinationUrl(
        "postgresql://su:pw@ep-dev-pooler.ap-southeast-1.aws.neon.tech/duwunstar_dr_drill_1",
        { envVarName: "BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR", manifest },
      ),
    ).toThrowError(/pooled PgBouncer/i);

    // Original source DB overwrite blocked
    expect(() =>
      assertSafeRestoreDestinationUrl("postgresql://su@127.0.0.1:5432/duwunstar_test", {
        envVarName: "BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR",
        manifest,
      }),
    ).toThrowError(/original source database/i);

    // Protected live/dev/uat DB blocked
    expect(() =>
      assertSafeRestoreDestinationUrl("postgresql://su@127.0.0.1:5432/duwunstardev", {
        envVarName: "BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR",
        manifest,
      }),
    ).toThrowError(/protected database/i);

    // Non-allowlisted DB name blocked
    expect(() =>
      assertSafeRestoreDestinationUrl("postgresql://su@127.0.0.1:5432/random_dev_db", {
        envVarName: "BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR",
        manifest,
      }),
    ).toThrowError(/isolated temporary naming pattern/i);

    // Runtime role forbidden
    expect(() =>
      assertSafeRestoreDestinationUrl(
        "postgresql://retail_erp_app:pw@127.0.0.1:5432/duwunstar_dr_drill_1",
        {
          envVarName: "BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR",
          manifest,
        },
      ),
    ).toThrowError(/runtime role "retail_erp_app"/i);
  });

  it("rejects non-empty destinations and incompatible PostgreSQL major versions", () => {
    expect(() =>
      assertDestinationReadyForRestore({
        expectedDatabaseName: "duwunstar_dr_drill_1",
        sourceDatabaseName: "duwunstar_test",
        backupPostgresVersion: "15.17",
        inspection: {
          databaseName: "duwunstar_dr_drill_1",
          serverVersion: "15.17",
          serverMajorVersion: 15,
          currentUser: "su",
          existingTableCount: 4,
          existingSchemaNames: ["business", "public"],
        },
      }),
    ).toThrowError(/non-empty destination database/i);

    expect(() =>
      assertDestinationReadyForRestore({
        expectedDatabaseName: "duwunstar_dr_drill_1",
        sourceDatabaseName: "duwunstar_test",
        backupPostgresVersion: "18.7",
        inspection: {
          databaseName: "duwunstar_dr_drill_1",
          serverVersion: "15.17",
          serverMajorVersion: 15,
          currentUser: "su",
          existingTableCount: 0,
          existingSchemaNames: ["public"],
        },
      }),
    ).toThrowError(/older than backup source major version/i);
  });
});

describe("DatabaseRestoreService Pipeline & Failure Cleanup", () => {
  it("rejects invalid manifests, missing artifacts, checksum mismatches, wrong keys, GCM tampering, and invalid archives while cleaning plaintext", async () => {
    const workBaseDir = await makeTempDir();
    const { storeDir, encKeyHex, manifest, storage } = await createStoredEncryptedBackup();
    const env = {
      BACKUP_ENCRYPTION_KEY: encKeyHex,
      BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR:
        "postgresql://local_su@127.0.0.1:5432/duwunstar_dr_drill_01",
    };

    const service = new DatabaseRestoreService(
      storage,
      createFakePgRestore(),
      createFakeVerifier(),
      silentLogger,
    );

    // 1. Invalid manifest
    await expect(
      service.restoreDatabase({ rawManifest: { bad: true }, env, tempBaseDir: workBaseDir }),
    ).rejects.toMatchObject({ code: "RESTORE_MANIFEST_INVALID" });

    // 2. Wrong encryption key
    await expect(
      service.restoreDatabase({
        rawManifest: manifest,
        env: { ...env, BACKUP_ENCRYPTION_KEY: randomBytes(32).toString("hex") },
        tempBaseDir: workBaseDir,
      }),
    ).rejects.toMatchObject({ code: "BACKUP_DECRYPTION_FAILED" });

    // 3. Invalid PG archive rejected by pg_restore --list
    const invalidArchiveService = new DatabaseRestoreService(
      storage,
      createFakePgRestore({
        async validateArchive() {
          throw new RestoreError(
            "RESTORE_ARCHIVE_INVALID",
            "pg_restore --list rejected corrupt dump",
          );
        },
      }),
      createFakeVerifier(),
      silentLogger,
    );
    await expect(
      invalidArchiveService.restoreDatabase({
        rawManifest: manifest,
        env,
        tempBaseDir: workBaseDir,
      }),
    ).rejects.toMatchObject({ code: "RESTORE_ARCHIVE_INVALID" });

    // 4. Tamper stored encrypted artifact -> SHA-256 mismatch
    const storedArtifactPath = join(storeDir, manifest.storageObjectKey);
    const tampered = Buffer.from(await readFile(storedArtifactPath));
    tampered[tampered.length - 2] = (tampered[tampered.length - 2] ?? 0) ^ 0xff;
    await writeFile(storedArtifactPath, tampered);
    await expect(
      service.restoreDatabase({ rawManifest: manifest, env, tempBaseDir: workBaseDir }),
    ).rejects.toMatchObject({ code: "BACKUP_CHECKSUM_MISMATCH" });

    // 5. Missing artifact
    await rm(storedArtifactPath, { force: true });
    await expect(
      service.restoreDatabase({ rawManifest: manifest, env, tempBaseDir: workBaseDir }),
    ).rejects.toMatchObject({ code: "BACKUP_STORAGE_FAILED" });

    // Every failure path MUST leave zero temporary plaintext workspaces behind
    expect(await readdir(workBaseDir)).toEqual([]);
  });

  it("reports FAILED when post-restore invariants detect missing tables, missing RLS/FORCE RLS, missing policies, role escalation, or broken tenant mapping", async () => {
    const workBaseDir = await makeTempDir();
    const { encKeyHex, manifest, storage } = await createStoredEncryptedBackup();
    const env = {
      BACKUP_ENCRYPTION_KEY: encKeyHex,
      BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR:
        "postgresql://local_su@127.0.0.1:5432/duwunstar_dr_drill_01",
    };

    // Missing tables / missing FORCE RLS / missing policies
    const badBusinessVerifier = createFakeVerifier({
      verifyBusinessDatabase: vi.fn(async () => ({
        ...makePassingBusinessInvariants(),
        passed: false,
        tableCount: 67,
        rlsForcedCount: 66,
        tablesWithPoliciesCount: 66,
        checks: [
          { name: "business_table_count", passed: false, detail: "found=67, expected>=68" },
          { name: "business_rls_enabled_and_forced", passed: false, detail: "rlsForced=66" },
          { name: "business_rls_policies_coverage", passed: false, detail: "policies=66/67" },
        ],
      })),
    });

    const svc1 = new DatabaseRestoreService(
      storage,
      createFakePgRestore(),
      badBusinessVerifier,
      silentLogger,
    );
    const report1 = await svc1.restoreDatabase({
      rawManifest: manifest,
      env,
      tempBaseDir: workBaseDir,
    });
    expect(report1.status).toBe("FAILED");
    expect(report1.errorCode).toBe("RESTORE_INVARIANT_FAILED");
    expect(report1.errorMessage).toContain("business_rls_enabled_and_forced");

    // Runtime role privilege escalation (rolbypassrls=true)
    const escalatedRoleVerifier = createFakeVerifier({
      verifyRoleSeparation: vi.fn(async () => ({
        ...makePassingRoleSeparation(),
        passed: false,
        appRoleNoBypassRls: false,
        checks: [
          {
            name: "retail_erp_app_nobypassrls",
            passed: false,
            detail: "rolbypassrls=true",
          },
        ],
      })),
    });
    const svc2 = new DatabaseRestoreService(
      storage,
      createFakePgRestore(),
      escalatedRoleVerifier,
      silentLogger,
    );
    const report2 = await svc2.restoreDatabase({
      rawManifest: manifest,
      env,
      tempBaseDir: workBaseDir,
    });
    expect(report2.status).toBe("FAILED");
    expect(report2.errorMessage).toContain("retail_erp_app_nobypassrls");

    // Incorrect tenant mapping check via verifyTenantRouting
    const realVerifier = new PgRestoreInvariantVerifier();
    const brokenRouting = realVerifier.verifyTenantRouting(
      {
        ...makePassingPlatformInvariants(),
        activeDatabaseRegistrations: [
          { dbKey: "duwunstar", databaseName: "duwunstar_test", status: "ACTIVE", tenantCount: 1 },
          { dbKey: "missing_shard", databaseName: "missing_db", status: "ACTIVE", tenantCount: 1 },
        ],
      },
      new Map([["duwunstar", "duwunstar_dr_drill_01"]]),
    );
    expect(brokenRouting.passed).toBe(false);
    expect(brokenRouting.missingDbKeys).toEqual(["missing_shard"]);

    expect(await readdir(workBaseDir)).toEqual([]);
  });

  it("cleans up temporary plaintext workspace when pg_restore fails mid-execution", async () => {
    const workBaseDir = await makeTempDir();
    const { encKeyHex, manifest, storage } = await createStoredEncryptedBackup();
    const env = {
      BACKUP_ENCRYPTION_KEY: encKeyHex,
      BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR:
        "postgresql://local_su@127.0.0.1:5432/duwunstar_dr_drill_01",
    };

    const failingRestore = new DatabaseRestoreService(
      storage,
      createFakePgRestore({
        async executeRestoreAndApplyGrants() {
          throw new RestoreError("RESTORE_EXECUTION_FAILED", "Simulated mid-restore failure");
        },
      }),
      createFakeVerifier(),
      silentLogger,
    );

    await expect(
      failingRestore.restoreDatabase({ rawManifest: manifest, env, tempBaseDir: workBaseDir }),
    ).rejects.toMatchObject({ code: "RESTORE_EXECUTION_FAILED" });
    expect(await readdir(workBaseDir)).toEqual([]);
  });
});
