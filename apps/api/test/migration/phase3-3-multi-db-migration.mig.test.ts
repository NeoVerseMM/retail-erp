import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BackupLogger } from "../../src/modules/database-backup/application/database-backup.service.js";
import { MultiDbMigrationService } from "../../src/modules/database-migration/application/multi-db-migration.service.js";
import { computeMigrationAdvisoryLockKey } from "../../src/modules/database-migration/domain/advisory-lock.key.js";
import { PgMigrationRegistryReader } from "../../src/modules/database-migration/infrastructure/migration-registry.reader.js";
import { PgAdvisoryLockManager } from "../../src/modules/database-migration/infrastructure/pg-advisory-lock.manager.js";
import { PrismaCliMigrationExecutor } from "../../src/modules/database-migration/infrastructure/prisma-migration.executor.js";

/**
 * Phase 3.3 — Isolated Live Local Multi-Database Migration Integration Tests
 *
 * Strict Isolation Guarantees:
 * - Connects ONLY to local PostgreSQL (`127.0.0.1:5432`)
 * - Creates strictly temporary `*_mig_<suffix>_test` databases (1 Platform + 2 Business shards)
 * - NEVER modifies Production, DEV, UAT, or shared local TEST databases
 * - Drops EVERY temporary database unconditionally in `afterAll`
 */

const LOCAL_ADMIN_USER = process.env["PGUSER"]?.trim() || userInfo().username;
const LOCAL_ADMIN_PW = process.env["PGPASSWORD"]?.trim() || "";
const LOCAL_MIGRATOR_PW =
  process.env["RETAIL_ERP_MIGRATOR_PASSWORD"]?.trim() || "migrator_dev_only";
const LOCAL_APP_PW = process.env["RETAIL_ERP_APP_PASSWORD"]?.trim() || "app_dev_only";
const RUN_SUFFIX = `${Date.now().toString(36)}_${randomBytes(2).toString("hex")}`;

const API_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function countCommittedMigrations(domain: "platform" | "business"): number {
  const migrationsDir = resolve(API_ROOT_DIR, "prisma", domain, "migrations");
  return readdirSync(migrationsDir).filter((entry) =>
    statSync(resolve(migrationsDir, entry)).isDirectory(),
  ).length;
}

function countSchemaModels(domain: "platform" | "business"): number {
  const schemaPath = resolve(API_ROOT_DIR, "prisma", domain, "schema.prisma");
  const schemaSource = readFileSync(schemaPath, "utf8");
  const matches = schemaSource.match(/^model\s+\w+\s+\{/gm);
  return matches?.length ?? 0;
}

const EXPECTED_PLATFORM_MIGRATION_COUNT = countCommittedMigrations("platform");
const EXPECTED_BUSINESS_MIGRATION_COUNT = countCommittedMigrations("business");
const EXPECTED_BUSINESS_TABLE_COUNT = countSchemaModels("business");

function adminUrl(dbName: string): string {
  const auth = LOCAL_ADMIN_PW
    ? `${encodeURIComponent(LOCAL_ADMIN_USER)}:${encodeURIComponent(LOCAL_ADMIN_PW)}`
    : encodeURIComponent(LOCAL_ADMIN_USER);
  return `postgresql://${auth}@127.0.0.1:5432/${dbName}`;
}

function migratorUrl(dbName: string): string {
  return `postgresql://retail_erp_migrator:${encodeURIComponent(LOCAL_MIGRATOR_PW)}@127.0.0.1:5432/${dbName}`;
}

function appUrl(dbName: string): string {
  return `postgresql://retail_erp_app:${encodeURIComponent(LOCAL_APP_PW)}@127.0.0.1:5432/${dbName}`;
}

const silentLogger: BackupLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

function runCli(
  args: readonly string[],
  env: Record<string, string>,
): Promise<{ readonly stdout: string; readonly stderr: string; readonly exitCode: number }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn("pnpm", ["exec", "tsx", "scripts/db-migrate-multi.ts", ...args], {
      cwd: API_ROOT_DIR,
      env: {
        PATH: process.env["PATH"],
        HOME: process.env["HOME"],
        TMPDIR: process.env["TMPDIR"],
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => out.push(c));
    child.stderr.on("data", (c: Buffer) => err.push(c));
    child.on("error", rejectPromise);
    child.on("close", (code) => {
      resolvePromise({
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
        exitCode: code ?? 1,
      });
    });
  });
}

describe("Phase 3.3 — Live Isolated Multi-Database Migration Orchestration (Local PostgreSQL)", () => {
  const createdTempDbs: string[] = [];
  const platformDb = `duwunstar_platform_mig_${RUN_SUFFIX}_test`;
  const shardADb = `duwunstar_sharda_mig_${RUN_SUFFIX}_test`;
  const shardBDb = `duwunstar_shardb_mig_${RUN_SUFFIX}_test`;

  const registryReader = new PgMigrationRegistryReader();
  const lockManager = new PgAdvisoryLockManager();
  const executor = new PrismaCliMigrationExecutor(API_ROOT_DIR);
  const service = new MultiDbMigrationService(registryReader, lockManager, executor, silentLogger);

  async function createAndBootstrapTempDb(
    dbName: string,
    domain: "platform" | "business",
  ): Promise<void> {
    if (!dbName.includes(`_mig_${RUN_SUFFIX}_test`)) {
      throw new Error(`Refusing to create non-temporary migration test database "${dbName}".`);
    }

    const maint = new Client({ connectionString: adminUrl("postgres") });
    await maint.connect();
    try {
      await maint.query(`CREATE DATABASE "${dbName}" TEMPLATE template0 ENCODING 'UTF8'`);
      createdTempDbs.push(dbName);
    } finally {
      await maint.end();
    }

    const dbClient = new Client({ connectionString: adminUrl(dbName) });
    await dbClient.connect();
    try {
      await dbClient.query(`GRANT CONNECT, CREATE ON DATABASE "${dbName}" TO retail_erp_migrator`);
      await dbClient.query(`GRANT CONNECT ON DATABASE "${dbName}" TO retail_erp_app`);
      await dbClient.query(`REVOKE ALL ON SCHEMA public FROM PUBLIC`);
      await dbClient.query(`GRANT USAGE, CREATE ON SCHEMA public TO retail_erp_migrator`);

      if (domain === "platform") {
        await dbClient.query(
          `CREATE SCHEMA IF NOT EXISTS platform AUTHORIZATION retail_erp_migrator`,
        );
        await dbClient.query(`GRANT USAGE ON SCHEMA platform TO retail_erp_app`);
        await dbClient.query(
          `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA platform GRANT SELECT ON TABLES TO retail_erp_app`,
        );
        await dbClient.query(
          `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA platform GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app`,
        );
      } else {
        await dbClient.query(
          `CREATE SCHEMA IF NOT EXISTS business AUTHORIZATION retail_erp_migrator`,
        );
        await dbClient.query(`GRANT USAGE ON SCHEMA business TO retail_erp_app`);
        await dbClient.query(
          `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO retail_erp_app`,
        );
        await dbClient.query(
          `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app`,
        );
      }
    } finally {
      await dbClient.end();
    }
  }

  async function dropTempDb(dbName: string): Promise<void> {
    if (!dbName.includes(`_mig_${RUN_SUFFIX}_test`)) {
      return;
    }
    const maint = new Client({ connectionString: adminUrl("postgres") });
    await maint.connect();
    try {
      await maint.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
        [dbName],
      );
      await maint.query(`DROP DATABASE IF EXISTS "${dbName}"`);
    } finally {
      await maint.end();
    }
  }

  function multiShardEnv(): Record<string, string> {
    return {
      NODE_ENV: "test",
      DATABASE_ENV: "test",
      DEFAULT_BUSINESS_DB_KEY: "duwunstar",
      PLATFORM_DIRECT_DATABASE_URL: migratorUrl(platformDb),
      BUSINESS_DIRECT_DB_URL_SHARD_A: migratorUrl(shardADb),
      BUSINESS_DIRECT_DB_URL_SHARD_B: migratorUrl(shardBDb),
    };
  }

  beforeAll(async () => {
    await createAndBootstrapTempDb(platformDb, "platform");
    await createAndBootstrapTempDb(shardADb, "business");
    await createAndBootstrapTempDb(shardBDb, "business");
  });

  afterAll(async () => {
    for (const dbName of [...createdTempDbs].reverse()) {
      await dropTempDb(dbName).catch(() => undefined);
    }
  });

  it("1. Migrates fresh Platform DB, registers 2 active shards + 1 disabled shard, and discovers only eligible targets", async () => {
    // Deploy Platform DB first from empty state
    const platformBootstrap = await service.execute({
      targetEnv: "test",
      env: multiShardEnv(),
      mode: "deploy",
    });

    expect(EXPECTED_PLATFORM_MIGRATION_COUNT).toBeGreaterThanOrEqual(6);
    expect(EXPECTED_BUSINESS_MIGRATION_COUNT).toBeGreaterThanOrEqual(18);
    expect(EXPECTED_BUSINESS_TABLE_COUNT).toBeGreaterThanOrEqual(72);

    expect(platformBootstrap.overallStatus).toBe("SUCCEEDED");
    expect(platformBootstrap.totalMigrated).toBe(1);
    expect(platformBootstrap.results[0]?.databaseDomain).toBe("platform");
    expect(platformBootstrap.results[0]?.status).toBe("MIGRATED");
    expect(platformBootstrap.results[0]?.appliedAfterCount).toBe(EXPECTED_PLATFORM_MIGRATION_COUNT);
    expect(platformBootstrap.results[0]?.lock?.acquired).toBe(true);
    expect(platformBootstrap.results[0]?.lock?.released).toBe(true);

    // Seed 3 tenant registrations into the isolated temporary Platform DB:
    // - shard_a (ACTIVE) -> shardADb
    // - shard_b (ACTIVE) -> shardBDb
    // - shard_disabled (SUSPENDED) -> excluded from migration runs
    const client = new Client({ connectionString: migratorUrl(platformDb) });
    await client.connect();
    try {
      const tA = uuidv7();
      const tB = uuidv7();
      const tDisabled = uuidv7();
      await client.query(
        `
          INSERT INTO platform.tenants (id, domain_code, slug, name, status, workspace_mode, is_archived_workspace, updated_at)
          VALUES
            ($1, 'MIG-SHARD-A', 'mig-shard-a', 'Migration Shard A', 'ACTIVE', 'LIVE', false, now()),
            ($2, 'MIG-SHARD-B', 'mig-shard-b', 'Migration Shard B', 'ACTIVE', 'LIVE', false, now()),
            ($3, 'MIG-SHARD-OFF', 'mig-shard-off', 'Migration Shard Suspended', 'ACTIVE', 'LIVE', false, now())
        `,
        [tA, tB, tDisabled],
      );
      await client.query(
        `
          INSERT INTO platform.tenant_databases (id, tenant_id, db_key, database_name, status, updated_at)
          VALUES
            ($1, $2, 'shard_a', $3, 'ACTIVE', now()),
            ($4, $5, 'shard_b', $6, 'ACTIVE', now()),
            ($7, $8, 'shard_disabled', 'duwunstar_disabled_mig_test', 'SUSPENDED', now())
        `,
        [uuidv7(), tA, shardADb, uuidv7(), tB, shardBDb, uuidv7(), tDisabled],
      );
    } finally {
      await client.end();
    }

    // Dry-run status check proves discovery + exclusion before applying Business migrations
    const statusBefore = await service.execute({
      targetEnv: "test",
      env: multiShardEnv(),
      mode: "status",
    });

    expect(statusBefore.overallStatus).toBe("SUCCEEDED");
    expect(statusBefore.totalDiscovered).toBe(4); // platform + 3 distinct business keys
    expect(statusBefore.totalEligible).toBe(3); // platform + shard_a + shard_b
    expect(statusBefore.totalExcluded).toBe(1); // shard_disabled
    expect(statusBefore.excludedRegistrations[0]?.dbKey).toBe("shard_disabled");
    expect(
      statusBefore.results.map((r) => `${r.dbKey}:${r.status}:${r.pendingBeforeCount}`),
    ).toEqual([
      "platform:UP_TO_DATE:0",
      `shard_a:PENDING:${EXPECTED_BUSINESS_MIGRATION_COUNT}`,
      `shard_b:PENDING:${EXPECTED_BUSINESS_MIGRATION_COUNT}`,
    ]);
  });

  it(`2. Sequentially migrates both registered Business DBs and verifies ${EXPECTED_BUSINESS_TABLE_COUNT}/${EXPECTED_BUSINESS_TABLE_COUNT} FORCE RLS & NOBYPASSRLS`, async () => {
    const deploySummary = await service.execute({
      targetEnv: "test",
      env: multiShardEnv(),
      mode: "deploy",
    });

    expect(deploySummary.overallStatus).toBe("SUCCEEDED");
    expect(deploySummary.executionOrder).toBe("sequential");
    expect(deploySummary.totalUpToDate).toBe(1); // platform
    expect(deploySummary.totalMigrated).toBe(2); // shard_a + shard_b
    expect(deploySummary.totalFailed).toBe(0);

    for (const key of ["shard_a", "shard_b"] as const) {
      const rec = deploySummary.results.find((r) => r.dbKey === key);
      expect(rec).toBeDefined();
      expect(rec?.status).toBe("MIGRATED");
      expect(rec?.appliedAfterCount).toBe(EXPECTED_BUSINESS_MIGRATION_COUNT);
      expect(rec?.lock?.acquired).toBe(true);
      expect(rec?.lock?.released).toBe(true);
      expect(rec?.verification?.passed).toBe(true);
      expect(rec?.verification?.businessTableCount).toBe(EXPECTED_BUSINESS_TABLE_COUNT);
      expect(rec?.verification?.forceRlsTableCount).toBe(EXPECTED_BUSINESS_TABLE_COUNT);
      expect(rec?.verification?.forceRlsTableCount).toBe(rec?.verification?.businessTableCount);
      expect(rec?.verification?.appRoleNoBypassRls).toBe(true);
      expect(rec?.verification?.migratorRoleNoBypassRls).toBe(true);
    }

    // Re-running deploy is idempotent and reports all 3 databases UP_TO_DATE
    const idempotentRun = await service.execute({
      targetEnv: "test",
      env: multiShardEnv(),
      mode: "deploy",
    });
    expect(idempotentRun.overallStatus).toBe("SUCCEEDED");
    expect(idempotentRun.totalUpToDate).toBe(3);
    expect(idempotentRun.totalMigrated).toBe(0);
  });

  it("3. Live PostgreSQL advisory lock contention fails fast with LOCK_CONTENTION and recovers after unlock", async () => {
    const lockKey = computeMigrationAdvisoryLockKey("business", "shard_a", shardADb);
    const externalLock = await lockManager.tryAcquire(migratorUrl(shardADb), lockKey);
    expect(externalLock).not.toBeNull();

    try {
      const contested = await service.execute({
        targetEnv: "test",
        env: multiShardEnv(),
        mode: "deploy",
        failurePolicy: "stop-on-first-failure",
      });

      expect(contested.overallStatus).toBe("FAILED");
      expect(contested.totalFailed).toBe(1);
      expect(contested.totalSkipped).toBe(1);

      const [platformRec, shardARec, shardBRec] = contested.results;
      expect(platformRec?.status).toBe("UP_TO_DATE");
      expect(shardARec?.status).toBe("LOCK_CONTENTION");
      expect(shardARec?.errorCode).toBe("MIGRATION_LOCK_CONTENTION");
      expect(shardARec?.lock?.acquired).toBe(false);
      expect(shardBRec?.status).toBe("SKIPPED");
    } finally {
      const released = await externalLock!.release();
      expect(released).toBe(true);
    }

    // Once external lock is released, orchestration succeeds cleanly again
    const recovered = await service.execute({
      targetEnv: "test",
      env: multiShardEnv(),
      mode: "deploy",
    });
    expect(recovered.overallStatus).toBe("SUCCEEDED");
    expect(recovered.totalUpToDate).toBe(3);
  });

  it("4. Failure isolation: unresolved failed migration on shard_a obeys stop-on-first-failure AND continue-on-failure without corrupting shard_b", async () => {
    // Inject a controlled unresolved failed migration row strictly into temporary shard_a
    const syntheticMigId = uuidv7();
    const shardAClient = new Client({ connectionString: migratorUrl(shardADb) });
    await shardAClient.connect();
    try {
      await shardAClient.query(
        `
          INSERT INTO public._prisma_migrations (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
          VALUES ($1, 'synthetic_checksum_phase3_3_test', '20990101000000_simulated_failed_migration', now(), NULL, 0)
        `,
        [syntheticMigId],
      );

      // 4A. stop-on-first-failure: shard_a fails, shard_b is SKIPPED
      const stopRun = await service.execute({
        targetEnv: "test",
        env: multiShardEnv(),
        mode: "deploy",
        failurePolicy: "stop-on-first-failure",
      });
      expect(stopRun.overallStatus).toBe("FAILED");
      expect(stopRun.results[0]?.status).toBe("UP_TO_DATE");
      expect(stopRun.results[1]?.status).toBe("FAILED");
      expect(stopRun.results[1]?.errorCode).toBe("MIGRATION_VERIFICATION_FAILED");
      expect(stopRun.results[1]?.lock?.released).toBe(true);
      expect(stopRun.results[2]?.status).toBe("SKIPPED");

      // 4B. continue-on-failure: shard_a fails, shard_b STILL runs and verifies UP_TO_DATE (overall FAILED)
      const continueRun = await service.execute({
        targetEnv: "test",
        env: multiShardEnv(),
        mode: "deploy",
        failurePolicy: "continue-on-failure",
      });
      expect(continueRun.overallStatus).toBe("FAILED");
      expect(continueRun.totalFailed).toBe(1);
      expect(continueRun.totalSkipped).toBe(0);
      expect(continueRun.results[0]?.status).toBe("UP_TO_DATE");
      expect(continueRun.results[1]?.status).toBe("FAILED");
      expect(continueRun.results[2]?.status).toBe("UP_TO_DATE");
      expect(continueRun.results[2]?.verification?.businessTableCount).toBe(
        EXPECTED_BUSINESS_TABLE_COUNT,
      );
      expect(continueRun.results[2]?.verification?.forceRlsTableCount).toBe(
        EXPECTED_BUSINESS_TABLE_COUNT,
      );
    } finally {
      await shardAClient
        .query("DELETE FROM public._prisma_migrations WHERE id = $1", [syntheticMigId])
        .catch(() => undefined);
      await shardAClient.end().catch(() => undefined);
    }
  });

  it("5. CLI end-to-end verification: status succeeds with credential-free JSON; production & runtime role are blocked", async () => {
    const okCli = await runCli(["--target-env", "test", "--status", "--json"], multiShardEnv());
    expect(okCli.exitCode).toBe(0);
    expect(okCli.stdout).not.toContain(LOCAL_MIGRATOR_PW);
    expect(okCli.stderr).not.toContain(LOCAL_MIGRATOR_PW);
    const parsed = JSON.parse(okCli.stdout) as {
      overallStatus: string;
      totalUpToDate: number;
      totalExcluded: number;
    };
    expect(parsed.overallStatus).toBe("SUCCEEDED");
    expect(parsed.totalUpToDate).toBe(3);
    expect(parsed.totalExcluded).toBe(1);

    // Negative CLI check 1: Production blocked without explicit approval
    const prodBlocked = await runCli(["--target-env", "production", "--status"], multiShardEnv());
    expect(prodBlocked.exitCode).toBe(1);
    expect(prodBlocked.stderr).toContain("MIGRATION_PRODUCTION_APPROVAL_REQUIRED");

    // Negative CLI check 2: Runtime role (retail_erp_app) rejected
    const appRoleBlocked = await runCli(["--target-env", "test", "--status"], {
      ...multiShardEnv(),
      PLATFORM_DIRECT_DATABASE_URL: appUrl(platformDb),
    });
    expect(appRoleBlocked.exitCode).toBe(1);
    expect(appRoleBlocked.stderr).toContain("MIGRATION_FORBIDDEN_ROLE");
    expect(appRoleBlocked.stderr).not.toContain(LOCAL_APP_PW);
  });
});
