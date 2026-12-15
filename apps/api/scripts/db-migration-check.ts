import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { config as loadEnv } from "dotenv";
import {
  assertSafeMigrationTargetEnvironment,
  type ValidatedMigrationTargetEnvironment,
} from "../src/common/infrastructure/config/database-target-guard.js";

export interface MigrationHistoryAudit {
  readonly schemaKind: "platform" | "business";
  readonly lockProvider: string;
  readonly migrationDirs: readonly string[];
}

export interface MigrationCheckCliOptions {
  readonly targetEnv?: string;
  readonly filesOnly: boolean;
  readonly runStatus: boolean;
}

const MIGRATION_DIR_PATTERN = /^\d{14}_[a-z0-9_]+$/;

/**
 * Validates that a Prisma migration directory has a valid PostgreSQL
 * `migration_lock.toml`, strictly ordered timestamped directories, and
 * non-empty `migration.sql` files.
 */
export function auditMigrationDirectory(
  prismaRootDir: string,
  schemaKind: "platform" | "business",
): MigrationHistoryAudit {
  const migrationsDir = resolve(prismaRootDir, schemaKind, "migrations");
  if (!existsSync(migrationsDir)) {
    throw new Error(`Missing Prisma ${schemaKind} migrations directory: ${migrationsDir}`);
  }

  const lockFilePath = resolve(migrationsDir, "migration_lock.toml");
  if (!existsSync(lockFilePath)) {
    throw new Error(`Missing migration_lock.toml for ${schemaKind} schema.`);
  }
  const lockRaw = readFileSync(lockFilePath, "utf8");
  const providerMatch = /provider\s*=\s*"([^"]+)"/.exec(lockRaw);
  const lockProvider = providerMatch?.[1]?.trim() ?? "";
  if (lockProvider !== "postgresql") {
    throw new Error(
      `Expected provider="postgresql" in ${schemaKind}/migrations/migration_lock.toml, found "${lockProvider || "<missing>"}".`,
    );
  }

  const entries = readdirSync(migrationsDir)
    .filter((entry) => statSync(resolve(migrationsDir, entry)).isDirectory())
    .sort();

  if (entries.length === 0) {
    throw new Error(`No migration directories found under ${schemaKind}/migrations.`);
  }

  let previousTimestamp = "";
  for (const dirName of entries) {
    if (!MIGRATION_DIR_PATTERN.test(dirName)) {
      throw new Error(
        `Invalid ${schemaKind} migration directory name "${dirName}" (expected YYYYMMDDHHMMSS_name).`,
      );
    }
    const timestamp = dirName.slice(0, 14);
    if (previousTimestamp.length > 0 && timestamp < previousTimestamp) {
      throw new Error(
        `Out-of-order ${schemaKind} migration timestamp "${dirName}" after "${previousTimestamp}".`,
      );
    }
    previousTimestamp = timestamp;

    const sqlPath = resolve(migrationsDir, dirName, "migration.sql");
    if (!existsSync(sqlPath)) {
      throw new Error(`Missing migration.sql inside ${schemaKind}/migrations/${dirName}.`);
    }
    const sqlContent = readFileSync(sqlPath, "utf8").trim();
    if (sqlContent.length === 0) {
      throw new Error(`Empty migration.sql inside ${schemaKind}/migrations/${dirName}.`);
    }
  }

  return {
    schemaKind,
    lockProvider,
    migrationDirs: entries,
  };
}

export function parseMigrationCheckArgs(argv: readonly string[]): MigrationCheckCliOptions {
  let targetEnv: string | undefined;
  let filesOnly = false;
  let runStatus = false;

  const args = argv.slice(2);
  if (args[0] === "--") {
    args.shift();
  }

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "--files-only") {
      filesOnly = true;
    } else if (arg === "--status") {
      runStatus = true;
    } else if (arg === "--target-env") {
      const val = args[i + 1];
      if (!val || val.startsWith("-")) {
        throw new Error("--target-env requires one of: dev, test, uat, production.");
      }
      targetEnv = val;
      i += 1;
    } else if (arg.startsWith("--target-env=")) {
      targetEnv = arg.slice("--target-env=".length);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { targetEnv, filesOnly, runStatus };
}

function runReadOnlyPrismaStatus(apiRootDir: string, configRelativePath: string): void {
  const result = spawnSync(
    "pnpm",
    ["exec", "prisma", "migrate", "status", "--config", configRelativePath],
    {
      cwd: apiRootDir,
      env: process.env,
      stdio: "inherit",
    },
  );
  if (result.status !== 0) {
    throw new Error(
      `prisma migrate status failed for ${configRelativePath} (exit=${result.status ?? 1}).`,
    );
  }
}

function isDirectMainExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return import.meta.url === pathToFileURL(resolve(entry)).href;
}

function main(): void {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const apiRootDir = resolve(currentDir, "..");
  const prismaRootDir = resolve(apiRootDir, "prisma");
  const options = parseMigrationCheckArgs(process.argv);

  const platformAudit = auditMigrationDirectory(prismaRootDir, "platform");
  const businessAudit = auditMigrationDirectory(prismaRootDir, "business");

  process.stdout.write(
    `[db-migration-check] Verified migration files: platform=${platformAudit.migrationDirs.length} (${platformAudit.lockProvider}), business=${businessAudit.migrationDirs.length} (${businessAudit.lockProvider})\n`,
  );

  if (options.filesOnly) {
    return;
  }

  // Only load local `.env` when neither direct URL is supplied in shell and target is local dev
  const requestedEnv = (options.targetEnv ?? process.env["DATABASE_ENV"] ?? "")
    .trim()
    .toLowerCase();
  if (
    (requestedEnv === "dev" || requestedEnv === "development") &&
    !process.env["PLATFORM_DIRECT_DATABASE_URL"] &&
    !process.env["BUSINESS_DIRECT_DATABASE_URL"]
  ) {
    loadEnv({ path: resolve(apiRootDir, "../../.env") });
    loadEnv({ path: resolve(apiRootDir, ".env") });
  }

  const validated: ValidatedMigrationTargetEnvironment = assertSafeMigrationTargetEnvironment(
    process.env,
    options.targetEnv ?? process.env["DATABASE_ENV"],
  );

  process.stdout.write(
    `[db-migration-check] Verified migration targets [env=${validated.targetEnv}]: platform=${validated.platformTarget.safeTargetLabel} business=${validated.businessTarget.safeTargetLabel} (role=retail_erp_migrator, direct=true)\n`,
  );

  if (options.runStatus) {
    runReadOnlyPrismaStatus(apiRootDir, "prisma/platform.config.ts");
    runReadOnlyPrismaStatus(apiRootDir, "prisma/business.config.ts");
  }
}

if (isDirectMainExecution()) {
  try {
    main();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[db-migration-check] FAILED: ${message}`);
    process.exitCode = 1;
  }
}
