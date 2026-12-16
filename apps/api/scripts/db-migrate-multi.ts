import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { redactSensitiveBackupText } from "../src/modules/database-backup/domain/backup.types.js";
import { MultiDbMigrationService } from "../src/modules/database-migration/application/multi-db-migration.service.js";
import {
  MigrationOrchestrationError,
  type MigrationExecutionMode,
  type MigrationFailurePolicy,
} from "../src/modules/database-migration/domain/migration.types.js";
import { PgMigrationRegistryReader } from "../src/modules/database-migration/infrastructure/migration-registry.reader.js";
import { PgAdvisoryLockManager } from "../src/modules/database-migration/infrastructure/pg-advisory-lock.manager.js";
import { PrismaCliMigrationExecutor } from "../src/modules/database-migration/infrastructure/prisma-migration.executor.js";

export interface MultiDbMigrationCliOptions {
  readonly targetEnv?: string;
  readonly mode: MigrationExecutionMode;
  readonly failurePolicy: MigrationFailurePolicy;
  readonly includePlatform: boolean;
  readonly allowProduction: boolean;
  readonly jsonOutput: boolean;
}

export function parseMultiDbMigrationCliArgs(argv: readonly string[]): MultiDbMigrationCliOptions {
  const args = argv.slice(2);
  if (args[0] === "--") {
    args.shift();
  }

  let targetEnv: string | undefined;
  let mode: MigrationExecutionMode = "status";
  let failurePolicy: MigrationFailurePolicy = "stop-on-first-failure";
  let includePlatform = true;
  let allowProduction = false;
  let jsonOutput = false;

  const readValue = (flag: string, idx: number): string => {
    const val = args[idx + 1];
    if (!val || val.startsWith("-")) {
      throw new MigrationOrchestrationError(
        "MIGRATION_INVALID_ENVIRONMENT",
        `${flag} requires a value.`,
      );
    }
    return val;
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "--target-env") {
      targetEnv = readValue(arg, i);
      i += 1;
    } else if (arg.startsWith("--target-env=")) {
      targetEnv = arg.slice("--target-env=".length);
    } else if (arg === "--status") {
      mode = "status";
    } else if (arg === "--deploy") {
      mode = "deploy";
    } else if (arg === "--failure-policy") {
      const val = readValue(arg, i).trim().toLowerCase();
      if (val !== "stop-on-first-failure" && val !== "continue-on-failure") {
        throw new MigrationOrchestrationError(
          "MIGRATION_INVALID_ENVIRONMENT",
          `--failure-policy must be "stop-on-first-failure" or "continue-on-failure".`,
        );
      }
      failurePolicy = val;
      i += 1;
    } else if (arg.startsWith("--failure-policy=")) {
      const val = arg.slice("--failure-policy=".length).trim().toLowerCase();
      if (val !== "stop-on-first-failure" && val !== "continue-on-failure") {
        throw new MigrationOrchestrationError(
          "MIGRATION_INVALID_ENVIRONMENT",
          `--failure-policy must be "stop-on-first-failure" or "continue-on-failure".`,
        );
      }
      failurePolicy = val;
    } else if (arg === "--skip-platform") {
      includePlatform = false;
    } else if (arg === "--allow-production") {
      allowProduction = true;
    } else if (arg === "--json") {
      jsonOutput = true;
    } else {
      throw new MigrationOrchestrationError(
        "MIGRATION_INVALID_ENVIRONMENT",
        `Unknown option: ${arg}`,
      );
    }
  }

  return {
    ...(targetEnv ? { targetEnv } : {}),
    mode,
    failurePolicy,
    includePlatform,
    allowProduction,
    jsonOutput,
  };
}

async function main(): Promise<void> {
  const options = parseMultiDbMigrationCliArgs(process.argv);
  const env = process.env;
  const allowProduction = options.allowProduction && env["ALLOW_PRODUCTION_MIGRATION"] === "true";

  const currentDir = dirname(fileURLToPath(import.meta.url));
  const apiRootDir = resolve(currentDir, "..");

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

  const service = new MultiDbMigrationService(
    new PgMigrationRegistryReader(),
    new PgAdvisoryLockManager(),
    new PrismaCliMigrationExecutor(apiRootDir),
    logger,
  );

  const summary = await service.execute({
    targetEnv: options.targetEnv ?? env["DATABASE_ENV"],
    env,
    mode: options.mode,
    failurePolicy: options.failurePolicy,
    includePlatform: options.includePlatform,
    allowProductionMigration: allowProduction,
  });

  if (options.jsonOutput) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  }

  if (summary.overallStatus !== "SUCCEEDED") {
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
      error instanceof MigrationOrchestrationError ? error.code : "MIGRATION_UNEXPECTED_ERROR";
    const message = redactSensitiveBackupText(
      error instanceof Error ? error.message : String(error),
    );
    process.stderr.write(`${JSON.stringify({ event: "MIGRATION_CLI_ERROR", code, message })}\n`);
    process.exitCode = 1;
  });
}
