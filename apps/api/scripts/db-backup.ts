import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseBackupService } from "../src/modules/database-backup/application/database-backup.service.js";
import {
  BackupError,
  redactSensitiveBackupText,
  type BackupStorageTarget,
} from "../src/modules/database-backup/domain/backup.types.js";
import { parseRetentionPolicy } from "../src/modules/database-backup/domain/retention-planner.js";
import type { BackupStoragePort } from "../src/modules/database-backup/infrastructure/backup-storage.port.js";
import { LocalBackupStorageAdapter } from "../src/modules/database-backup/infrastructure/local-backup-storage.adapter.js";
import { SystemPgDumpRunner } from "../src/modules/database-backup/infrastructure/pg-dump.runner.js";
import { PgPlatformRegistryDiscovery } from "../src/modules/database-backup/infrastructure/platform-registry-discovery.js";
import {
  parseS3BackupStorageConfig,
  S3BackupStorageAdapter,
} from "../src/modules/database-backup/infrastructure/s3-backup-storage.adapter.js";

export interface DbBackupCliOptions {
  readonly mode: "backup" | "retention";
  readonly targetEnv?: string;
  readonly storage: BackupStorageTarget;
  readonly outputDir?: string;
  readonly neonBranchId?: string;
  readonly retentionExecute: boolean;
  readonly allowProduction: boolean;
  readonly jsonOutput: boolean;
}

export function parseDbBackupCliArgs(argv: readonly string[]): DbBackupCliOptions {
  const args = argv.slice(2);
  if (args[0] === "--") {
    args.shift();
  }

  let mode: "backup" | "retention" = "backup";
  let targetEnv: string | undefined;
  let storage: BackupStorageTarget = "local";
  let outputDir: string | undefined;
  let neonBranchId: string | undefined;
  let retentionExecute = false;
  let allowProduction = false;
  let jsonOutput = false;

  const readValue = (flag: string, idx: number): string => {
    const val = args[idx + 1];
    if (!val || val.startsWith("-")) {
      throw new BackupError("BACKUP_INVALID_ENVIRONMENT", `${flag} requires a value.`);
    }
    return val;
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "--retention-plan") {
      mode = "retention";
      retentionExecute = false;
    } else if (arg === "--retention-execute") {
      mode = "retention";
      retentionExecute = true;
    } else if (arg === "--target-env") {
      targetEnv = readValue(arg, i);
      i += 1;
    } else if (arg.startsWith("--target-env=")) {
      targetEnv = arg.slice("--target-env=".length);
    } else if (arg === "--storage") {
      const val = readValue(arg, i).trim().toLowerCase();
      if (val !== "local" && val !== "s3") {
        throw new BackupError("BACKUP_STORAGE_FAILED", `--storage must be "local" or "s3".`);
      }
      storage = val;
      i += 1;
    } else if (arg.startsWith("--storage=")) {
      const val = arg.slice("--storage=".length).trim().toLowerCase();
      if (val !== "local" && val !== "s3") {
        throw new BackupError("BACKUP_STORAGE_FAILED", `--storage must be "local" or "s3".`);
      }
      storage = val;
    } else if (arg === "--output-dir") {
      outputDir = readValue(arg, i);
      i += 1;
    } else if (arg.startsWith("--output-dir=")) {
      outputDir = arg.slice("--output-dir=".length);
    } else if (arg === "--neon-branch-id") {
      neonBranchId = readValue(arg, i);
      i += 1;
    } else if (arg.startsWith("--neon-branch-id=")) {
      neonBranchId = arg.slice("--neon-branch-id=".length);
    } else if (arg === "--allow-production") {
      allowProduction = true;
    } else if (arg === "--json") {
      jsonOutput = true;
    } else {
      throw new BackupError("BACKUP_INVALID_ENVIRONMENT", `Unknown option: ${arg}`);
    }
  }

  return {
    mode,
    ...(targetEnv ? { targetEnv } : {}),
    storage,
    ...(outputDir ? { outputDir } : {}),
    ...(neonBranchId ? { neonBranchId } : {}),
    retentionExecute,
    allowProduction,
    jsonOutput,
  };
}

function buildStorageAdapter(
  options: DbBackupCliOptions,
  env: Readonly<Record<string, string | undefined>>,
): BackupStoragePort {
  if (options.storage === "s3") {
    return new S3BackupStorageAdapter(parseS3BackupStorageConfig(env));
  }
  const dir = options.outputDir ?? env["BACKUP_LOCAL_DIR"];
  if (!dir || dir.trim().length === 0) {
    throw new BackupError(
      "BACKUP_STORAGE_FAILED",
      "Local backup storage requires --output-dir <path> or BACKUP_LOCAL_DIR.",
    );
  }
  return new LocalBackupStorageAdapter(dir);
}

async function main(): Promise<void> {
  const options = parseDbBackupCliArgs(process.argv);
  const env = process.env;
  const allowProduction = options.allowProduction && env["ALLOW_PRODUCTION_BACKUP"] === "true";

  const storage = buildStorageAdapter(options, env);
  const logger =
    options.jsonOutput || options.mode === "retention"
      ? {
          info: (entry: Record<string, unknown>) =>
            process.stderr.write(`${JSON.stringify(entry)}\n`),
          warn: (entry: Record<string, unknown>) =>
            process.stderr.write(`${JSON.stringify(entry)}\n`),
          error: (entry: Record<string, unknown>) =>
            process.stderr.write(`${JSON.stringify(entry)}\n`),
        }
      : undefined;

  const service = new DatabaseBackupService(
    new PgPlatformRegistryDiscovery(),
    new SystemPgDumpRunner(),
    storage,
    logger,
  );

  if (options.mode === "retention") {
    const policy = parseRetentionPolicy(env);
    const plan = await service.runRetention({
      targetEnv: options.targetEnv ?? env["DATABASE_ENV"],
      policy,
      execute: options.retentionExecute,
      allowProductionRetention: allowProduction,
    });
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return;
  }

  const summary = await service.runBackup({
    targetEnv: options.targetEnv ?? env["DATABASE_ENV"],
    env,
    allowProductionBackup: allowProduction,
    neonBranchId: options.neonBranchId ?? env["NEON_BRANCH_ID"] ?? null,
  });

  if (options.jsonOutput) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  }

  if (summary.overallStatus !== "COMPLETED") {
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
    const code = error instanceof BackupError ? error.code : "BACKUP_UNEXPECTED_ERROR";
    const msg = redactSensitiveBackupText(error instanceof Error ? error.message : String(error));
    process.stderr.write(`${JSON.stringify({ event: "BACKUP_CLI_ERROR", code, message: msg })}\n`);
    process.exitCode = 1;
  });
}
