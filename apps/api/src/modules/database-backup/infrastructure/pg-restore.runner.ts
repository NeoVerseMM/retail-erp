import { spawn } from "node:child_process";
import { Client } from "pg";
import { redactSensitiveBackupText, type BackupDatabaseDomain } from "../domain/backup.types.js";
import type { DestinationDatabaseInspection } from "../domain/restore-target-guard.js";
import { RestoreError } from "../domain/restore.types.js";
import { buildSafePgToolEnv } from "./pg-dump.runner.js";

export interface ArchiveValidationResult {
  readonly pgRestoreToolVersion: string;
  readonly pgRestoreMajorVersion: number;
  readonly tocEntryCount: number;
  readonly archivePgMajorVersion: number | null;
}

export interface PgRestoreExecutor {
  inspectDestination(connectionUrl: string): Promise<DestinationDatabaseInspection>;
  validateArchive(plaintextDumpPath: string): Promise<ArchiveValidationResult>;
  executeRestoreAndApplyGrants(
    connectionUrl: string,
    plaintextDumpPath: string,
    domain: BackupDatabaseDomain,
    expectedArchivePgMajorVersion: number | null,
    destinationMajorVersion: number,
  ): Promise<void>;
}

function parseMajorVersion(versionText: string): number {
  const match = /(\d+)(?:\.\d+)?/.exec(versionText);
  return match?.[1] ? Number(match[1]) : 0;
}

function buildSafePgRestoreEnv(
  connectionUrl: string,
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const env = buildSafePgToolEnv(connectionUrl, baseEnv);
  // Restore writes DDL + data into the verified isolated destination; keep UTC without read-only lock.
  env["PGOPTIONS"] = "-c timezone=UTC";
  return env;
}

function runSubprocess(
  command: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  timeoutMs = 15 * 60_000,
): Promise<{ readonly stdout: string; readonly stderr: string; readonly exitCode: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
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
        reject(new Error(`${command} timed out after ${timeoutMs}ms.`));
      }
    }, timeoutMs);
    timer.unref?.();

    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));
    child.on("error", (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
    child.on("close", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({
          stdout: Buffer.concat(stdoutChunks).toString("utf8"),
          stderr: Buffer.concat(stderrChunks).toString("utf8"),
          exitCode: code ?? 1,
        });
      }
    });
  });
}

/**
 * Re-applies canonical least-privilege grants matching repository Prisma migrations
 * after `--no-owner --no-privileges` restore, without ever granting SUPERUSER or BYPASSRLS.
 */
async function applyCanonicalPostRestoreGrants(
  connectionUrl: string,
  domain: BackupDatabaseDomain,
): Promise<void> {
  const client = new Client({ connectionString: connectionUrl });
  try {
    await client.connect();
    await client.query("BEGIN");

    await client.query(`
      DO $$
      BEGIN
        EXECUTE format('GRANT CONNECT, CREATE ON DATABASE %I TO retail_erp_migrator', current_database());
        EXECUTE format('GRANT CONNECT ON DATABASE %I TO retail_erp_app', current_database());
      END
      $$;
    `);
    await client.query("REVOKE ALL ON SCHEMA public FROM PUBLIC");
    await client.query("GRANT USAGE, CREATE ON SCHEMA public TO retail_erp_migrator");

    if (domain === "platform") {
      await client.query("ALTER SCHEMA platform OWNER TO retail_erp_migrator");
      await client.query(`
        DO $$
        DECLARE
          rec record;
        BEGIN
          FOR rec IN SELECT tablename FROM pg_tables WHERE schemaname = 'platform' LOOP
            EXECUTE format('ALTER TABLE platform.%I OWNER TO retail_erp_migrator', rec.tablename);
          END LOOP;
          FOR rec IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'platform' LOOP
            EXECUTE format('ALTER SEQUENCE platform.%I OWNER TO retail_erp_migrator', rec.sequencename);
          END LOOP;
          FOR rec IN
            SELECT t.typname
            FROM pg_type t
            JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE n.nspname = 'platform' AND t.typtype = 'e'
          LOOP
            EXECUTE format('ALTER TYPE platform.%I OWNER TO retail_erp_migrator', rec.typname);
          END LOOP;
          IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
            EXECUTE 'ALTER TABLE public._prisma_migrations OWNER TO retail_erp_migrator';
          END IF;
        END
        $$;
      `);
      await client.query("GRANT USAGE ON SCHEMA platform TO retail_erp_app");
      await client.query("REVOKE ALL ON ALL TABLES IN SCHEMA platform FROM retail_erp_app");
      await client.query(
        "GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA platform TO retail_erp_app",
      );
      await client.query("GRANT DELETE ON TABLE platform.auth_refresh_tokens TO retail_erp_app");
      await client.query(
        "REVOKE UPDATE, DELETE ON TABLE platform.platform_audit_logs FROM retail_erp_app",
      );
      await client.query(
        "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA platform TO retail_erp_app",
      );
    } else {
      await client.query("ALTER SCHEMA business OWNER TO retail_erp_migrator");
      await client.query(`
        DO $$
        DECLARE
          rec record;
        BEGIN
          FOR rec IN SELECT tablename FROM pg_tables WHERE schemaname = 'business' LOOP
            EXECUTE format('ALTER TABLE business.%I OWNER TO retail_erp_migrator', rec.tablename);
          END LOOP;
          FOR rec IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'business' LOOP
            EXECUTE format('ALTER SEQUENCE business.%I OWNER TO retail_erp_migrator', rec.sequencename);
          END LOOP;
          FOR rec IN
            SELECT t.typname
            FROM pg_type t
            JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE n.nspname = 'business' AND t.typtype = 'e'
          LOOP
            EXECUTE format('ALTER TYPE business.%I OWNER TO retail_erp_migrator', rec.typname);
          END LOOP;
          FOR rec IN
            SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
            FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'business'
          LOOP
            EXECUTE format('ALTER FUNCTION business.%I(%s) OWNER TO retail_erp_migrator', rec.proname, rec.args);
          END LOOP;
          IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
            EXECUTE 'ALTER TABLE public._prisma_migrations OWNER TO retail_erp_migrator';
          END IF;
        END
        $$;
      `);
      await client.query("GRANT USAGE ON SCHEMA business TO retail_erp_app");
      await client.query("REVOKE ALL ON ALL TABLES IN SCHEMA business FROM retail_erp_app");
      await client.query(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA business TO retail_erp_app",
      );
      await client.query(
        "REVOKE UPDATE, DELETE ON TABLE business.audit_logs, business.inventory_movements, business.loyalty_transactions FROM retail_erp_app",
      );
      await client.query(
        "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA business TO retail_erp_app",
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw new RestoreError(
      "RESTORE_EXECUTION_FAILED",
      `Failed applying canonical post-restore least-privilege grants: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
    );
  } finally {
    await client.end().catch(() => undefined);
  }
}

export class SystemPgRestoreRunner implements PgRestoreExecutor {
  async inspectDestination(connectionUrl: string): Promise<DestinationDatabaseInspection> {
    const client = new Client({ connectionString: connectionUrl });
    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");
      const meta = await client.query<{
        db_name: string;
        pg_version: string;
        current_user: string;
        existing_tables: number;
        schemas: string[];
      }>(`
        SELECT
          current_database() AS db_name,
          current_setting('server_version') AS pg_version,
          current_user AS current_user,
          (
            SELECT count(*)::int
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname IN ('platform', 'business', 'public')
              AND c.relkind IN ('r', 'p')
          ) AS existing_tables,
          COALESCE(
            (
              SELECT array_agg(nspname::text ORDER BY nspname)
              FROM pg_namespace
              WHERE nspname IN ('platform', 'business', 'public')
            ),
            ARRAY[]::text[]
          ) AS schemas
      `);
      await client.query("COMMIT");

      const row = meta.rows[0];
      const serverVersion = row?.pg_version ?? "unknown";
      return {
        databaseName: row?.db_name ?? "",
        serverVersion,
        serverMajorVersion: parseMajorVersion(serverVersion),
        currentUser: row?.current_user ?? "",
        existingTableCount: row?.existing_tables ?? 0,
        existingSchemaNames: row?.schemas ?? [],
      };
    } catch (error) {
      throw new RestoreError(
        "RESTORE_EXECUTION_FAILED",
        `Failed inspecting restore destination database: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  async validateArchive(plaintextDumpPath: string): Promise<ArchiveValidationResult> {
    const verRes = await runSubprocess("pg_restore", ["--version"], {
      PATH: process.env["PATH"],
    });
    if (verRes.exitCode !== 0) {
      throw new RestoreError(
        "RESTORE_ARCHIVE_INVALID",
        `pg_restore is unavailable: ${redactSensitiveBackupText(verRes.stderr)}`,
      );
    }
    const pgRestoreToolVersion = verRes.stdout.trim();
    const pgRestoreMajorVersion = parseMajorVersion(pgRestoreToolVersion);

    const listRes = await runSubprocess("pg_restore", ["--list", plaintextDumpPath], {
      PATH: process.env["PATH"],
    });
    if (listRes.exitCode !== 0) {
      throw new RestoreError(
        "RESTORE_ARCHIVE_INVALID",
        `pg_restore --list rejected archive (exit=${listRes.exitCode}): ${redactSensitiveBackupText(listRes.stderr.trim())}`,
      );
    }

    const lines = listRes.stdout.split(/\r?\n/);
    let archivePgMajorVersion: number | null = null;
    for (const line of lines) {
      const m = /^;\s*Dumped from database version:\s*(\d+)/i.exec(line.trim());
      if (m?.[1]) {
        archivePgMajorVersion = Number(m[1]);
        break;
      }
    }

    const tocEntryCount = lines
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith(";")).length;

    if (tocEntryCount <= 0) {
      throw new RestoreError(
        "RESTORE_ARCHIVE_INVALID",
        "pg_restore --list found 0 archive TOC entries; refusing empty archive.",
      );
    }

    return {
      pgRestoreToolVersion,
      pgRestoreMajorVersion,
      tocEntryCount,
      archivePgMajorVersion,
    };
  }

  async executeRestoreAndApplyGrants(
    connectionUrl: string,
    plaintextDumpPath: string,
    domain: BackupDatabaseDomain,
    expectedArchivePgMajorVersion: number | null,
    destinationMajorVersion: number,
  ): Promise<void> {
    if (
      expectedArchivePgMajorVersion !== null &&
      destinationMajorVersion < expectedArchivePgMajorVersion
    ) {
      throw new RestoreError(
        "RESTORE_PG_VERSION_INCOMPATIBLE",
        `Destination PostgreSQL ${destinationMajorVersion} cannot restore archive dumped from PostgreSQL ${expectedArchivePgMajorVersion}.`,
      );
    }

    const pgEnv = buildSafePgRestoreEnv(connectionUrl);
    const restoreRes = await runSubprocess(
      "pg_restore",
      [
        "--no-owner",
        "--no-privileges",
        "--exit-on-error",
        "--dbname",
        pgEnv["PGDATABASE"] ?? "",
        plaintextDumpPath,
      ],
      pgEnv,
    );

    if (restoreRes.exitCode !== 0) {
      throw new RestoreError(
        "RESTORE_EXECUTION_FAILED",
        `pg_restore failed (exit=${restoreRes.exitCode}): ${redactSensitiveBackupText(restoreRes.stderr.trim() || restoreRes.stdout.trim())}`,
      );
    }

    await applyCanonicalPostRestoreGrants(connectionUrl, domain);
  }
}
