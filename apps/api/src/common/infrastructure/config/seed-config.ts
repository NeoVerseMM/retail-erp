export type SeedProfile = "dev" | "uat" | "prod";

export interface ResolvedSeedConfig {
  readonly seedProfile: SeedProfile;
  readonly nodeEnv: string;
  readonly platformDirectUrl: string;
  readonly businessDirectUrl: string;
  readonly platformDbName: string;
  readonly businessDbName: string;
  readonly defaultBusinessDbKey: string;
  readonly adminPassword: string;
  readonly customerPasscode: string | undefined;
  readonly superAdminTotpSecret: string;
  readonly mfaEncryptionKey: string;
}

export const DEV_DEFAULT_ADMIN_PASSWORD = "DevAdmin#2026!";
export const DEV_DEFAULT_CUSTOMER_PASSCODE = "246810";
export const DEV_DEFAULT_SUPERADMIN_TOTP_SECRET = "JBSWY3DPEHPK3PXP";
export const DEV_DEFAULT_MFA_ENCRYPTION_KEY = "dev-only-mfa-fallback-key-32-chars!!";

const KNOWN_DEV_OR_PLACEHOLDER_SECRETS = new Set<string>([
  DEV_DEFAULT_ADMIN_PASSWORD.toLowerCase(),
  DEV_DEFAULT_CUSTOMER_PASSCODE,
  DEV_DEFAULT_SUPERADMIN_TOTP_SECRET.toLowerCase(),
  DEV_DEFAULT_MFA_ENCRYPTION_KEY.toLowerCase(),
  "ci-test-mfa-encryption-key-min-32-chars!!",
  "ci-test-jwt-access-secret-min-32-chars!!",
  "app_dev_only",
  "migrator_dev_only",
  "password",
  "admin1234",
  "changeme",
  "000000",
  "111111",
  "123456",
  "654321",
]);

const DISALLOWED_SECRET_SUBSTRINGS = ["change_me", "dev-only", "dev_only", "ci-test", "ci_test"];
const NON_PROD_DB_TOKEN =
  /(^|[_-])(dev|uat|test|shadow|staging|demo|local)($|[_-])|(dev|uat|test|shadow)$/i;
const UAT_DISALLOWED_DB_TOKEN = /(^|[_-])(dev|test|shadow|demo|local)($|[_-])|(dev|test|shadow)$/i;
const UAT_REQUIRED_DB_TOKEN = /uat/i;
const DEV_ALLOWED_DB_TOKEN = /(dev|(^|[_-])test($|[_-])|test$)/i;
const BASE32_SECRET_PATTERN = /^[A-Z2-7]{16,}=*$/i;
const PASSCODE_PATTERN = /^\d{6,12}$/;
const DB_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

export function isKnownDevOrPlaceholderValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized.length === 0) {
    return true;
  }
  if (KNOWN_DEV_OR_PLACEHOLDER_SECRETS.has(normalized)) {
    return true;
  }
  return DISALLOWED_SECRET_SUBSTRINGS.some((token) => normalized.includes(token));
}

export function isLocalEnvAutoLoadAllowed(env: NodeJS.ProcessEnv): boolean {
  const explicit = (env["SEED_PROFILE"] ?? "").trim().toLowerCase();
  const nodeEnv = (env["NODE_ENV"] ?? "").trim().toLowerCase();
  if (explicit === "prod" || explicit === "uat") {
    return false;
  }
  if (nodeEnv === "production" || nodeEnv === "uat") {
    return false;
  }
  return true;
}

export function extractDatabaseName(connectionUrl: string, envVarName: string): string {
  const trimmed = connectionUrl.trim();
  if (trimmed.length === 0) {
    throw new Error(`${envVarName} must be set to run database seeding.`);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${envVarName} must be a valid PostgreSQL connection URL.`);
  }

  const dbName = parsed.pathname.replace(/^\/+/, "").trim();
  if (dbName.length === 0) {
    throw new Error(`${envVarName} must include a target PostgreSQL database name.`);
  }

  return dbName;
}

function resolveProfileAndCheckEnvConsistency(env: NodeJS.ProcessEnv): {
  readonly seedProfile: SeedProfile;
  readonly nodeEnv: string;
} {
  const explicitRaw = (env["SEED_PROFILE"] ?? "").trim().toLowerCase();
  const nodeEnv = (env["NODE_ENV"] ?? "").trim().toLowerCase();

  let seedProfile: SeedProfile;
  if (explicitRaw.length > 0) {
    if (explicitRaw !== "dev" && explicitRaw !== "uat" && explicitRaw !== "prod") {
      throw new Error("Invalid SEED_PROFILE. Expected one of: dev, uat, prod.");
    }
    seedProfile = explicitRaw;
  } else if (nodeEnv === "production") {
    seedProfile = "prod";
  } else if (nodeEnv === "uat") {
    seedProfile = "uat";
  } else {
    seedProfile = "dev";
  }

  if (nodeEnv === "production" && seedProfile !== "prod") {
    throw new Error("Refusing to run a non-production SEED_PROFILE when NODE_ENV=production.");
  }

  if (seedProfile === "prod" && nodeEnv !== "production") {
    throw new Error(
      "SEED_PROFILE=prod requires NODE_ENV=production; refusing to seed production under a non-production NODE_ENV.",
    );
  }

  if (seedProfile === "uat" && (nodeEnv === "production" || nodeEnv === "development")) {
    throw new Error("SEED_PROFILE=uat cannot run when NODE_ENV is 'production' or 'development'.");
  }

  return { seedProfile, nodeEnv };
}

function validateDatabaseTargets(
  seedProfile: SeedProfile,
  platformDbName: string,
  businessDbName: string,
): void {
  if (platformDbName === businessDbName) {
    throw new Error(
      "PLATFORM_DIRECT_DATABASE_URL and BUSINESS_DIRECT_DATABASE_URL must target separate databases.",
    );
  }

  if (!platformDbName.toLowerCase().includes("platform")) {
    throw new Error(
      "PLATFORM_DIRECT_DATABASE_URL must point to a Platform database name containing 'platform'.",
    );
  }

  if (businessDbName.toLowerCase().includes("platform")) {
    throw new Error(
      "BUSINESS_DIRECT_DATABASE_URL must point to a Business database (not a Platform database).",
    );
  }

  if (seedProfile === "prod") {
    if (NON_PROD_DB_TOKEN.test(platformDbName) || NON_PROD_DB_TOKEN.test(businessDbName)) {
      throw new Error(
        "SEED_PROFILE=prod refuses to run against non-production (dev/uat/test/shadow) databases.",
      );
    }
    return;
  }

  if (seedProfile === "uat") {
    if (
      !UAT_REQUIRED_DB_TOKEN.test(platformDbName) ||
      !UAT_REQUIRED_DB_TOKEN.test(businessDbName)
    ) {
      throw new Error(
        "SEED_PROFILE=uat requires both Platform and Business database names to target UAT.",
      );
    }
    if (
      UAT_DISALLOWED_DB_TOKEN.test(platformDbName) ||
      UAT_DISALLOWED_DB_TOKEN.test(businessDbName)
    ) {
      throw new Error(
        "SEED_PROFILE=uat cannot target development, test, shadow, or demo databases.",
      );
    }
    return;
  }

  // seedProfile === "dev"
  if (
    /(^|[_-])uat($|[_-])|uat$/i.test(platformDbName) ||
    /(^|[_-])uat($|[_-])|uat$/i.test(businessDbName)
  ) {
    throw new Error("SEED_PROFILE=dev cannot target UAT databases.");
  }
  if (!DEV_ALLOWED_DB_TOKEN.test(platformDbName) || !DEV_ALLOWED_DB_TOKEN.test(businessDbName)) {
    throw new Error(
      "SEED_PROFILE=dev requires dev or test database names and refuses to target Production databases.",
    );
  }
}

function requireStrictSecret(
  rawValue: string | undefined,
  envVarName: string,
  minLength: number,
  profileLabel: "UAT" | "production",
): string {
  const value = (rawValue ?? "").trim();
  if (value.length === 0) {
    throw new Error(`${envVarName} must be provided explicitly for ${profileLabel} seeding.`);
  }
  if (isKnownDevOrPlaceholderValue(value)) {
    throw new Error(
      `${envVarName} cannot use a development default or placeholder value in ${profileLabel}.`,
    );
  }
  if (value.length < minLength) {
    throw new Error(`${envVarName} must be at least ${minLength} characters in ${profileLabel}.`);
  }
  return value;
}

function resolveStrictSecrets(
  env: NodeJS.ProcessEnv,
  profile: "uat" | "prod",
): {
  readonly adminPassword: string;
  readonly customerPasscode: string | undefined;
  readonly superAdminTotpSecret: string;
  readonly mfaEncryptionKey: string;
} {
  const label = profile === "prod" ? "production" : "UAT";
  const minPasswordLen = profile === "prod" ? 12 : 10;

  const adminPassword = requireStrictSecret(
    env["SEED_ADMIN_PASSWORD"],
    "SEED_ADMIN_PASSWORD",
    minPasswordLen,
    label,
  );

  const superAdminTotpSecret = requireStrictSecret(
    env["SEED_SUPERADMIN_TOTP_SECRET"],
    "SEED_SUPERADMIN_TOTP_SECRET",
    16,
    label,
  );
  if (!BASE32_SECRET_PATTERN.test(superAdminTotpSecret)) {
    throw new Error(`SEED_SUPERADMIN_TOTP_SECRET must be a valid Base32 secret in ${label}.`);
  }

  // Never fall back to JWT_ACCESS_SECRET or any dev key in UAT or Production.
  const mfaEncryptionKey = requireStrictSecret(
    env["MFA_ENCRYPTION_KEY"],
    "MFA_ENCRYPTION_KEY",
    32,
    label,
  );

  const rawPasscode = (env["SEED_CUSTOMER_PASSCODE"] ?? "").trim();
  let customerPasscode: string | undefined;
  if (rawPasscode.length > 0) {
    if (isKnownDevOrPlaceholderValue(rawPasscode) || !PASSCODE_PATTERN.test(rawPasscode)) {
      throw new Error(
        `SEED_CUSTOMER_PASSCODE cannot use a development default or trivial digits in ${label}.`,
      );
    }
    if (profile === "uat") {
      customerPasscode = rawPasscode;
    }
  }

  return {
    adminPassword,
    customerPasscode,
    superAdminTotpSecret,
    mfaEncryptionKey,
  };
}

export function resolveSeedRuntimeConfig(env: NodeJS.ProcessEnv): ResolvedSeedConfig {
  const { seedProfile, nodeEnv } = resolveProfileAndCheckEnvConsistency(env);

  const platformDirectUrl = (env["PLATFORM_DIRECT_DATABASE_URL"] ?? "").trim();
  const businessDirectUrl = (env["BUSINESS_DIRECT_DATABASE_URL"] ?? "").trim();
  const platformDbName = extractDatabaseName(platformDirectUrl, "PLATFORM_DIRECT_DATABASE_URL");
  const businessDbName = extractDatabaseName(businessDirectUrl, "BUSINESS_DIRECT_DATABASE_URL");

  validateDatabaseTargets(seedProfile, platformDbName, businessDbName);

  const defaultBusinessDbKey = (env["DEFAULT_BUSINESS_DB_KEY"] ?? "duwunstar").trim().toLowerCase();
  if (!DB_KEY_PATTERN.test(defaultBusinessDbKey)) {
    throw new Error("DEFAULT_BUSINESS_DB_KEY must match /^[a-z][a-z0-9_]{1,63}$/.");
  }

  if (seedProfile === "prod" || seedProfile === "uat") {
    const strictSecrets = resolveStrictSecrets(env, seedProfile);
    return {
      seedProfile,
      nodeEnv,
      platformDirectUrl,
      businessDirectUrl,
      platformDbName,
      businessDbName,
      defaultBusinessDbKey,
      ...strictSecrets,
    };
  }

  const devAdminPassword = (env["SEED_ADMIN_PASSWORD"] ?? "").trim() || DEV_DEFAULT_ADMIN_PASSWORD;
  const devCustomerPasscode =
    (env["SEED_CUSTOMER_PASSCODE"] ?? "").trim() || DEV_DEFAULT_CUSTOMER_PASSCODE;
  const devTotpSecret =
    (env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "").trim() || DEV_DEFAULT_SUPERADMIN_TOTP_SECRET;
  const devMfaKey =
    (env["MFA_ENCRYPTION_KEY"] ?? "").trim() ||
    (env["JWT_ACCESS_SECRET"] ?? "").trim() ||
    DEV_DEFAULT_MFA_ENCRYPTION_KEY;

  return {
    seedProfile,
    nodeEnv,
    platformDirectUrl,
    businessDirectUrl,
    platformDbName,
    businessDbName,
    defaultBusinessDbKey,
    adminPassword: devAdminPassword,
    customerPasscode: devCustomerPasscode,
    superAdminTotpSecret: devTotpSecret,
    mfaEncryptionKey: devMfaKey,
  };
}
