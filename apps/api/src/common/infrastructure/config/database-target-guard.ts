export type DatabaseTargetGuardErrorCode =
  | "MISSING_DATABASE_URL"
  | "INVALID_DATABASE_URL"
  | "MISSING_DATABASE_NAME"
  | "STRICT_NODE_ENV_FORBIDDEN"
  | "NEON_ENDPOINT_FORBIDDEN"
  | "NEON_ADMIN_ENV_FORBIDDEN"
  | "NON_LOCAL_HOST_FORBIDDEN"
  | "NON_TEST_DATABASE_FORBIDDEN"
  | "UNEXPECTED_TEST_DATABASE_NAME"
  | "DATABASE_ROLE_MISMATCH"
  | "PRIVILEGED_ROLE_FORBIDDEN"
  | "INVALID_DB_KEY"
  | "PRISMA_DANGEROUS_COMMAND_IN_PRODUCTION"
  | "PRISMA_DANGEROUS_COMMAND_ON_NEON"
  | "PRISMA_DANGEROUS_COMMAND_ON_REMOTE_HOST"
  | "PRISMA_DANGEROUS_COMMAND_ON_PROD_DB"
  | "PRISMA_POOLED_ENDPOINT_FORBIDDEN"
  | "PRISMA_PROD_DEPLOY_REQUIRES_PRODUCTION_NODE_ENV"
  | "PRISMA_PROD_DEPLOY_REQUIRES_MIGRATOR_ROLE"
  | "PRISMA_SCHEMA_DATABASE_MISMATCH"
  | "INVALID_DATABASE_ENV"
  | "DATABASE_ENV_MISMATCH"
  | "PREVIEW_PRODUCTION_FORBIDDEN"
  | "DATABASE_ENV_TARGET_MISMATCH"
  | "MIGRATION_TARGET_ENV_REQUIRED"
  | "MIGRATION_ROLE_REQUIRED";

export class DatabaseTargetGuardError extends Error {
  readonly code: DatabaseTargetGuardErrorCode;

  constructor(code: DatabaseTargetGuardErrorCode, message: string) {
    super(message);
    this.name = "DatabaseTargetGuardError";
    this.code = code;
  }
}

export interface ParsedDatabaseTarget {
  readonly envVarName: string;
  readonly host: string;
  readonly port: string;
  readonly databaseName: string;
  readonly username: string;
  readonly isLocalHost: boolean;
  readonly isNeonHost: boolean;
  readonly isPoolerHost: boolean;
  readonly safeTargetLabel: string;
}

export interface AssertSafeTestDatabaseTargetOptions {
  readonly context: string;
  readonly expectedSchemaRole?: "platform" | "business";
  readonly expectedDbName?: string;
  readonly rejectPrivilegedRoles?: boolean;
}

export interface AssertSafeTestDatabaseEnvironmentOptions {
  readonly context: string;
  readonly expectedPlatformDbName?: string;
  readonly expectedBusinessDbName?: string;
  readonly rejectUnsafeDirectUrls?: boolean;
}

export interface ValidatedTestDatabaseEnvironment {
  readonly defaultBusinessDbKey: string;
  readonly platformTarget: ParsedDatabaseTarget;
  readonly businessTarget: ParsedDatabaseTarget;
  readonly additionalBusinessTargets: readonly ParsedDatabaseTarget[];
}

export interface AssertSafePrismaCliTargetInput {
  readonly schemaKind: "platform" | "business";
  readonly directDatabaseUrl: string | undefined;
  readonly shadowDatabaseUrl?: string | undefined;
  readonly nodeEnv: string | undefined;
  readonly argv: readonly string[];
}

export type DatabaseEnvironmentName = "dev" | "test" | "uat" | "preview" | "production";
export type MigrationTargetEnvironment = "dev" | "test" | "uat" | "production";

export interface ValidatedRuntimeDatabaseEnvironment {
  readonly databaseEnv: DatabaseEnvironmentName;
  readonly defaultBusinessDbKey: string;
  readonly platformTarget: ParsedDatabaseTarget;
  readonly businessTarget?: ParsedDatabaseTarget;
  readonly additionalBusinessTargets: readonly ParsedDatabaseTarget[];
}

export interface ValidatedMigrationTargetEnvironment {
  readonly targetEnv: MigrationTargetEnvironment;
  readonly platformTarget: ParsedDatabaseTarget;
  readonly businessTarget: ParsedDatabaseTarget;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const STRICT_NON_TEST_NODE_ENVS = new Set(["production", "prod", "staging", "uat"]);
const PRIVILEGED_DB_ROLES = new Set([
  "neondb_owner",
  "neon_superuser",
  "postgres",
  "retail_erp_migrator",
]);
const VALID_DB_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const TEST_DB_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*_test$/i;
const NON_PROD_DB_TOKEN =
  /(^|[_-])(dev|uat|test|shadow|staging|demo|local)($|[_-])|(dev|uat|test|shadow)$/i;
const DEV_DB_TOKEN = /(^|[_-])dev($|[_-])|dev$/i;
const UAT_DB_TOKEN = /(^|[_-])uat($|[_-])|uat$/i;
const PREVIEW_DB_TOKEN = /(^|[_-])(preview|staging)($|[_-])|(preview|staging)$/i;
const PROD_DB_TOKEN = /(^|[_-])(prod|production)($|[_-])|(prod|production)$/i;

const PRISMA_TOP_LEVEL_COMMANDS = new Set([
  "migrate",
  "db",
  "validate",
  "generate",
  "format",
  "studio",
  "init",
  "version",
  "debug",
  "typedsql",
]);

const PRISMA_VALUE_FLAGS = new Set([
  "--config",
  "-c",
  "--schema",
  "--url",
  "--name",
  "-n",
  "--file",
  "--from-schema-datasource",
  "--to-schema-datamodel",
  "--from-url",
  "--to-url",
  "--output",
  "-o",
  "--applied",
  "--rolled-back",
  "--generator",
]);

const DANGEROUS_PRISMA_COMMANDS = new Map<string, string>([
  ["migrate reset", "prisma migrate reset"],
  ["migrate dev", "prisma migrate dev"],
  ["db push", "prisma db push"],
  ["db execute", "prisma db execute"],
]);

const NEON_ADMIN_ENV_KEYS = ["NEON_PLATFORM_ADMIN_URL", "NEON_BUSINESS_ADMIN_URL"] as const;
const DIRECT_DB_ENV_KEYS = [
  "DIRECT_DATABASE_URL",
  "PLATFORM_DIRECT_DATABASE_URL",
  "BUSINESS_DIRECT_DATABASE_URL",
] as const;

export function isProductionLikeDatabaseName(databaseName: string): boolean {
  const trimmed = databaseName.trim();
  if (trimmed.length === 0) {
    return true;
  }
  return !NON_PROD_DB_TOKEN.test(trimmed);
}

/**
 * Parses a PostgreSQL connection URL without ever echoing credentials or query
 * parameters in error messages.
 */
export function parseDatabaseTargetUrl(
  rawUrl: string | undefined,
  envVarName: string,
): ParsedDatabaseTarget {
  const trimmed = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (trimmed.length === 0) {
    throw new DatabaseTargetGuardError(
      "MISSING_DATABASE_URL",
      `${envVarName} must be configured with a valid PostgreSQL connection URL.`,
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new DatabaseTargetGuardError(
      "INVALID_DATABASE_URL",
      `${envVarName} is not a valid PostgreSQL connection URL (value redacted).`,
    );
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new DatabaseTargetGuardError(
      "INVALID_DATABASE_URL",
      `${envVarName} must use postgresql:// or postgres:// protocol (value redacted).`,
    );
  }

  const host = parsed.hostname.trim().toLowerCase();
  if (host.length === 0) {
    throw new DatabaseTargetGuardError(
      "INVALID_DATABASE_URL",
      `${envVarName} must include a database hostname (value redacted).`,
    );
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, "")).trim();
  if (databaseName.length === 0) {
    throw new DatabaseTargetGuardError(
      "MISSING_DATABASE_NAME",
      `${envVarName} must specify a target PostgreSQL database name (host=${host}).`,
    );
  }

  const username = decodeURIComponent(parsed.username).trim().toLowerCase();
  const port = parsed.port.trim() || "5432";
  const isLocalHost = LOCAL_HOSTS.has(host);
  const isNeonHost = host === "neon.tech" || host.endsWith(".neon.tech");
  const isPoolerHost =
    host.includes("-pooler.") || parsed.searchParams.get("pgbouncer")?.toLowerCase() === "true";

  return {
    envVarName,
    host,
    port,
    databaseName,
    username,
    isLocalHost,
    isNeonHost,
    isPoolerHost,
    safeTargetLabel: `${host}/${databaseName}`,
  };
}

function classifyNonTestDatabaseReason(databaseName: string): string {
  if (DEV_DB_TOKEN.test(databaseName)) {
    return "DEV database";
  }
  if (UAT_DB_TOKEN.test(databaseName)) {
    return "UAT database";
  }
  if (PROD_DB_TOKEN.test(databaseName) || isProductionLikeDatabaseName(databaseName)) {
    return "Production or production-named database";
  }
  return "non-_test database";
}

/**
 * Validates that a single PostgreSQL URL strictly targets an isolated local
 * `*_test` database (`localhost` or `127.0.0.1`, never `.neon.tech`, never
 * Production / DEV / UAT, and never a privileged/migrator role by default).
 */
export function assertSafeTestDatabaseTarget(
  rawUrl: string | undefined,
  envVarName: string,
  options: AssertSafeTestDatabaseTargetOptions,
): ParsedDatabaseTarget {
  const target = parseDatabaseTargetUrl(rawUrl, envVarName);
  const { context, expectedSchemaRole, expectedDbName, rejectPrivilegedRoles = true } = options;

  if (target.isNeonHost) {
    throw new DatabaseTargetGuardError(
      "NEON_ENDPOINT_FORBIDDEN",
      `Refusing to run ${context} against Neon endpoint (${envVarName} -> ${target.safeTargetLabel}). Only local localhost/127.0.0.1 *_test databases are permitted.`,
    );
  }

  if (!target.isLocalHost) {
    throw new DatabaseTargetGuardError(
      "NON_LOCAL_HOST_FORBIDDEN",
      `Refusing to run ${context} against non-local host (${envVarName} -> ${target.safeTargetLabel}). Only localhost or 127.0.0.1 is permitted.`,
    );
  }

  if (
    DEV_DB_TOKEN.test(target.databaseName) ||
    UAT_DB_TOKEN.test(target.databaseName) ||
    PROD_DB_TOKEN.test(target.databaseName) ||
    !TEST_DB_NAME_PATTERN.test(target.databaseName)
  ) {
    const classification = classifyNonTestDatabaseReason(target.databaseName);
    throw new DatabaseTargetGuardError(
      "NON_TEST_DATABASE_FORBIDDEN",
      `Refusing to run ${context} against ${classification} (${envVarName} -> ${target.safeTargetLabel}). Target database name must end with "_test".`,
    );
  }

  if (
    expectedSchemaRole === "platform" &&
    !target.databaseName.toLowerCase().includes("platform")
  ) {
    throw new DatabaseTargetGuardError(
      "DATABASE_ROLE_MISMATCH",
      `Refusing to run ${context}: ${envVarName} (${target.safeTargetLabel}) must target a Platform test database.`,
    );
  }

  if (expectedSchemaRole === "business" && target.databaseName.toLowerCase().includes("platform")) {
    throw new DatabaseTargetGuardError(
      "DATABASE_ROLE_MISMATCH",
      `Refusing to run ${context}: ${envVarName} (${target.safeTargetLabel}) must target a Business test database, not a Platform database.`,
    );
  }

  if (expectedDbName && target.databaseName.toLowerCase() !== expectedDbName.trim().toLowerCase()) {
    throw new DatabaseTargetGuardError(
      "UNEXPECTED_TEST_DATABASE_NAME",
      `Refusing to run ${context}: ${envVarName} targets "${target.databaseName}", expected "${expectedDbName}".`,
    );
  }

  if (
    rejectPrivilegedRoles &&
    target.username.length > 0 &&
    PRIVILEGED_DB_ROLES.has(target.username)
  ) {
    throw new DatabaseTargetGuardError(
      "PRIVILEGED_ROLE_FORBIDDEN",
      `Refusing to run ${context} using privileged/migrator role "${target.username}" on ${envVarName} (${target.safeTargetLabel}). Use retail_erp_app (NOBYPASSRLS).`,
    );
  }

  return target;
}

/**
 * Validates that an entire runtime environment (integration tests or POS
 * benchmark) strictly targets local `*_test` databases and carries no unsafe
 * Production/Neon/DEV/UAT redirection variables.
 */
export function assertSafeTestDatabaseEnvironment(
  env: Readonly<Record<string, string | undefined>>,
  options: AssertSafeTestDatabaseEnvironmentOptions,
): ValidatedTestDatabaseEnvironment {
  const {
    context,
    expectedPlatformDbName,
    expectedBusinessDbName,
    rejectUnsafeDirectUrls = false,
  } = options;

  const nodeEnv = (env["NODE_ENV"] ?? "").trim().toLowerCase();
  if (STRICT_NON_TEST_NODE_ENVS.has(nodeEnv)) {
    throw new DatabaseTargetGuardError(
      "STRICT_NODE_ENV_FORBIDDEN",
      `Refusing to run ${context} when NODE_ENV="${nodeEnv}".`,
    );
  }

  for (const adminKey of NEON_ADMIN_ENV_KEYS) {
    if ((env[adminKey] ?? "").trim().length > 0) {
      throw new DatabaseTargetGuardError(
        "NEON_ADMIN_ENV_FORBIDDEN",
        `Refusing to run ${context} while ${adminKey} is present in the environment. Clear Neon admin credentials from the shell first.`,
      );
    }
  }

  if (rejectUnsafeDirectUrls) {
    for (const directKey of DIRECT_DB_ENV_KEYS) {
      const rawDirect = (env[directKey] ?? "").trim();
      if (rawDirect.length > 0) {
        assertSafeTestDatabaseTarget(rawDirect, directKey, {
          context,
          rejectPrivilegedRoles: false,
        });
      }
    }
  }

  const defaultBusinessDbKey = (env["DEFAULT_BUSINESS_DB_KEY"] ?? "duwunstar").trim().toLowerCase();
  if (!VALID_DB_KEY_PATTERN.test(defaultBusinessDbKey)) {
    throw new DatabaseTargetGuardError(
      "INVALID_DB_KEY",
      `DEFAULT_BUSINESS_DB_KEY="${defaultBusinessDbKey}" is invalid for ${context}.`,
    );
  }

  const platformTarget = assertSafeTestDatabaseTarget(
    env["PLATFORM_DATABASE_URL"],
    "PLATFORM_DATABASE_URL",
    {
      context,
      expectedSchemaRole: "platform",
      expectedDbName: expectedPlatformDbName,
    },
  );

  const defaultBusinessEnvKey = `BUSINESS_DB_URL_${defaultBusinessDbKey.toUpperCase()}`;
  const businessTarget = assertSafeTestDatabaseTarget(
    env[defaultBusinessEnvKey],
    defaultBusinessEnvKey,
    {
      context,
      expectedSchemaRole: "business",
      expectedDbName: expectedBusinessDbName,
    },
  );

  const additionalBusinessTargets: ParsedDatabaseTarget[] = [];
  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith("BUSINESS_DB_URL_") || key === defaultBusinessEnvKey) {
      continue;
    }
    if ((value ?? "").trim().length === 0) {
      continue;
    }
    additionalBusinessTargets.push(
      assertSafeTestDatabaseTarget(value, key, {
        context,
        expectedSchemaRole: "business",
      }),
    );
  }

  return {
    defaultBusinessDbKey,
    platformTarget,
    businessTarget,
    additionalBusinessTargets,
  };
}

/**
 * Extracts normalized positional Prisma CLI command tokens (e.g. ["migrate", "reset"],
 * ["db", "push"], ["migrate", "deploy"]) from `process.argv`.
 */
export function extractPrismaCommandTokens(argv: readonly string[]): string[] {
  let startIndex = 0;
  const firstToken = (argv[0] ?? "").trim().toLowerCase();
  if (argv.length >= 2 && !PRISMA_TOP_LEVEL_COMMANDS.has(firstToken)) {
    startIndex = 2;
  }

  const tokens: string[] = [];
  for (let i = startIndex; i < argv.length; i += 1) {
    const raw = argv[i]?.trim() ?? "";
    if (raw.length === 0) {
      continue;
    }
    if (raw.startsWith("-")) {
      const lower = raw.toLowerCase();
      if (!lower.includes("=") && PRISMA_VALUE_FLAGS.has(lower)) {
        i += 1;
      }
      continue;
    }
    tokens.push(raw.toLowerCase());
  }

  return tokens;
}

/**
 * Guards `prisma/platform.config.ts` and `prisma/business.config.ts` against
 * executing destructive or non-deploy CLI commands on Production/Neon endpoints,
 * while preserving legitimate `prisma migrate deploy` in controlled CI/CD.
 */
export function assertSafePrismaCliTarget(input: AssertSafePrismaCliTargetInput): void {
  const tokens = extractPrismaCommandTokens(input.argv);
  const first = tokens[0] ?? "";
  const twoWordCommand = tokens.length >= 2 ? `${tokens[0]} ${tokens[1]}` : first;

  // Read-only / codegen commands never mutate database state.
  if (first === "generate" || first === "format" || first === "version") {
    return;
  }

  const envVarName =
    input.schemaKind === "platform"
      ? "PLATFORM_DIRECT_DATABASE_URL"
      : "BUSINESS_DIRECT_DATABASE_URL";
  const nodeEnv = (input.nodeEnv ?? "development").trim().toLowerCase();
  const isStrictEnv = STRICT_NON_TEST_NODE_ENVS.has(nodeEnv);

  const target = parseDatabaseTargetUrl(input.directDatabaseUrl, envVarName);
  const isProdNamedDb = isProductionLikeDatabaseName(target.databaseName);

  // Enforce schema-to-database parity in strict environments and against Neon/prod DBs.
  if (isStrictEnv || target.isNeonHost || isProdNamedDb) {
    const dbLower = target.databaseName.toLowerCase();
    if (input.schemaKind === "platform" && !dbLower.includes("platform")) {
      throw new DatabaseTargetGuardError(
        "PRISMA_SCHEMA_DATABASE_MISMATCH",
        `Refusing Prisma CLI command: ${envVarName} (${target.safeTargetLabel}) must target a Platform database for platform.config.ts.`,
      );
    }
    if (input.schemaKind === "business" && dbLower.includes("platform")) {
      throw new DatabaseTargetGuardError(
        "PRISMA_SCHEMA_DATABASE_MISMATCH",
        `Refusing Prisma CLI command: ${envVarName} (${target.safeTargetLabel}) must target a Business database for business.config.ts.`,
      );
    }
  }

  const dangerousLabel = DANGEROUS_PRISMA_COMMANDS.get(twoWordCommand);
  if (dangerousLabel) {
    if (nodeEnv === "production" || nodeEnv === "prod") {
      throw new DatabaseTargetGuardError(
        "PRISMA_DANGEROUS_COMMAND_IN_PRODUCTION",
        `Refusing to run "${dangerousLabel}" when NODE_ENV="${nodeEnv}" (${target.safeTargetLabel}). Only controlled "prisma migrate deploy" is permitted in production.`,
      );
    }
    if (target.isNeonHost) {
      throw new DatabaseTargetGuardError(
        "PRISMA_DANGEROUS_COMMAND_ON_NEON",
        `Refusing to run "${dangerousLabel}" against Neon endpoint (${envVarName} -> ${target.safeTargetLabel}). Use local PostgreSQL for development migrations and "prisma migrate deploy" for Neon.`,
      );
    }
    if (!target.isLocalHost) {
      throw new DatabaseTargetGuardError(
        "PRISMA_DANGEROUS_COMMAND_ON_REMOTE_HOST",
        `Refusing to run "${dangerousLabel}" against non-local host (${envVarName} -> ${target.safeTargetLabel}).`,
      );
    }
    if (isProdNamedDb) {
      throw new DatabaseTargetGuardError(
        "PRISMA_DANGEROUS_COMMAND_ON_PROD_DB",
        `Refusing to run "${dangerousLabel}" against production-named database (${envVarName} -> ${target.safeTargetLabel}).`,
      );
    }

    if ((input.shadowDatabaseUrl ?? "").trim().length > 0) {
      const shadowEnvName =
        input.schemaKind === "platform"
          ? "PLATFORM_SHADOW_DATABASE_URL"
          : "BUSINESS_SHADOW_DATABASE_URL";
      const shadowTarget = parseDatabaseTargetUrl(input.shadowDatabaseUrl, shadowEnvName);
      if (shadowTarget.isNeonHost) {
        throw new DatabaseTargetGuardError(
          "PRISMA_DANGEROUS_COMMAND_ON_NEON",
          `Refusing to run "${dangerousLabel}" with Neon shadow database (${shadowEnvName} -> ${shadowTarget.safeTargetLabel}).`,
        );
      }
      if (!shadowTarget.isLocalHost) {
        throw new DatabaseTargetGuardError(
          "PRISMA_DANGEROUS_COMMAND_ON_REMOTE_HOST",
          `Refusing to run "${dangerousLabel}" with non-local shadow database (${shadowEnvName} -> ${shadowTarget.safeTargetLabel}).`,
        );
      }
      if (isProductionLikeDatabaseName(shadowTarget.databaseName)) {
        throw new DatabaseTargetGuardError(
          "PRISMA_DANGEROUS_COMMAND_ON_PROD_DB",
          `Refusing to run "${dangerousLabel}" with production-named shadow database (${shadowEnvName} -> ${shadowTarget.safeTargetLabel}).`,
        );
      }
    }
    return;
  }

  // Legitimate migration execution (`migrate deploy` / `migrate resolve`)
  if (twoWordCommand === "migrate deploy" || twoWordCommand === "migrate resolve") {
    if (target.isPoolerHost) {
      throw new DatabaseTargetGuardError(
        "PRISMA_POOLED_ENDPOINT_FORBIDDEN",
        `Refusing to run "prisma ${twoWordCommand}" over a pooled PgBouncer endpoint (${envVarName} -> ${target.safeTargetLabel}). Use a direct unpooled endpoint.`,
      );
    }

    if (isProdNamedDb && nodeEnv !== "production") {
      throw new DatabaseTargetGuardError(
        "PRISMA_PROD_DEPLOY_REQUIRES_PRODUCTION_NODE_ENV",
        `Refusing to run "prisma ${twoWordCommand}" against production database (${envVarName} -> ${target.safeTargetLabel}) with NODE_ENV="${nodeEnv}". Controlled production deployments must set NODE_ENV=production.`,
      );
    }

    if ((isProdNamedDb || nodeEnv === "production") && target.username !== "retail_erp_migrator") {
      throw new DatabaseTargetGuardError(
        "PRISMA_PROD_DEPLOY_REQUIRES_MIGRATOR_ROLE",
        `Refusing to run "prisma ${twoWordCommand}" against production target (${envVarName} -> ${target.safeTargetLabel}) as role "${target.username || "<empty>"}". Production migrations must connect as retail_erp_migrator.`,
      );
    }
  }
}

function readTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeExplicitDatabaseEnv(raw: string): MigrationTargetEnvironment | null {
  const lower = raw.trim().toLowerCase();
  if (lower.length === 0) {
    return null;
  }
  if (lower === "dev" || lower === "development") {
    return "dev";
  }
  if (lower === "test") {
    return "test";
  }
  if (lower === "uat" || lower === "staging") {
    return "uat";
  }
  if (lower === "prod" || lower === "production") {
    return "production";
  }
  throw new DatabaseTargetGuardError(
    "INVALID_DATABASE_ENV",
    `Invalid DATABASE_ENV="${raw}". Expected one of: dev, test, uat, production.`,
  );
}

/**
 * Resolves the effective runtime database environment from `DATABASE_ENV`,
 * `VERCEL_ENV`, and `NODE_ENV`, failing closed on dangerous combinations
 * (for example Vercel Preview attempting to declare `DATABASE_ENV=production`).
 */
export function resolveRuntimeDatabaseEnvironment(
  config: Readonly<Record<string, unknown>>,
): DatabaseEnvironmentName {
  const explicitDbEnv = normalizeExplicitDatabaseEnv(readTrimmedString(config["DATABASE_ENV"]));
  const nodeEnv = readTrimmedString(config["NODE_ENV"]).toLowerCase() || "development";
  const vercelEnv = readTrimmedString(config["VERCEL_ENV"]).toLowerCase();

  if (vercelEnv === "preview") {
    if (explicitDbEnv === "production") {
      throw new DatabaseTargetGuardError(
        "PREVIEW_PRODUCTION_FORBIDDEN",
        'Refusing to boot Vercel Preview (VERCEL_ENV="preview") with DATABASE_ENV="production". Preview deployments must target isolated UAT or DEV databases.',
      );
    }
    return explicitDbEnv ?? "preview";
  }

  if (explicitDbEnv !== null) {
    if (explicitDbEnv === "production" && nodeEnv !== "production") {
      throw new DatabaseTargetGuardError(
        "DATABASE_ENV_MISMATCH",
        `Refusing to run with DATABASE_ENV="production" when NODE_ENV="${nodeEnv}". Production database targets require NODE_ENV="production".`,
      );
    }
    if (nodeEnv === "production" && (explicitDbEnv === "dev" || explicitDbEnv === "test")) {
      throw new DatabaseTargetGuardError(
        "DATABASE_ENV_MISMATCH",
        `Refusing to run with DATABASE_ENV="${explicitDbEnv}" when NODE_ENV="production" outside Vercel Preview.`,
      );
    }
    if ((nodeEnv === "uat" || nodeEnv === "staging") && explicitDbEnv !== "uat") {
      throw new DatabaseTargetGuardError(
        "DATABASE_ENV_MISMATCH",
        `Refusing to run with DATABASE_ENV="${explicitDbEnv}" when NODE_ENV="${nodeEnv}".`,
      );
    }
    return explicitDbEnv;
  }

  if (nodeEnv === "production") {
    return "production";
  }
  if (nodeEnv === "uat" || nodeEnv === "staging") {
    return "uat";
  }
  if (nodeEnv === "test") {
    return "test";
  }
  return "dev";
}

function assertDatabaseMatchesEnvironment(
  target: ParsedDatabaseTarget,
  databaseEnv: DatabaseEnvironmentName,
  context: string,
): void {
  const dbName = target.databaseName;
  const isProdNamed = isProductionLikeDatabaseName(dbName);

  if (databaseEnv === "test") {
    if (target.isNeonHost) {
      throw new DatabaseTargetGuardError(
        "NEON_ENDPOINT_FORBIDDEN",
        `Refusing ${context} in test environment against Neon endpoint (${target.envVarName} -> ${target.safeTargetLabel}).`,
      );
    }
    if (!target.isLocalHost) {
      throw new DatabaseTargetGuardError(
        "NON_LOCAL_HOST_FORBIDDEN",
        `Refusing ${context} in test environment against non-local host (${target.envVarName} -> ${target.safeTargetLabel}).`,
      );
    }
    if (
      DEV_DB_TOKEN.test(dbName) ||
      UAT_DB_TOKEN.test(dbName) ||
      PROD_DB_TOKEN.test(dbName) ||
      !TEST_DB_NAME_PATTERN.test(dbName)
    ) {
      throw new DatabaseTargetGuardError(
        "DATABASE_ENV_TARGET_MISMATCH",
        `Refusing ${context} in test environment against non-_test database (${target.envVarName} -> ${target.safeTargetLabel}).`,
      );
    }
    return;
  }

  if (databaseEnv === "dev") {
    if (
      !DEV_DB_TOKEN.test(dbName) ||
      UAT_DB_TOKEN.test(dbName) ||
      TEST_DB_NAME_PATTERN.test(dbName)
    ) {
      throw new DatabaseTargetGuardError(
        "DATABASE_ENV_TARGET_MISMATCH",
        `Refusing ${context} in dev environment against non-DEV database (${target.envVarName} -> ${target.safeTargetLabel}). Expected a DEV database name (e.g. duwunstar_platform_dev / duwunstardev).`,
      );
    }
    return;
  }

  if (databaseEnv === "uat") {
    if (
      (!UAT_DB_TOKEN.test(dbName) && !PREVIEW_DB_TOKEN.test(dbName)) ||
      DEV_DB_TOKEN.test(dbName) ||
      TEST_DB_NAME_PATTERN.test(dbName)
    ) {
      throw new DatabaseTargetGuardError(
        "DATABASE_ENV_TARGET_MISMATCH",
        `Refusing ${context} in uat environment against non-UAT database (${target.envVarName} -> ${target.safeTargetLabel}). Expected a UAT database name (e.g. duwunstar_platform_uat / duwunstaruat).`,
      );
    }
    return;
  }

  if (databaseEnv === "preview") {
    if (isProdNamed || PROD_DB_TOKEN.test(dbName)) {
      throw new DatabaseTargetGuardError(
        "PREVIEW_PRODUCTION_FORBIDDEN",
        `Refusing ${context} in Vercel Preview against Production database (${target.envVarName} -> ${target.safeTargetLabel}). Point Preview deployments to isolated UAT or DEV databases.`,
      );
    }
    if (
      !UAT_DB_TOKEN.test(dbName) &&
      !DEV_DB_TOKEN.test(dbName) &&
      !PREVIEW_DB_TOKEN.test(dbName)
    ) {
      throw new DatabaseTargetGuardError(
        "DATABASE_ENV_TARGET_MISMATCH",
        `Refusing ${context} in Vercel Preview against unrecognized database (${target.envVarName} -> ${target.safeTargetLabel}). Expected a UAT, DEV, or Preview database name.`,
      );
    }
    return;
  }

  // production
  if (!isProdNamed) {
    throw new DatabaseTargetGuardError(
      "DATABASE_ENV_TARGET_MISMATCH",
      `Refusing ${context} in production environment against non-production database (${target.envVarName} -> ${target.safeTargetLabel}).`,
    );
  }
}

/**
 * Validates NestJS runtime database configuration (`PLATFORM_DATABASE_URL` and
 * `BUSINESS_DB_URL_*`) at application startup:
 * - Enforces runtime role separation (rejects migrator/superuser roles)
 * - Enforces Platform vs. Business database parity
 * - Fails fast when target DB names do not match `DATABASE_ENV` / `VERCEL_ENV` / `NODE_ENV`
 * - Blocks Vercel Preview from connecting to Production databases
 */
export function assertSafeRuntimeDatabaseEnvironment(
  config: Readonly<Record<string, unknown>>,
): ValidatedRuntimeDatabaseEnvironment {
  const databaseEnv = resolveRuntimeDatabaseEnvironment(config);
  const context = "API runtime startup";
  const defaultBusinessDbKey = (
    readTrimmedString(config["DEFAULT_BUSINESS_DB_KEY"]) || "duwunstar"
  ).toLowerCase();

  if (!VALID_DB_KEY_PATTERN.test(defaultBusinessDbKey)) {
    throw new DatabaseTargetGuardError(
      "INVALID_DB_KEY",
      "DEFAULT_BUSINESS_DB_KEY must match /^[a-z][a-z0-9_]{1,63}$/.",
    );
  }

  const validateRuntimeUrl = (
    rawUrl: string,
    envVarName: string,
    schemaRole: "platform" | "business",
  ): ParsedDatabaseTarget => {
    const target = parseDatabaseTargetUrl(rawUrl, envVarName);
    if (target.username.length > 0 && PRIVILEGED_DB_ROLES.has(target.username)) {
      throw new DatabaseTargetGuardError(
        "PRIVILEGED_ROLE_FORBIDDEN",
        `Refusing ${context} using privileged/migrator role "${target.username}" on ${envVarName} (${target.safeTargetLabel}). Runtime connections must use retail_erp_app (NOBYPASSRLS).`,
      );
    }
    const dbLower = target.databaseName.toLowerCase();
    if (schemaRole === "platform" && !dbLower.includes("platform")) {
      throw new DatabaseTargetGuardError(
        "DATABASE_ROLE_MISMATCH",
        `Refusing ${context}: ${envVarName} (${target.safeTargetLabel}) must target a Platform database.`,
      );
    }
    if (schemaRole === "business" && dbLower.includes("platform")) {
      throw new DatabaseTargetGuardError(
        "DATABASE_ROLE_MISMATCH",
        `Refusing ${context}: ${envVarName} (${target.safeTargetLabel}) must target a Business database, not a Platform database.`,
      );
    }
    assertDatabaseMatchesEnvironment(target, databaseEnv, context);
    return target;
  };

  const platformTarget = validateRuntimeUrl(
    readTrimmedString(config["PLATFORM_DATABASE_URL"]),
    "PLATFORM_DATABASE_URL",
    "platform",
  );

  const defaultBusinessEnvKey = `BUSINESS_DB_URL_${defaultBusinessDbKey.toUpperCase()}`;
  const rawDefaultBusinessUrl = readTrimmedString(config[defaultBusinessEnvKey]);
  const requiresDefaultBusiness =
    databaseEnv === "production" ||
    databaseEnv === "uat" ||
    databaseEnv === "preview" ||
    databaseEnv === "test";

  let businessTarget: ParsedDatabaseTarget | undefined;
  if (rawDefaultBusinessUrl.length > 0 || requiresDefaultBusiness) {
    businessTarget = validateRuntimeUrl(rawDefaultBusinessUrl, defaultBusinessEnvKey, "business");
  }

  const additionalBusinessTargets: ParsedDatabaseTarget[] = [];
  for (const [key, value] of Object.entries(config)) {
    if (!key.startsWith("BUSINESS_DB_URL_") || key === defaultBusinessEnvKey) {
      continue;
    }
    const trimmed = readTrimmedString(value);
    if (trimmed.length === 0) {
      continue;
    }
    additionalBusinessTargets.push(validateRuntimeUrl(trimmed, key, "business"));
  }

  return {
    databaseEnv,
    defaultBusinessDbKey,
    platformTarget,
    ...(businessTarget ? { businessTarget } : {}),
    additionalBusinessTargets,
  };
}

/**
 * Fail-closed target validator for controlled migration workflows and CLI
 * migration status checks (`dev`, `test`, `uat`, `production`).
 */
export function assertSafeMigrationTargetEnvironment(
  env: Readonly<Record<string, string | undefined>>,
  rawTargetEnv: string | undefined,
): ValidatedMigrationTargetEnvironment {
  const trimmedTarget = (rawTargetEnv ?? "").trim();
  if (trimmedTarget.length === 0) {
    throw new DatabaseTargetGuardError(
      "MIGRATION_TARGET_ENV_REQUIRED",
      "Target migration environment (DATABASE_ENV / --target-env) must be explicitly specified: dev, test, uat, or production.",
    );
  }
  const targetEnv = normalizeExplicitDatabaseEnv(trimmedTarget);
  if (!targetEnv) {
    throw new DatabaseTargetGuardError(
      "MIGRATION_TARGET_ENV_REQUIRED",
      "Target migration environment must be one of: dev, test, uat, production.",
    );
  }

  const context = `database migration (${targetEnv})`;
  const nodeEnv = (env["NODE_ENV"] ?? "").trim().toLowerCase();
  if (targetEnv === "production" && nodeEnv !== "production") {
    throw new DatabaseTargetGuardError(
      "PRISMA_PROD_DEPLOY_REQUIRES_PRODUCTION_NODE_ENV",
      `Refusing ${context} when NODE_ENV="${nodeEnv || "<unset>"}". Production migrations require NODE_ENV="production".`,
    );
  }

  const validateDirectUrl = (
    envVarName: "PLATFORM_DIRECT_DATABASE_URL" | "BUSINESS_DIRECT_DATABASE_URL",
    schemaRole: "platform" | "business",
  ): ParsedDatabaseTarget => {
    const target = parseDatabaseTargetUrl(env[envVarName], envVarName);
    if (target.isPoolerHost) {
      throw new DatabaseTargetGuardError(
        "PRISMA_POOLED_ENDPOINT_FORBIDDEN",
        `Refusing ${context} over pooled PgBouncer endpoint (${envVarName} -> ${target.safeTargetLabel}). Migrations require a direct unpooled endpoint.`,
      );
    }
    if (target.username !== "retail_erp_migrator") {
      throw new DatabaseTargetGuardError(
        "MIGRATION_ROLE_REQUIRED",
        `Refusing ${context} as role "${target.username || "<empty>"}" on ${envVarName} (${target.safeTargetLabel}). Migrations must connect as retail_erp_migrator.`,
      );
    }
    const dbLower = target.databaseName.toLowerCase();
    if (schemaRole === "platform" && !dbLower.includes("platform")) {
      throw new DatabaseTargetGuardError(
        "PRISMA_SCHEMA_DATABASE_MISMATCH",
        `Refusing ${context}: ${envVarName} (${target.safeTargetLabel}) must target a Platform database.`,
      );
    }
    if (schemaRole === "business" && dbLower.includes("platform")) {
      throw new DatabaseTargetGuardError(
        "PRISMA_SCHEMA_DATABASE_MISMATCH",
        `Refusing ${context}: ${envVarName} (${target.safeTargetLabel}) must target a Business database.`,
      );
    }
    assertDatabaseMatchesEnvironment(target, targetEnv, context);
    return target;
  };

  const platformTarget = validateDirectUrl("PLATFORM_DIRECT_DATABASE_URL", "platform");
  const businessTarget = validateDirectUrl("BUSINESS_DIRECT_DATABASE_URL", "business");

  return {
    targetEnv,
    platformTarget,
    businessTarget,
  };
}
