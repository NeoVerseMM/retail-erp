import { ConfigService } from "@nestjs/config";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PlatformPrismaService } from "../../src/common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../src/common/infrastructure/database/tenant-connection-manager.service.js";
import {
  DatabaseBackupService,
  type BackupLogger,
} from "../../src/modules/database-backup/application/database-backup.service.js";
import { DatabaseRestoreService } from "../../src/modules/database-backup/application/database-restore.service.js";
import type { BackupManifest } from "../../src/modules/database-backup/domain/backup.types.js";
import { LocalBackupStorageAdapter } from "../../src/modules/database-backup/infrastructure/local-backup-storage.adapter.js";
import { SystemPgDumpRunner } from "../../src/modules/database-backup/infrastructure/pg-dump.runner.js";
import { SystemPgRestoreRunner } from "../../src/modules/database-backup/infrastructure/pg-restore.runner.js";
import { PgPlatformRegistryDiscovery } from "../../src/modules/database-backup/infrastructure/platform-registry-discovery.js";
import { PgRestoreInvariantVerifier } from "../../src/modules/database-backup/infrastructure/restore-invariant.verifier.js";

/**
 * Phase 3.2 — Automated 7-Scenario Disaster Recovery Drills
 *
 * Strict Isolation Guarantees:
 * - Connects ONLY to localhost (127.0.0.1:5432)
 * - Reads baseline structure from local `duwunstar_platform_test` & `duwunstar_test`
 * - NEVER modifies Production, DEV, UAT, or shared TEST databases
 * - Creates strictly temporary `*_dr_drill_*` databases and drops EVERY temporary DB & temp folder in `afterAll`
 */

const LOCAL_ADMIN_USER = process.env["PGUSER"]?.trim() || userInfo().username;
const LOCAL_ADMIN_PW = process.env["PGPASSWORD"]?.trim() || "";
const LOCAL_APP_PW = process.env["RETAIL_ERP_APP_PASSWORD"]?.trim() || "app_dev_only";
const DRILL_SUFFIX = `${Date.now().toString(36)}_${randomBytes(2).toString("hex")}`;

function adminUrl(dbName: string): string {
  const auth = LOCAL_ADMIN_PW
    ? `${encodeURIComponent(LOCAL_ADMIN_USER)}:${encodeURIComponent(LOCAL_ADMIN_PW)}`
    : encodeURIComponent(LOCAL_ADMIN_USER);
  return `postgresql://${auth}@127.0.0.1:5432/${dbName}`;
}

function appUrl(dbName: string): string {
  return `postgresql://retail_erp_app:${encodeURIComponent(LOCAL_APP_PW)}@127.0.0.1:5432/${dbName}`;
}

const silentLogger: BackupLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

describe("Phase 3.2 — Automated 7-Scenario Disaster Recovery Drills (Isolated Local PostgreSQL)", () => {
  const createdTempDbs: string[] = [];
  const tempDirs: string[] = [];
  let storeDir = "";
  let workTempDir = "";
  let encKeyHex = "";
  let storage: LocalBackupStorageAdapter;
  let backupService: DatabaseBackupService;
  let restoreService: DatabaseRestoreService;
  let verifier: PgRestoreInvariantVerifier;
  let baselinePlatformManifest: BackupManifest;
  let baselineBusinessManifest: BackupManifest;
  let sampleTenantId = "";

  async function createEmptyIsolatedDb(name: string): Promise<string> {
    if (!name.includes("_dr_drill_")) {
      throw new Error(`Refusing to create non-drill database "${name}".`);
    }
    const client = new Client({ connectionString: adminUrl("postgres") });
    await client.connect();
    try {
      await client.query(`CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8'`);
      createdTempDbs.push(name);
      return name;
    } finally {
      await client.end();
    }
  }

  async function dropIsolatedDb(name: string): Promise<void> {
    if (!name.includes("_dr_drill_")) {
      return;
    }
    const client = new Client({ connectionString: adminUrl("postgres") });
    await client.connect();
    try {
      await client.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
        [name],
      );
      await client.query(`DROP DATABASE IF EXISTS "${name}"`);
    } finally {
      await client.end();
    }
  }

  beforeAll(async () => {
    storeDir = await mkdtemp(join(tmpdir(), "duwunstar-dr-store-"));
    workTempDir = await mkdtemp(join(tmpdir(), "duwunstar-dr-work-"));
    tempDirs.push(storeDir, workTempDir);

    encKeyHex = randomBytes(32).toString("hex");
    storage = new LocalBackupStorageAdapter(storeDir);
    verifier = new PgRestoreInvariantVerifier();
    backupService = new DatabaseBackupService(
      new PgPlatformRegistryDiscovery(),
      new SystemPgDumpRunner(),
      storage,
      silentLogger,
    );
    restoreService = new DatabaseRestoreService(
      storage,
      new SystemPgRestoreRunner(),
      verifier,
      silentLogger,
    );

    // Find one real baseline tenant UUID from local test Platform DB
    const platClient = new Client({ connectionString: adminUrl("duwunstar_platform_test") });
    await platClient.connect();
    try {
      const tRes = await platClient.query<{ id: string }>(
        "SELECT t.id::text AS id FROM platform.tenants t JOIN platform.tenant_databases td ON td.tenant_id = t.id WHERE td.status = 'ACTIVE' ORDER BY t.created_at ASC LIMIT 1",
      );
      sampleTenantId = tRes.rows[0]?.id ?? "";
    } finally {
      await platClient.end();
    }
    expect(sampleTenantId.length).toBeGreaterThan(0);

    // Create verified baseline encrypted backups of local test Platform + Business DBs
    const backupRun = await backupService.runBackup({
      targetEnv: "test",
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BACKUP_ENCRYPTION_KEY_VERSION: "v1-dr",
        PLATFORM_BACKUP_DATABASE_URL: adminUrl("duwunstar_platform_test"),
        BUSINESS_BACKUP_DB_URL_DUWUNSTAR: adminUrl("duwunstar_test"),
      },
      tempBaseDir: workTempDir,
    });

    expect(backupRun.overallStatus).toBe("COMPLETED");
    expect(backupRun.totalSucceeded).toBe(2);
    const platRes = backupRun.results.find((r) => r.databaseDomain === "platform");
    const bizRes = backupRun.results.find((r) => r.databaseDomain === "business");
    expect(platRes?.manifest).toBeTruthy();
    expect(bizRes?.manifest).toBeTruthy();
    baselinePlatformManifest = platRes!.manifest!;
    baselineBusinessManifest = bizRes!.manifest!;
  });

  afterAll(async () => {
    for (const dbName of [...createdTempDbs].reverse()) {
      await dropIsolatedDb(dbName).catch(() => undefined);
    }
    for (const dir of tempDirs) {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("Scenario 1 — Accidental Table Deletion: restores dropped table, indexes, RLS, and canary row", async () => {
    const s1BackupSrc = await createEmptyIsolatedDb(`duwunstar_dr_drill_s1_${DRILL_SUFFIX}_test`);
    const restoredBizDb = await createEmptyIsolatedDb(`duwunstar_dr_drill_s1_rst_${DRILL_SUFFIX}`);

    // Seed isolated source Business DB from verified baseline
    const copyIntoTestNamed = await restoreService.restoreDatabase({
      rawManifest: baselineBusinessManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(s1BackupSrc),
      },
      runtimeAppConnectionUrl: appUrl(s1BackupSrc),
      sampleTenantId,
      tempBaseDir: workTempDir,
    });
    expect(copyIntoTestNamed.status).toBe("VERIFIED");

    // Insert a synthetic canary branch row into isolated source DB, then back it up
    const canaryBranchId = uuidv7();
    const canaryCode = `DR-S1-${randomBytes(3).toString("hex").toUpperCase()}`;
    const c2 = new Client({ connectionString: adminUrl(s1BackupSrc) });
    await c2.connect();
    try {
      await c2.query(
        `INSERT INTO business.branches (id, tenant_id, code, name, is_default, is_active, created_at, updated_at)
         VALUES ($1::uuid, $2::uuid, $3, 'DR Scenario 1 Canary', false, true, now(), now())`,
        [canaryBranchId, sampleTenantId, canaryCode],
      );
    } finally {
      await c2.end();
    }

    const s1Backup = await backupService.runBackup({
      targetEnv: "test",
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BACKUP_ENCRYPTION_KEY_VERSION: "v1-dr",
        PLATFORM_BACKUP_DATABASE_URL: adminUrl("duwunstar_platform_test"),
        BUSINESS_BACKUP_DB_URL_DUWUNSTAR: adminUrl(s1BackupSrc),
      },
      tempBaseDir: workTempDir,
    });
    expect(s1Backup.overallStatus).toBe("COMPLETED");
    const s1BizManifest = s1Backup.results.find((r) => r.databaseDomain === "business")!.manifest!;

    // Simulate accidental table deletion + canary deletion on isolated source DB
    const destroyClient = new Client({ connectionString: adminUrl(s1BackupSrc) });
    await destroyClient.connect();
    try {
      await destroyClient.query("DROP TABLE business.payment_allocations CASCADE");
      await destroyClient.query("DELETE FROM business.branches WHERE id = $1::uuid", [
        canaryBranchId,
      ]);
    } finally {
      await destroyClient.end();
    }

    // Confirm broken source fails invariants (67 tables < 68)
    const brokenCheck = await verifier.verifyBusinessDatabase(adminUrl(s1BackupSrc));
    expect(brokenCheck.passed).toBe(false);
    expect(brokenCheck.tableCount).toBe(67);

    // Restore from pre-incident encrypted backup into separate isolated DB
    const recoverReport = await restoreService.restoreDatabase({
      rawManifest: s1BizManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(restoredBizDb),
      },
      runtimeAppConnectionUrl: appUrl(restoredBizDb),
      sampleTenantId,
      tempBaseDir: workTempDir,
    });

    expect(recoverReport.status).toBe("VERIFIED");
    expect(recoverReport.businessInvariants?.tableCount).toBe(68);
    expect(recoverReport.businessInvariants?.rlsForcedCount).toBe(68);

    // Verify dropped table + canary row are restored via retail_erp_app under tenant RLS
    const appClient = new Client({ connectionString: appUrl(restoredBizDb) });
    await appClient.connect();
    try {
      await appClient.query("BEGIN TRANSACTION READ ONLY");
      await appClient.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [sampleTenantId],
      );
      const canary = await appClient.query<{ code: string }>(
        "SELECT code FROM business.branches WHERE id = $1::uuid",
        [canaryBranchId],
      );
      expect(canary.rows[0]?.code).toBe(canaryCode);
      const restoredTableCheck = await appClient.query<{ cnt: number }>(
        "SELECT count(*)::int AS cnt FROM business.payment_allocations",
      );
      expect(restoredTableCheck.rows[0]?.cnt).toBeGreaterThanOrEqual(0);
      await appClient.query("COMMIT");
    } finally {
      await appClient.end();
    }
  });

  it("Scenario 2 — Business DB Corruption: recovers full 68-table schema, FORCE RLS, policies, and tenant isolation", async () => {
    const corruptedDb = await createEmptyIsolatedDb(
      `duwunstar_dr_drill_s2_corrupt_${DRILL_SUFFIX}`,
    );
    const recoveredDb = await createEmptyIsolatedDb(`duwunstar_dr_drill_s2_rst_${DRILL_SUFFIX}`);

    await restoreService.restoreDatabase({
      rawManifest: baselineBusinessManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(corruptedDb),
      },
      tempBaseDir: workTempDir,
    });

    // Simulate controlled DB corruption: disable FORCE RLS & drop policies on a core table
    const corruptClient = new Client({ connectionString: adminUrl(corruptedDb) });
    await corruptClient.connect();
    try {
      await corruptClient.query("ALTER TABLE business.branches NO FORCE ROW LEVEL SECURITY");
      await corruptClient.query("ALTER TABLE business.branches DISABLE ROW LEVEL SECURITY");
      await corruptClient.query(
        "DROP POLICY IF EXISTS branches_tenant_isolation ON business.branches",
      );
    } finally {
      await corruptClient.end();
    }

    const corruptedInvariants = await verifier.verifyBusinessDatabase(adminUrl(corruptedDb));
    expect(corruptedInvariants.passed).toBe(false);
    expect(corruptedInvariants.rlsForcedCount).toBe(67);

    // Recover from encrypted baseline backup into clean isolated DB
    const report = await restoreService.restoreDatabase({
      rawManifest: baselineBusinessManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(recoveredDb),
      },
      runtimeAppConnectionUrl: appUrl(recoveredDb),
      sampleTenantId,
      sourceAdminUrlForParity: adminUrl("duwunstar_test"),
      parityTables: ["branches", "products", "customers"],
      tempBaseDir: workTempDir,
    });

    expect(report.status).toBe("VERIFIED");
    expect(report.businessInvariants?.tableCount).toBe(68);
    expect(report.businessInvariants?.rlsEnabledCount).toBe(68);
    expect(report.businessInvariants?.rlsForcedCount).toBe(68);
    expect(report.businessInvariants?.tablesWithPoliciesCount).toBe(68);
    expect(report.businessInvariants?.liveRlsIsolationPassed).toBe(true);
    expect(report.roleSeparation.passed).toBe(true);
    expect(report.rowCountParityChecks.every((c) => c.passed)).toBe(true);
  });

  it("Scenario 3 — Platform DB Recovery: restores tenant registry, baseline plans, superadmin, and row-count parity", async () => {
    const brokenPlatformDb = await createEmptyIsolatedDb(
      `duwunstar_platform_dr_drill_s3_broken_${DRILL_SUFFIX}`,
    );
    const recoveredPlatformDb = await createEmptyIsolatedDb(
      `duwunstar_platform_dr_drill_s3_rst_${DRILL_SUFFIX}`,
    );

    await restoreService.restoreDatabase({
      rawManifest: baselinePlatformManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        PLATFORM_RESTORE_TARGET_URL: adminUrl(brokenPlatformDb),
      },
      tempBaseDir: workTempDir,
    });

    // Simulate Platform registry failure
    const dmg = new Client({ connectionString: adminUrl(brokenPlatformDb) });
    await dmg.connect();
    try {
      await dmg.query("DELETE FROM platform.tenant_databases");
    } finally {
      await dmg.end();
    }
    const damagedInvariants = await verifier.verifyPlatformDatabase(adminUrl(brokenPlatformDb));
    expect(damagedInvariants.passed).toBe(false);

    // Recover from encrypted Platform backup
    const report = await restoreService.restoreDatabase({
      rawManifest: baselinePlatformManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        PLATFORM_RESTORE_TARGET_URL: adminUrl(recoveredPlatformDb),
      },
      runtimeAppConnectionUrl: appUrl(recoveredPlatformDb),
      sourceAdminUrlForParity: adminUrl("duwunstar_platform_test"),
      parityTables: ["tenants", "tenant_databases", "subscription_plans", "users"],
      tempBaseDir: workTempDir,
    });

    expect(report.status).toBe("VERIFIED");
    expect(report.platformInvariants?.tableCount).toBe(10);
    expect(report.platformInvariants?.appliedMigrationCount).toBe(5);
    expect(report.platformInvariants?.baselineSuperadminPresent).toBe(true);
    expect(report.platformInvariants?.baselinePlanCount).toBeGreaterThanOrEqual(1);
    expect(report.rowCountParityChecks.every((c) => c.passed)).toBe(true);
  });

  it("Scenario 4 — Individual Business DB Recovery: pairs restored Business DB with Platform DB and verifies live API readiness", async () => {
    const s4PlatDb = await createEmptyIsolatedDb(`duwunstar_platform_dr_drill_s4_${DRILL_SUFFIX}`);
    const s4BizDb = await createEmptyIsolatedDb(`duwunstar_dr_drill_s4_${DRILL_SUFFIX}`);

    await restoreService.restoreDatabase({
      rawManifest: baselinePlatformManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        PLATFORM_RESTORE_TARGET_URL: adminUrl(s4PlatDb),
      },
      runtimeAppConnectionUrl: appUrl(s4PlatDb),
      tempBaseDir: workTempDir,
    });

    const bizReport = await restoreService.restoreDatabase({
      rawManifest: baselineBusinessManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(s4BizDb),
      },
      runtimeAppConnectionUrl: appUrl(s4BizDb),
      sampleTenantId,
      tempBaseDir: workTempDir,
    });
    expect(bizReport.status).toBe("VERIFIED");

    // Verify real NestJS PlatformPrismaService + TenantConnectionManager readiness against restored DBs using retail_erp_app
    const cfg = new ConfigService({
      PLATFORM_DATABASE_URL: appUrl(s4PlatDb),
      DEFAULT_BUSINESS_DB_KEY: "duwunstar",
      BUSINESS_DB_URL_DUWUNSTAR: appUrl(s4BizDb),
    });
    const platformPrisma = new PlatformPrismaService(cfg);
    const connMgr = new TenantConnectionManager(platformPrisma, cfg);
    try {
      await platformPrisma.onModuleInit();
      expect(await platformPrisma.checkReadiness()).toBe(true);
      expect(await connMgr.checkReadiness()).toBe(true);
      const tenantClient = await connMgr.getBusinessClientForTenant(sampleTenantId);
      const ping = await tenantClient.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
      expect(ping[0]?.ok).toBe(1);
    } finally {
      await connMgr.onModuleDestroy();
      await platformPrisma.onModuleDestroy();
    }
  });

  it("Scenario 5 — Full Environment Recovery: restores Platform + all Business DBs, verifies routing & measures RPO/RTO", async () => {
    const s5PlatDb = await createEmptyIsolatedDb(`duwunstar_platform_dr_drill_s5_${DRILL_SUFFIX}`);
    const s5BizDb = await createEmptyIsolatedDb(`duwunstar_dr_drill_s5_${DRILL_SUFFIX}`);

    const fullReport = await restoreService.restoreFullEnvironment({
      rawPlatformManifest: baselinePlatformManifest,
      rawBusinessManifests: [baselineBusinessManifest],
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        PLATFORM_RESTORE_TARGET_URL: adminUrl(s5PlatDb),
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(s5BizDb),
      },
      platformRuntimeAppUrl: appUrl(s5PlatDb),
      businessRuntimeAppUrlsByDbKey: new Map([["duwunstar", appUrl(s5BizDb)]]),
      tempBaseDir: workTempDir,
    });

    expect(fullReport.status).toBe("VERIFIED");
    expect(fullReport.platformReport.status).toBe("VERIFIED");
    expect(fullReport.businessReports).toHaveLength(1);
    expect(fullReport.businessReports[0]?.status).toBe("VERIFIED");
    expect(fullReport.tenantRouting.passed).toBe(true);
    expect(fullReport.tenantRouting.verifiedDbKeys).toContain("duwunstar");
    expect(fullReport.platformReport.rpoRto.totalRecoveryDurationMs).toBeGreaterThanOrEqual(0);
    expect(fullReport.businessReports[0]?.rpoRto.restoreDurationMs).toBeGreaterThan(0);

    // Emit measured local lab RPO/RTO metrics (zero secrets/PII) for acceptance evidence
    process.stdout.write(
      `[DR_METRICS_S5] ${JSON.stringify({
        totalEnvRecoveryMs: fullReport.totalDurationMs,
        platformRestoreMs: fullReport.platformReport.rpoRto.restoreDurationMs,
        platformVerifyMs: fullReport.platformReport.rpoRto.verificationDurationMs,
        businessRestoreMs: fullReport.businessReports[0]?.rpoRto.restoreDurationMs,
        businessVerifyMs: fullReport.businessReports[0]?.rpoRto.verificationDurationMs,
        backupAgeAtRecoveryMs: fullReport.businessReports[0]?.rpoRto.backupAgeAtRecoveryMs,
      })}\n`,
    );
  });

  it("Scenario 6 — Incorrect Tenant Mapping: fails closed on invalid db_key and recovers cleanly when mapping is fixed", async () => {
    const s6PlatDb = await createEmptyIsolatedDb(`duwunstar_platform_dr_drill_s6_${DRILL_SUFFIX}`);
    const s6BizDb = await createEmptyIsolatedDb(`duwunstar_dr_drill_s6_${DRILL_SUFFIX}`);

    await restoreService.restoreFullEnvironment({
      rawPlatformManifest: baselinePlatformManifest,
      rawBusinessManifests: [baselineBusinessManifest],
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        PLATFORM_RESTORE_TARGET_URL: adminUrl(s6PlatDb),
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(s6BizDb),
      },
      platformRuntimeAppUrl: appUrl(s6PlatDb),
      businessRuntimeAppUrlsByDbKey: new Map([["duwunstar", appUrl(s6BizDb)]]),
      tempBaseDir: workTempDir,
    });

    // Inject incorrect mapping for sampleTenantId in the isolated restored Platform DB
    const platClient = new Client({ connectionString: adminUrl(s6PlatDb) });
    await platClient.connect();
    try {
      await platClient.query(
        "UPDATE platform.tenant_databases SET db_key = 'unregistered_broken_shard', database_name = 'nonexistent_db' WHERE tenant_id = $1::uuid",
        [sampleTenantId],
      );
    } finally {
      await platClient.end();
    }

    // 1. Invariant verifier detects missing routing target
    const badPlatInvariants = await verifier.verifyPlatformDatabase(adminUrl(s6PlatDb));
    const badRouting = verifier.verifyTenantRouting(
      badPlatInvariants,
      new Map([["duwunstar", s6BizDb]]),
    );
    expect(badRouting.passed).toBe(false);
    expect(badRouting.missingDbKeys).toContain("unregistered_broken_shard");

    // 2. Live TenantConnectionManager fails closed on the bad mapping
    const cfg = new ConfigService({
      PLATFORM_DATABASE_URL: appUrl(s6PlatDb),
      DEFAULT_BUSINESS_DB_KEY: "duwunstar",
      BUSINESS_DB_URL_DUWUNSTAR: appUrl(s6BizDb),
    });
    const platformPrisma = new PlatformPrismaService(cfg);
    const connMgr = new TenantConnectionManager(platformPrisma, cfg);
    try {
      await platformPrisma.onModuleInit();
      await expect(connMgr.getBusinessClientForTenant(sampleTenantId)).rejects.toThrow();

      // 3. Restore correct mapping, invalidate tenant cache, and confirm recovery
      const fixClient = new Client({ connectionString: adminUrl(s6PlatDb) });
      await fixClient.connect();
      try {
        await fixClient.query(
          "UPDATE platform.tenant_databases SET db_key = 'duwunstar', database_name = $2 WHERE tenant_id = $1::uuid",
          [sampleTenantId, s6BizDb],
        );
      } finally {
        await fixClient.end();
      }
      connMgr.invalidateTenant(sampleTenantId);

      const client = await connMgr.getBusinessClientForTenant(sampleTenantId);
      const ok = await client.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
      expect(ok[0]?.ok).toBe(1);
    } finally {
      await connMgr.onModuleDestroy();
      await platformPrisma.onModuleDestroy();
    }
  });

  it("Scenario 7 — Failed Migration Recovery: detects failed migration state and recovers clean pre-migration schema/history", async () => {
    const preMigSrcDb = await createEmptyIsolatedDb(`duwunstar_dr_drill_s7_${DRILL_SUFFIX}_test`);
    const recoveredDb = await createEmptyIsolatedDb(`duwunstar_dr_drill_s7_rst_${DRILL_SUFFIX}`);

    await restoreService.restoreDatabase({
      rawManifest: baselineBusinessManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(preMigSrcDb),
      },
      tempBaseDir: workTempDir,
    });

    // Take pre-migration encrypted backup
    const preMigBackup = await backupService.runBackup({
      targetEnv: "test",
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BACKUP_ENCRYPTION_KEY_VERSION: "v1-dr",
        PLATFORM_BACKUP_DATABASE_URL: adminUrl("duwunstar_platform_test"),
        BUSINESS_BACKUP_DB_URL_DUWUNSTAR: adminUrl(preMigSrcDb),
      },
      tempBaseDir: workTempDir,
    });
    expect(preMigBackup.overallStatus).toBe("COMPLETED");
    const preMigManifest = preMigBackup.results.find(
      (r) => r.databaseDomain === "business",
    )!.manifest!;

    // Simulate failed migration (unfinished _prisma_migrations row + un-RLS'd partial table)
    const migClient = new Client({ connectionString: adminUrl(preMigSrcDb) });
    await migClient.connect();
    try {
      await migClient.query(`
        INSERT INTO public._prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
        VALUES ('dr-failed-mig-001', 'deadbeef', NULL, '20261216000000_simulated_failed_migration', 'ERROR: syntax error', NULL, now(), 0)
      `);
      await migClient.query("CREATE TABLE business.dr_broken_partial_table (id uuid PRIMARY KEY)");
    } finally {
      await migClient.end();
    }

    const failedCheck = await verifier.verifyBusinessDatabase(adminUrl(preMigSrcDb));
    expect(failedCheck.passed).toBe(false);
    expect(failedCheck.failedMigrationCount).toBe(1);

    // Recover from pre-migration backup into isolated clean DB
    const recoveredReport = await restoreService.restoreDatabase({
      rawManifest: preMigManifest,
      env: {
        BACKUP_ENCRYPTION_KEY: encKeyHex,
        BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR: adminUrl(recoveredDb),
      },
      runtimeAppConnectionUrl: appUrl(recoveredDb),
      sampleTenantId,
      tempBaseDir: workTempDir,
    });

    expect(recoveredReport.status).toBe("VERIFIED");
    expect(recoveredReport.businessInvariants?.tableCount).toBe(68);
    expect(recoveredReport.businessInvariants?.appliedMigrationCount).toBe(15);
    expect(recoveredReport.businessInvariants?.failedMigrationCount).toBe(0);
    expect(recoveredReport.businessInvariants?.rlsForcedCount).toBe(68);

    // Guarantee zero leftover temporary plaintext directories across all 7 scenarios
    expect(await readdir(workTempDir)).toEqual([]);
  });
});
