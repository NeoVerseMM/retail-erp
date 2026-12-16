import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseRestoreService } from "../src/modules/database-backup/application/database-restore.service.js";
import {
  BackupError,
  redactSensitiveBackupText,
  type BackupStorageTarget,
} from "../src/modules/database-backup/domain/backup.types.js";
import { RestoreError } from "../src/modules/database-backup/domain/restore.types.js";
import type { BackupStoragePort } from "../src/modules/database-backup/infrastructure/backup-storage.port.js";
import { LocalBackupStorageAdapter } from "../src/modules/database-backup/infrastructure/local-backup-storage.adapter.js";
import { SystemPgRestoreRunner } from "../src/modules/database-backup/infrastructure/pg-restore.runner.js";
import { PgRestoreInvariantVerifier } from "../src/modules/database-backup/infrastructure/restore-invariant.verifier.js";
import {
  parseS3BackupStorageConfig,
  S3BackupStorageAdapter,
} from "../src/modules/database-backup/infrastructure/s3-backup-storage.adapter.js";

export interface DbRestoreCliOptions {
  readonly manifestPath: string;
  readonly storage: BackupStorageTarget;
  readonly backupDir?: string;
  readonly allowlistDbs: readonly string[];
  readonly jsonOutput: boolean;
}

export function parseDbRestoreCliArgs(argv: readonly string[]): DbRestoreCliOptions {
  const args = argv.slice(2);
  if (args[0] === "--") {
    args.shift();
  }

  let manifestPath = "";
  let storage: BackupStorageTarget = "local";
  let backupDir: string | undefined;
  const allowlistDbs: string[] = [];
  let jsonOutput = false;

  const readValue = (flag: string, idx: number): string => {
    const val = args[idx + 1];
    if (!val || val.startsWith("-")) {
      throw new RestoreError("RESTORE_MANIFEST_INVALID", `${flag} requires a value.`);
    }
    return val;
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "--manifest") {
      manifestPath = readValue(arg, i);
      i += 1;
    } else if (arg.startsWith("--manifest=")) {
      manifestPath = arg.slice("--manifest=".length);
    } else if (arg === "--storage") {
      const val = readValue(arg, i).trim().toLowerCase();
      if (val !== "local" && val !== "s3") {
        throw new RestoreError("RESTORE_MANIFEST_INVALID", `--storage must be "local" or "s3".`);
      }
      storage = val;
      i += 1;
    } else if (arg.startsWith("--storage=")) {
      const val = arg.slice("--storage=".length).trim().toLowerCase();
      if (val !== "local" && val !== "s3") {
        throw new RestoreError("RESTORE_MANIFEST_INVALID", `--storage must be "local" or "s3".`);
      }
      storage = val;
    } else if (arg === "--backup-dir") {
      backupDir = readValue(arg, i);
      i += 1;
    } else if (arg.startsWith("--backup-dir=")) {
      backupDir = arg.slice("--backup-dir=".length);
    } else if (arg === "--allowlist-db") {
      allowlistDbs.push(readValue(arg, i));
      i += 1;
    } else if (arg === "--json") {
      jsonOutput = true;
    } else {
      throw new RestoreError("RESTORE_MANIFEST_INVALID", `Unknown option: ${arg}`);
    }
  }

  if (manifestPath.trim().length === 0) {
    throw new RestoreError(
      "RESTORE_MANIFEST_INVALID",
      "--manifest <path-to-manifest.json> is required.",
    );
  }

  return {
    manifestPath,
    storage,
    ...(backupDir ? { backupDir } : {}),
    allowlistDbs,
    jsonOutput,
  };
}

function buildStorageAdapter(
  options: DbRestoreCliOptions,
  env: Readonly<Record<string, string | undefined>>,
): BackupStoragePort {
  if (options.storage === "s3") {
    return new S3BackupStorageAdapter(parseS3BackupStorageConfig(env));
  }
  const dir = options.backupDir ?? env["BACKUP_LOCAL_DIR"];
  if (!dir || dir.trim().length === 0) {
    throw new RestoreError(
      "RESTORE_MANIFEST_INVALID",
      "Local restore requires --backup-dir <path> or BACKUP_LOCAL_DIR.",
    );
  }
  return new LocalBackupStorageAdapter(dir);
}

async function main(): Promise<void> {
  const options = parseDbRestoreCliArgs(process.argv);
  const env = process.env;
  const rawManifest = JSON.parse(await readFile(resolve(options.manifestPath), "utf8")) as unknown;
  const storage = buildStorageAdapter(options, env);

  const logger = options.jsonOutput
    ? {
        info: (entry: Record<string, unknown>) =>
          process.stderr.write(`${JSON.stringify(entry)}\n`),
        warn: (entry: Record<string, unknown>) =>
          process.stderr.write(`${JSON.stringify(entry)}\n`),
        error: (entry: Record<string, unknown>) =>
          process.stderr.write(`${JSON.stringify(entry)}\n`),
      }
    : undefined;

  const service = new DatabaseRestoreService(
    storage,
    new SystemPgRestoreRunner(),
    new PgRestoreInvariantVerifier(),
    logger,
  );

  const report = await service.restoreDatabase({
    rawManifest,
    env,
    ...(options.allowlistDbs.length > 0
      ? { explicitAllowlist: new Set(options.allowlistDbs) }
      : {}),
    ...(env["RESTORE_RUNTIME_APP_URL"]
      ? { runtimeAppConnectionUrl: env["RESTORE_RUNTIME_APP_URL"] }
      : {}),
  });

  if (options.jsonOutput) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  }

  if (report.status !== "VERIFIED") {
    process.exitCode = 1;
  }
}

function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isDirectExecution()) {
  main().catch((error: unknown) => {
    const code =
      error instanceof RestoreError || error instanceof BackupError
        ? error.code
        : "RESTORE_UNEXPECTED_ERROR";
    const message = redactSensitiveBackupText(
      error instanceof Error ? error.message : String(error),
    );
    process.stderr.write(`${JSON.stringify({ event: "RESTORE_CLI_ERROR", code, message })}\n`);
    process.exitCode = 1;
  });
}
