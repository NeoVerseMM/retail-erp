import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseDotEnv } from "dotenv";
import {
  assertSafeTestDatabaseEnvironment,
  assertSafeTestDatabaseTarget,
  DatabaseTargetGuardError,
  type ValidatedTestDatabaseEnvironment,
} from "../src/common/infrastructure/config/database-target-guard.js";

const DEFAULT_TEST_PLATFORM_DB = "duwunstar_platform_test";
const DEFAULT_TEST_BUSINESS_DB = "duwunstar_test";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

const SAFE_NON_DB_DOTENV_KEYS = [
  "JWT_ACCESS_SECRET",
  "MFA_ENCRYPTION_KEY",
  "JWT_ACCESS_TTL",
  "JWT_REFRESH_TTL",
  "JWT_POS_REFRESH_TTL",
  "SEED_ADMIN_PASSWORD",
  "SEED_SUPERADMIN_TOTP_SECRET",
  "SEED_CUSTOMER_PASSCODE",
  "CORS_ORIGIN",
  "TRUST_PROXY_HOPS",
  "STORAGE_DRIVER",
  "LOCAL_STORAGE_DIR",
] as const;

const FORBIDDEN_DIRECT_OR_SHADOW_KEYS = [
  "DIRECT_DATABASE_URL",
  "PLATFORM_DIRECT_DATABASE_URL",
  "BUSINESS_DIRECT_DATABASE_URL",
  "PLATFORM_SHADOW_DATABASE_URL",
  "BUSINESS_SHADOW_DATABASE_URL",
  "NEON_PLATFORM_ADMIN_URL",
  "NEON_BUSINESS_ADMIN_URL",
] as const;

export interface IntegrationTestEnvResolution {
  readonly env: Record<string, string | undefined>;
  readonly validated: ValidatedTestDatabaseEnvironment;
}

/**
 * Loads raw key/value pairs from local `.env` files without mutating `process.env`.
 */
export function readLocalDotEnvValues(apiRootDir: string): Record<string, string> {
  const candidates = [resolve(apiRootDir, ".env"), resolve(apiRootDir, "../../.env")];
  const merged: Record<string, string> = {};
  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }
    const parsed = parseDotEnv(readFileSync(candidate, "utf8"));
    for (const [key, value] of Object.entries(parsed)) {
      if (merged[key] === undefined) {
        merged[key] = value;
      }
    }
  }
  return merged;
}

/**
 * Resolves and validates the environment for `test:integration`.
 *
 * Guarantees:
 * 1. Incoming shell DB variables are audited BEFORE any `.env` lookup so shell
 *    variables can never silently redirect tests to Production, Neon, DEV, or UAT.
 * 2. When no DB URLs are set in the shell, explicitly wires local `localhost` /
 *    `127.0.0.1` `duwunstar_platform_test` and `duwunstar_test` using ONLY local
 *    connection host/port/app-password metadata (never `.env`'s DEV DB URLs).
 * 3. Strips all direct/migrator/shadow/admin URLs before returning child env.
 */
export function buildValidatedIntegrationTestEnv(
  shellEnv: Readonly<Record<string, string | undefined>>,
  dotEnvValues: Readonly<Record<string, string | undefined>>,
): IntegrationTestEnvResolution {
  const context = "integration tests (test:integration)";

  const shellNodeEnv = (shellEnv["NODE_ENV"] ?? "").trim().toLowerCase();
  if (
    shellNodeEnv === "production" ||
    shellNodeEnv === "prod" ||
    shellNodeEnv === "staging" ||
    shellNodeEnv === "uat"
  ) {
    throw new DatabaseTargetGuardError(
      "STRICT_NODE_ENV_FORBIDDEN",
      `Refusing to run ${context} when NODE_ENV="${shellNodeEnv}".`,
    );
  }

  for (const adminKey of ["NEON_PLATFORM_ADMIN_URL", "NEON_BUSINESS_ADMIN_URL"] as const) {
    if ((shellEnv[adminKey] ?? "").trim().length > 0) {
      throw new DatabaseTargetGuardError(
        "NEON_ADMIN_ENV_FORBIDDEN",
        `Refusing to run ${context} while ${adminKey} is exported in the shell. Clear Neon admin credentials first.`,
      );
    }
  }

  for (const directKey of [
    "DIRECT_DATABASE_URL",
    "PLATFORM_DIRECT_DATABASE_URL",
    "BUSINESS_DIRECT_DATABASE_URL",
  ] as const) {
    const rawDirect = (shellEnv[directKey] ?? "").trim();
    if (rawDirect.length > 0) {
      assertSafeTestDatabaseTarget(rawDirect, directKey, {
        context,
        rejectPrivilegedRoles: false,
      });
    }
  }

  const defaultBusinessDbKey = (shellEnv["DEFAULT_BUSINESS_DB_KEY"] ?? "duwunstar")
    .trim()
    .toLowerCase();
  const defaultBusinessEnvKey = `BUSINESS_DB_URL_${defaultBusinessDbKey.toUpperCase()}`;

  const rawShellPlatform = (shellEnv["PLATFORM_DATABASE_URL"] ?? "").trim();
  const rawShellBusiness = (shellEnv[defaultBusinessEnvKey] ?? "").trim();
  const hasShellPlatform = rawShellPlatform.length > 0;
  const hasShellBusiness = rawShellBusiness.length > 0;

  // Validate any explicitly exported shell business DB URLs immediately so they
  // cannot silently redirect tests to DEV/UAT/Neon/Production.
  for (const [key, value] of Object.entries(shellEnv)) {
    if (!key.startsWith("BUSINESS_DB_URL_") || (value ?? "").trim().length === 0) {
      continue;
    }
    assertSafeTestDatabaseTarget(value, key, {
      context,
      expectedSchemaRole: "business",
      ...(key === defaultBusinessEnvKey ? { expectedDbName: DEFAULT_TEST_BUSINESS_DB } : {}),
    });
  }

  if (hasShellPlatform) {
    assertSafeTestDatabaseTarget(rawShellPlatform, "PLATFORM_DATABASE_URL", {
      context,
      expectedSchemaRole: "platform",
      expectedDbName: DEFAULT_TEST_PLATFORM_DB,
    });
  }

  if (hasShellPlatform !== hasShellBusiness) {
    const missingKey = hasShellPlatform ? defaultBusinessEnvKey : "PLATFORM_DATABASE_URL";
    throw new DatabaseTargetGuardError(
      "MISSING_DATABASE_URL",
      `Partial shell database override detected for ${context}: ${missingKey} is missing. Provide both PLATFORM_DATABASE_URL and ${defaultBusinessEnvKey} targeting local *_test databases, or unset both to use local *_test defaults.`,
    );
  }

  const childEnv: Record<string, string | undefined> = { ...shellEnv };
  for (const forbiddenKey of FORBIDDEN_DIRECT_OR_SHADOW_KEYS) {
    delete childEnv[forbiddenKey];
  }

  // Carry over safe non-DB defaults from local `.env` when missing from shell.
  for (const safeKey of SAFE_NON_DB_DOTENV_KEYS) {
    if ((childEnv[safeKey] ?? "").trim().length === 0 && dotEnvValues[safeKey]) {
      childEnv[safeKey] = dotEnvValues[safeKey];
    }
  }

  childEnv["NODE_ENV"] = "test";
  childEnv["DEFAULT_BUSINESS_DB_KEY"] = defaultBusinessDbKey;

  if (!hasShellPlatform && !hasShellBusiness) {
    const localHost = (dotEnvValues["POSTGRES_HOST"] ?? "localhost").trim().toLowerCase();
    if (!LOCAL_HOSTS.has(localHost)) {
      throw new DatabaseTargetGuardError(
        "NON_LOCAL_HOST_FORBIDDEN",
        `Refusing to derive local test URLs for ${context}: POSTGRES_HOST="${localHost}" is not localhost or 127.0.0.1.`,
      );
    }
    const localPort = (dotEnvValues["POSTGRES_PORT"] ?? "5432").trim();
    if (!/^\d+$/.test(localPort)) {
      throw new DatabaseTargetGuardError(
        "INVALID_DATABASE_URL",
        `Refusing to derive local test URLs for ${context}: POSTGRES_PORT must be numeric.`,
      );
    }
    const appPassword = (dotEnvValues["RETAIL_ERP_APP_PASSWORD"] ?? "app_dev_only").trim();
    const encodedPassword = encodeURIComponent(appPassword);

    childEnv["PLATFORM_DATABASE_URL"] =
      `postgresql://retail_erp_app:${encodedPassword}@${localHost}:${localPort}/${DEFAULT_TEST_PLATFORM_DB}`;
    childEnv[defaultBusinessEnvKey] =
      `postgresql://retail_erp_app:${encodedPassword}@${localHost}:${localPort}/${DEFAULT_TEST_BUSINESS_DB}`;
  }

  const validated = assertSafeTestDatabaseEnvironment(childEnv, {
    context,
    expectedPlatformDbName: DEFAULT_TEST_PLATFORM_DB,
    expectedBusinessDbName: DEFAULT_TEST_BUSINESS_DB,
    rejectUnsafeDirectUrls: true,
  });

  return { env: childEnv, validated };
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
  const dotEnvValues = readLocalDotEnvValues(apiRootDir);
  const { env, validated } = buildValidatedIntegrationTestEnv(process.env, dotEnvValues);

  process.stdout.write(
    `[test:integration] Verified local test targets: platform=${validated.platformTarget.safeTargetLabel} business=${validated.businessTarget.safeTargetLabel}\n`,
  );

  const extraArgs = process.argv.slice(2);
  if (extraArgs[0] === "--") {
    extraArgs.shift();
  }
  const vitestArgs = [
    "exec",
    "vitest",
    "run",
    "--config",
    "vitest.integration.config.ts",
    ...extraArgs,
  ];
  const child = spawn("pnpm", vitestArgs, {
    cwd: apiRootDir,
    env: env as NodeJS.ProcessEnv,
    stdio: "inherit",
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exitCode = code ?? 1;
  });
}

if (isDirectMainExecution()) {
  try {
    main();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[test:integration] BLOCKED: ${message}`);
    process.exitCode = 1;
  }
}
