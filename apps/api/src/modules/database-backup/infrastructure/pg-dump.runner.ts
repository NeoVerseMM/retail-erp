import { spawn } from "node:child_process";
import { chmod } from "node:fs/promises";
import { Client } from "pg";
import {
  BackupError,
  redactSensitiveBackupText,
  type SchemaMigrationState,
} from "../domain/backup.types.js";

export interface DatabaseMetadataSnapshot {
  readonly databaseName: string;
  readonly postgresVersion: string;
  readonly postgresMajorVersion: number;
  readonly schemaMigrationState: SchemaMigrationState;
}

export interface DumpExecutionResult {
  readonly backupToolVersion: string;
  readonly pgDumpMajorVersion: number;
  readonly tocEntryCount: number;
}

export interface PgDumpExecutor {
  inspectTargetMetadata(connectionUrl: string): Promise<DatabaseMetadataSnapshot>;
  executeAndVerifyCustomDump(
    connectionUrl: string,
    outputDumpPath: string,
    expectedServerMajorVersion: number,
  ): Promise<DumpExecutionResult>;
}

function parseMajorVersion(versionText: string): number {
  const match = /(\d+)(?:\.\d+)?/.exec(versionText);
  return match?.[1] ? Number(match[1]) : 0;
}

/**
 * Extracts PostgreSQL connection parameters into PG* environment variables so
 * credentials are NEVER exposed on the `pg_dump` process command line (`ps`).
 */
export function buildSafePgToolEnv(
  connectionUrl: string,
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const parsed = new URL(connectionUrl);
  const sslMode = parsed.searchParams.get("sslmode")?.trim();
  const env: NodeJS.ProcessEnv = {
    PATH: baseEnv["PATH"],
    HOME: baseEnv["HOME"],
    TMPDIR: baseEnv["TMPDIR"],
    LANG: baseEnv["LANG"] ?? "C.UTF-8",
    PGHOST: parsed.hostname,
    PGPORT: parsed.port || "5432",
    PGDATABASE: decodeURIComponent(parsed.pathname.replace(/^\/+/, "")),
    PGUSER: decodeURIComponent(parsed.username),
    PGOPTIONS: "-c default_transaction_read_only=on -c timezone=UTC",
  };
  if (parsed.password) {
    env["PGPASSWORD"] = decodeURIComponent(parsed.password);
  }
  if (sslMode) {
    env["PGSSLMODE"] = sslMode;
  }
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

export class SystemPgDumpRunner implements PgDumpExecutor {
  async inspectTargetMetadata(connectionUrl: string): Promise<DatabaseMetadataSnapshot> {
    const client = new Client({ connectionString: connectionUrl });
    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");
      const metaRes = await client.query<{ db_name: string; pg_version: string }>(
        "SELECT current_database() AS db_name, current_setting('server_version') AS pg_version",
      );
      const dbName = metaRes.rows[0]?.db_name ?? "";
      const pgVersion = metaRes.rows[0]?.pg_version ?? "unknown";

      let appliedCount = 0;
      let failedCount = 0;
      let latestMigration: string | null = null;

      const migTableExists = await client.query<{ exists: boolean }>(
        "SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS exists",
      );
      if (migTableExists.rows[0]?.exists) {
        const migRes = await client.query<{
          applied_count: number;
          failed_count: number;
          latest_migration: string | null;
        }>(`
          SELECT
            count(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::int AS applied_count,
            count(*) FILTER (WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL)::int AS failed_count,
            (
              SELECT migration_name
              FROM public._prisma_migrations
              WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
              ORDER BY finished_at DESC, migration_name DESC
              LIMIT 1
            ) AS latest_migration
          FROM public._prisma_migrations
        `);
        appliedCount = migRes.rows[0]?.applied_count ?? 0;
        failedCount = migRes.rows[0]?.failed_count ?? 0;
        latestMigration = migRes.rows[0]?.latest_migration ?? null;
      }

      await client.query("COMMIT");
      return {
        databaseName: dbName,
        postgresVersion: pgVersion,
        postgresMajorVersion: parseMajorVersion(pgVersion),
        schemaMigrationState: {
          appliedCount,
          failedCount,
          latestMigration,
        },
      };
    } catch (error) {
      throw new BackupError(
        "BACKUP_DUMP_FAILED",
        `Failed inspecting target database metadata: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  async executeAndVerifyCustomDump(
    connectionUrl: string,
    outputDumpPath: string,
    expectedServerMajorVersion: number,
  ): Promise<DumpExecutionResult> {
    const versionRes = await runSubprocess("pg_dump", ["--version"], {
      PATH: process.env["PATH"],
    });
    if (versionRes.exitCode !== 0) {
      throw new BackupError(
        "BACKUP_DUMP_FAILED",
        `pg_dump is unavailable: ${redactSensitiveBackupText(versionRes.stderr)}`,
      );
    }
    const backupToolVersion = versionRes.stdout.trim();
    const pgDumpMajorVersion = parseMajorVersion(backupToolVersion);

    if (expectedServerMajorVersion > 0 && pgDumpMajorVersion < expectedServerMajorVersion) {
      throw new BackupError(
        "BACKUP_PG_VERSION_MISMATCH",
        `pg_dump major version (${pgDumpMajorVersion}) is older than server major version (${expectedServerMajorVersion}). Install postgresql-client-${expectedServerMajorVersion}.`,
      );
    }

    const pgEnv = buildSafePgToolEnv(connectionUrl);
    const dumpRes = await runSubprocess(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-acl", "--file", outputDumpPath],
      pgEnv,
    );
    if (dumpRes.exitCode !== 0) {
      throw new BackupError(
        "BACKUP_DUMP_FAILED",
        `pg_dump failed (exit=${dumpRes.exitCode}): ${redactSensitiveBackupText(dumpRes.stderr.trim() || dumpRes.stdout.trim())}`,
      );
    }

    await chmod(outputDumpPath, 0o600);

    const tocRes = await runSubprocess("pg_restore", ["--list", outputDumpPath], {
      PATH: process.env["PATH"],
    });
    if (tocRes.exitCode !== 0) {
      throw new BackupError(
        "BACKUP_TOC_VERIFICATION_FAILED",
        `pg_restore --list failed (exit=${tocRes.exitCode}): ${redactSensitiveBackupText(tocRes.stderr.trim())}`,
      );
    }

    const tocEntryCount = tocRes.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith(";")).length;

    if (tocEntryCount <= 0) {
      throw new BackupError(
        "BACKUP_TOC_VERIFICATION_FAILED",
        "pg_restore --list returned 0 archive TOC entries; refusing empty backup.",
      );
    }

    return {
      backupToolVersion,
      pgDumpMajorVersion,
      tocEntryCount,
    };
  }
}
