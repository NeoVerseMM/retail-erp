import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseDotEnv } from "dotenv";
import { assertSafeTestDatabaseEnvironment } from "../src/common/infrastructure/config/database-target-guard.js";

const SAFE_NON_DB_KEYS = [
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
] as const;

export interface ResolvedIntegrationTestDbUrls {
  readonly platformDatabaseUrl: string;
  readonly businessDatabaseUrl: string;
}

/**
 * Validates and returns the local `*_test` runtime database URLs for RLS
 * integration specs without ever auto-loading `.env` DEV database URLs.
 */
export function resolveIntegrationTestDatabaseUrls(
  suiteName: string,
): ResolvedIntegrationTestDbUrls {
  // Audit incoming env FIRST (before stripping direct URLs) so a polluted shell
  // carrying Neon/Production/DEV direct URLs fails closed immediately.
  assertSafeTestDatabaseEnvironment(process.env, {
    context: suiteName,
    expectedPlatformDbName: "duwunstar_platform_test",
    expectedBusinessDbName: "duwunstar_test",
    rejectUnsafeDirectUrls: true,
  });

  // Ensure test execution cannot touch migrator/direct credentials.
  delete process.env["DIRECT_DATABASE_URL"];
  delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
  delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

  const currentDir = dirname(fileURLToPath(import.meta.url));
  for (const envPath of [resolve(currentDir, "../../../.env"), resolve(currentDir, "../.env")]) {
    if (!existsSync(envPath)) {
      continue;
    }
    const parsed = parseDotEnv(readFileSync(envPath, "utf8"));
    for (const key of SAFE_NON_DB_KEYS) {
      if ((process.env[key] ?? "").trim().length === 0 && parsed[key]) {
        process.env[key] = parsed[key];
      }
    }
  }

  const platformDatabaseUrl = process.env["PLATFORM_DATABASE_URL"];
  const businessDatabaseUrl = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
  if (!platformDatabaseUrl || !businessDatabaseUrl) {
    throw new Error(
      `PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (local *_test, retail_erp_app) must be set to run ${suiteName}.`,
    );
  }

  return {
    platformDatabaseUrl,
    businessDatabaseUrl,
  };
}
