import { Logger } from "@nestjs/common";
import { assertSafeRuntimeDatabaseEnvironment } from "./database-target-guard.js";

const envLogger = new Logger("EnvValidation");

export function parseTrustProxyHops(env: Record<string, unknown>): number {
  const raw = env["TRUST_PROXY_HOPS"] ?? env["TRUST_PROXY"] ?? "1";
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!/^\d+$/.test(text)) {
    throw new Error("TRUST_PROXY_HOPS must be a non-negative integer.");
  }
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error("TRUST_PROXY_HOPS must be a valid non-negative integer.");
  }
  return parsed;
}

export function isStrictEnv(nodeEnv: string | undefined): boolean {
  const normalized = nodeEnv?.trim();
  return normalized === "production" || normalized === "staging" || normalized === "uat";
}

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const nodeEnv =
    typeof config["NODE_ENV"] === "string" ? config["NODE_ENV"].trim() : "development";
  const strictEnv = isStrictEnv(nodeEnv);

  parseTrustProxyHops(config);

  const platformDbUrl =
    typeof config["PLATFORM_DATABASE_URL"] === "string"
      ? config["PLATFORM_DATABASE_URL"].trim()
      : "";
  if (platformDbUrl.length === 0) {
    throw new Error("PLATFORM_DATABASE_URL must be configured.");
  }

  const defaultDbKey = (
    typeof config["DEFAULT_BUSINESS_DB_KEY"] === "string"
      ? config["DEFAULT_BUSINESS_DB_KEY"]
      : "duwunstar"
  )
    .trim()
    .toLowerCase();
  if (!/^[a-z][a-z0-9_]{1,63}$/.test(defaultDbKey)) {
    throw new Error("DEFAULT_BUSINESS_DB_KEY must match /^[a-z][a-z0-9_]{1,63}$/.");
  }
  const defaultBusinessEnvKey = `BUSINESS_DB_URL_${defaultDbKey.toUpperCase()}`;
  const defaultBusinessDbUrl =
    typeof config[defaultBusinessEnvKey] === "string"
      ? (config[defaultBusinessEnvKey] as string).trim()
      : "";
  if (strictEnv && defaultBusinessDbUrl.length === 0) {
    throw new Error(`${defaultBusinessEnvKey} must be configured in ${nodeEnv}.`);
  }

  // Fail fast when DB targets mismatch DATABASE_ENV / VERCEL_ENV / NODE_ENV,
  // when Vercel Preview points at Production DBs, or when a privileged/migrator
  // role is supplied for runtime connections.
  assertSafeRuntimeDatabaseEnvironment(config);

  const corsOrigin = typeof config["CORS_ORIGIN"] === "string" ? config["CORS_ORIGIN"].trim() : "";
  if (corsOrigin.includes("*")) {
    throw new Error("CORS_ORIGIN must never contain wildcard '*' when credentials are enabled.");
  }
  if (strictEnv && corsOrigin.length === 0) {
    throw new Error(`CORS_ORIGIN must be explicitly configured in ${nodeEnv}.`);
  }

  const jwtSecret =
    typeof config["JWT_ACCESS_SECRET"] === "string" ? config["JWT_ACCESS_SECRET"].trim() : "";
  const mfaKey =
    typeof config["MFA_ENCRYPTION_KEY"] === "string" ? config["MFA_ENCRYPTION_KEY"].trim() : "";
  const isUnsafeDevToken = (val: string): boolean => {
    const lower = val.toLowerCase();
    return (
      lower.includes("change_me") ||
      lower.includes("dev-only") ||
      lower.includes("dev_only") ||
      lower.includes("ci-test") ||
      lower.includes("ci_test")
    );
  };

  if (strictEnv) {
    if (jwtSecret.length < 32 || isUnsafeDevToken(jwtSecret)) {
      throw new Error(
        `JWT_ACCESS_SECRET must be at least 32 non-placeholder characters in ${nodeEnv}.`,
      );
    }
    if (mfaKey.length < 32 || isUnsafeDevToken(mfaKey)) {
      throw new Error(
        `MFA_ENCRYPTION_KEY must be at least 32 non-placeholder characters in ${nodeEnv}.`,
      );
    }
  }

  if (strictEnv && config["COOKIE_SECURE"] === "false") {
    throw new Error(`COOKIE_SECURE cannot be set to false in ${nodeEnv}.`);
  }

  const redisUrl = typeof config["REDIS_URL"] === "string" ? config["REDIS_URL"].trim() : "";
  if (redisUrl.length > 0 && !/^rediss?:\/\/.+/.test(redisUrl)) {
    throw new Error("REDIS_URL must be a valid redis:// or rediss:// connection URL.");
  }
  if (strictEnv && redisUrl.length === 0 && config["ALLOW_IN_MEMORY_RATE_LIMIT"] !== "true") {
    envLogger.warn(
      `REDIS_URL is not configured in ${nodeEnv}; falling back to per-instance in-memory rate limiting and L1 cache.`,
    );
  }

  const posRefreshTtl =
    typeof config["JWT_POS_REFRESH_TTL"] === "string" ? config["JWT_POS_REFRESH_TTL"].trim() : "";
  if (posRefreshTtl.length > 0 && !/^\d+[smhd]?$/i.test(posRefreshTtl)) {
    throw new Error("JWT_POS_REFRESH_TTL must be a valid duration string (e.g. '12h').");
  }

  const slowQueryThresholdRaw =
    typeof config["DB_SLOW_QUERY_THRESHOLD_MS"] === "string"
      ? config["DB_SLOW_QUERY_THRESHOLD_MS"].trim()
      : "";
  if (slowQueryThresholdRaw.length > 0) {
    const parsedThreshold = Number(slowQueryThresholdRaw);
    if (!Number.isFinite(parsedThreshold) || parsedThreshold < 1) {
      throw new Error("DB_SLOW_QUERY_THRESHOLD_MS must be a positive number of milliseconds.");
    }
  }

  const alertWebhookUrl =
    typeof config["ALERT_WEBHOOK_URL"] === "string" ? config["ALERT_WEBHOOK_URL"].trim() : "";
  if (alertWebhookUrl.length > 0) {
    const requiredProtocol = strictEnv ? /^https:\/\/.+/ : /^https?:\/\/.+/;
    if (!requiredProtocol.test(alertWebhookUrl)) {
      throw new Error(
        strictEnv
          ? `ALERT_WEBHOOK_URL must use https:// in ${nodeEnv}.`
          : "ALERT_WEBHOOK_URL must be a valid http:// or https:// URL.",
      );
    }
  }

  if (strictEnv) {
    const rawDriver =
      typeof config["STORAGE_DRIVER"] === "string"
        ? config["STORAGE_DRIVER"].trim().toLowerCase()
        : "";
    const hasAnyS3Var = ["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY", "S3_SECRET_KEY"].some(
      (s3Key) => typeof config[s3Key] === "string" && (config[s3Key] as string).trim().length > 0,
    );
    const storageDriver = rawDriver.length > 0 ? rawDriver : hasAnyS3Var ? "s3" : "disabled";

    if (storageDriver !== "s3" && storageDriver !== "disabled") {
      throw new Error(`STORAGE_DRIVER must be 's3' or 'disabled' in ${nodeEnv}.`);
    }
    if (storageDriver === "s3") {
      for (const s3Key of ["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY", "S3_SECRET_KEY"]) {
        const value = config[s3Key];
        if (typeof value !== "string" || value.trim().length === 0) {
          throw new Error(`Missing required S3 environment variable: ${s3Key}`);
        }
      }
    }
  }

  return config;
}
