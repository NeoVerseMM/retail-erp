import { spawn } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { redactSensitiveBackupText } from "../../database-backup/domain/backup.types.js";
import {
  MigrationOrchestrationError,
  type MigrationDatabaseDomain,
  type PostMigrationVerificationSummary,
} from "../domain/migration.types.js";

const MIN_SUPPORTED_PG_MAJOR = 15;

export interface DatabaseMigrationStateSnapshot {
  readonly databaseName: string;
  readonly postgresVersion: string;
  readonly postgresMajorVersion: number;
  readonly committedMigrationCount: number;
  readonly appliedMigrations: readonly string[];
  readonly failedMigrations: readonly string[];
  readonly pendingMigrations: readonly string[];
}

export interface PrismaMigrationExecutorPort {
  inspectMigrationState(
    connectionUrl: string,
    domain: MigrationDatabaseDomain,
  ): Promise<DatabaseMigrationStateSnapshot>;
  deployMigrations(
    connectionUrl: string,
    domain: MigrationDatabaseDomain,
    nodeEnv: string,
  ): Promise<void>;
  verifyPostMigrationInvariants(
    connectionUrl: string,
    domain: MigrationDatabaseDomain,
  ): Promise<PostMigrationVerificationSummary>;
}

function parsePgMajor(versionText: string): number {
  const m = /(\d+)(?:\.\d+)?/.exec(versionText);
  return m?.[1] ? Number(m[1]) : 0;
}

function listCommittedMigrations(apiRootDir: string, domain: MigrationDatabaseDomain): string[] {
  const dir = resolve(apiRootDir, "prisma", domain, "migrations");
  return readdirSync(dir)
    .filter((entry) => statSync(resolve(dir, entry)).isDirectory())
    .sort();
}

function runPrismaSubprocess(
  apiRootDir: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  timeoutMs = 10 * 60_000,
): Promise<{ readonly stdout: string; readonly stderr: string; readonly exitCode: number }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn("pnpm", ["exec", "prisma", ...args], {
      cwd: apiRootDir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGKILL");
        rejectPromise(new Error(`prisma ${args.join(" ")} timed out after ${timeoutMs}ms.`));
      }
    }, timeoutMs);
    timer.unref?.();

    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));
    child.on("error", (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        rejectPromise(err);
      }
    });
    child.on("close", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolvePromise({
          stdout: Buffer.concat(stdoutChunks).toString("utf8"),
          stderr: Buffer.concat(stderrChunks).toString("utf8"),
          exitCode: code ?? 1,
        });
      }
    });
  });
}

/**
 * Executes Prisma 7 migrations per target database by injecting the target direct URL
 * exclusively via child-process environment variables (never on CLI argv or in logs),
 * and verifies post-migration schema, RLS (`FORCE ROW LEVEL SECURITY`), and role separation.
 */
export class PrismaCliMigrationExecutor implements PrismaMigrationExecutorPort {
  constructor(private readonly apiRootDir: string) {}

  async inspectMigrationState(
    connectionUrl: string,
    domain: MigrationDatabaseDomain,
  ): Promise<DatabaseMigrationStateSnapshot> {
    const committed = listCommittedMigrations(this.apiRootDir, domain);
    const client = new Client({ connectionString: connectionUrl });
    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");

      const metaRes = await client.query<{ db_name: string; pg_version: string }>(
        "SELECT current_database() AS db_name, current_setting('server_version') AS pg_version",
      );
      const dbName = metaRes.rows[0]?.db_name ?? "";
      const pgVersion = metaRes.rows[0]?.pg_version ?? "unknown";
      const pgMajor = parsePgMajor(pgVersion);

      if (pgMajor < MIN_SUPPORTED_PG_MAJOR) {
        throw new MigrationOrchestrationError(
          "MIGRATION_PG_VERSION_INCOMPATIBLE",
          `PostgreSQL major version ${pgMajor} ("${pgVersion}") is below minimum supported version ${MIN_SUPPORTED_PG_MAJOR}.`,
        );
      }

      const migTableRes = await client.query<{ exists: boolean }>(
        "SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS exists",
      );

      const appliedSet = new Set<string>();
      const failedList: string[] = [];

      if (migTableRes.rows[0]?.exists) {
        const rows = await client.query<{
          migration_name: string;
          finished_at: Date | null;
          rolled_back_at: Date | null;
        }>(`
          SELECT migration_name, finished_at, rolled_back_at
          FROM public._prisma_migrations
          ORDER BY started_at ASC, migration_name ASC
        `);

        for (const row of rows.rows) {
          if (row.finished_at && !row.rolled_back_at) {
            appliedSet.add(row.migration_name);
          } else if (!row.finished_at && !row.rolled_back_at) {
            failedList.push(row.migration_name);
          }
        }
      }

      await client.query("COMMIT");

      const appliedMigrations = committed.filter((m) => appliedSet.has(m));
      const pendingMigrations = committed.filter((m) => !appliedSet.has(m));

      return {
        databaseName: dbName,
        postgresVersion: pgVersion,
        postgresMajorVersion: pgMajor,
        committedMigrationCount: committed.length,
        appliedMigrations,
        failedMigrations: failedList,
        pendingMigrations,
      };
    } catch (error) {
      if (error instanceof MigrationOrchestrationError) {
        throw error;
      }
      throw new MigrationOrchestrationError(
        "MIGRATION_EXECUTION_FAILED",
        `Failed inspecting migration state: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  async deployMigrations(
    connectionUrl: string,
    domain: MigrationDatabaseDomain,
    nodeEnv: string,
  ): Promise<void> {
    const configPath =
      domain === "platform" ? "prisma/platform.config.ts" : "prisma/business.config.ts";
    const childEnv: NodeJS.ProcessEnv = {
      PATH: process.env["PATH"],
      HOME: process.env["HOME"],
      TMPDIR: process.env["TMPDIR"],
      NODE_ENV: nodeEnv,
    };
    if (domain === "platform") {
      childEnv["PLATFORM_DIRECT_DATABASE_URL"] = connectionUrl;
    } else {
      childEnv["BUSINESS_DIRECT_DATABASE_URL"] = connectionUrl;
    }

    const res = await runPrismaSubprocess(
      this.apiRootDir,
      ["migrate", "deploy", "--config", configPath],
      childEnv,
    );

    if (res.exitCode !== 0) {
      const combined = redactSensitiveBackupText(`${res.stderr}\n${res.stdout}`.trim());
      throw new MigrationOrchestrationError(
        "MIGRATION_EXECUTION_FAILED",
        `prisma migrate deploy failed for ${domain} (exit=${res.exitCode}): ${combined.slice(0, 800)}`,
      );
    }
  }

  async verifyPostMigrationInvariants(
    connectionUrl: string,
    domain: MigrationDatabaseDomain,
  ): Promise<PostMigrationVerificationSummary> {
    const committed = listCommittedMigrations(this.apiRootDir, domain);
    const client = new Client({ connectionString: connectionUrl });
    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");

      const regCheck = await client.query<{ has_mig_table: boolean; pg_version: string }>(`
        SELECT
          to_regclass('public._prisma_migrations') IS NOT NULL AS has_mig_table,
          current_setting('server_version') AS pg_version
      `);
      const hasMigTable = Boolean(regCheck.rows[0]?.has_mig_table);
      const pgVersion = regCheck.rows[0]?.pg_version ?? "unknown";

      let appliedMigrationCount = 0;
      let failedMigrationCount = 0;
      let latestMigration: string | null = null;

      if (hasMigTable) {
        const migRes = await client.query<{
          applied_count: number;
          failed_count: number;
          latest_migration: string | null;
        }>(`
          SELECT
            (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied_count,
            (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS failed_count,
            (
              SELECT migration_name
              FROM public._prisma_migrations
              WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
              ORDER BY finished_at DESC, migration_name DESC
              LIMIT 1
            ) AS latest_migration
        `);
        appliedMigrationCount = migRes.rows[0]?.applied_count ?? 0;
        failedMigrationCount = migRes.rows[0]?.failed_count ?? 0;
        latestMigration = migRes.rows[0]?.latest_migration ?? null;
      }

      const res = await client.query<{
        app_ok: boolean;
        mig_ok: boolean;
        business_tables: number;
        force_rls_tables: number;
      }>(`
        SELECT
          EXISTS (
            SELECT 1 FROM pg_roles
            WHERE rolname = 'retail_erp_app' AND rolsuper = false AND rolbypassrls = false
          ) AND NOT COALESCE(
            (SELECT pg_has_role('retail_erp_app', 'retail_erp_migrator', 'MEMBER')
             WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app')
               AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_migrator')),
            false
          ) AS app_ok,
          EXISTS (
            SELECT 1 FROM pg_roles
            WHERE rolname = 'retail_erp_migrator' AND rolsuper = false AND rolbypassrls = false
          ) AS mig_ok,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'business' AND c.relkind = 'r') AS business_tables,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'business' AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity) AS force_rls_tables
      `);

      await client.query("COMMIT");

      const row = res.rows[0];
      const appRoleNoBypassRls = Boolean(row?.app_ok);
      const migratorRoleNoBypassRls = Boolean(row?.mig_ok);
      const businessTableCount = row?.business_tables ?? 0;
      const forceRlsTableCount = row?.force_rls_tables ?? 0;

      const reasons: string[] = [];
      if (failedMigrationCount > 0) {
        reasons.push(`failedMigrations=${failedMigrationCount}`);
      }
      if (appliedMigrationCount < committed.length) {
        reasons.push(`appliedMigrations=${appliedMigrationCount} < committed=${committed.length}`);
      }
      if (!appRoleNoBypassRls) {
        reasons.push("retail_erp_app failed NOSUPERUSER/NOBYPASSRLS/separation check");
      }
      if (!migratorRoleNoBypassRls) {
        reasons.push("retail_erp_migrator failed NOSUPERUSER/NOBYPASSRLS check");
      }
      if (domain === "business") {
        if (businessTableCount < 68 || forceRlsTableCount !== businessTableCount) {
          reasons.push(
            `business RLS invariant failed (tables=${businessTableCount}, forceRls=${forceRlsTableCount})`,
          );
        }
      }

      return {
        passed: reasons.length === 0,
        postgresVersion: pgVersion,
        appliedMigrationCount,
        failedMigrationCount,
        latestMigration,
        appRoleNoBypassRls,
        migratorRoleNoBypassRls,
        ...(domain === "business" ? { businessTableCount, forceRlsTableCount } : {}),
        failureReason: reasons.length > 0 ? reasons.join("; ") : null,
      };
    } catch (error) {
      throw new MigrationOrchestrationError(
        "MIGRATION_VERIFICATION_FAILED",
        `Post-migration verification failed: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}
