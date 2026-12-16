import { describe, expect, it } from "vitest";
import { isStrictEnv, validateEnv } from "./env.validation.js";

describe("isStrictEnv", () => {
  it("treats production, staging, and uat as strict environments", () => {
    expect(isStrictEnv("production")).toBe(true);
    expect(isStrictEnv("staging")).toBe(true);
    expect(isStrictEnv("uat")).toBe(true);
    expect(isStrictEnv(" uat ")).toBe(true);
  });

  it("treats development, test, and undefined as non-strict environments", () => {
    expect(isStrictEnv("development")).toBe(false);
    expect(isStrictEnv("test")).toBe(false);
    expect(isStrictEnv("")).toBe(false);
    expect(isStrictEnv(undefined)).toBe(false);
  });
});

describe("validateEnv strict secret hardening", () => {
  const baseStrictConfig = {
    PLATFORM_DATABASE_URL:
      "postgresql://retail_erp_app:app_pw@prod-db.internal:5432/duwunstar_platform",
    DEFAULT_BUSINESS_DB_KEY: "duwunstar",
    BUSINESS_DB_URL_DUWUNSTAR: "postgresql://retail_erp_app:app_pw@prod-db.internal:5432/duwunstar",
    CORS_ORIGIN: "https://erp.example.com",
    STORAGE_DRIVER: "s3",
    S3_BUCKET: "duwunstar-erp-prod",
    S3_REGION: "ap-southeast-1",
    S3_ACCESS_KEY: "AKIA_PROD_EXAMPLE",
    S3_SECRET_KEY: "s3-secret-prod-example",
    JWT_ACCESS_SECRET: "8c2f4a6b9d1e3f5a7c0b2d4e6f8a1c3e",
    MFA_ENCRYPTION_KEY: "3e1c9a7f5d3b1a8e6c4b2d0f9e7a5c3b",
  };

  const baseUatConfig = {
    ...baseStrictConfig,
    PLATFORM_DATABASE_URL:
      "postgresql://retail_erp_app:app_pw@uat-db.internal:5432/duwunstar_platform_uat",
    BUSINESS_DB_URL_DUWUNSTAR:
      "postgresql://retail_erp_app:app_pw@uat-db.internal:5432/duwunstaruat",
  };

  it("accepts non-placeholder strong secrets in production", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...baseStrictConfig,
      }),
    ).not.toThrow();
  });

  it("rejects known dev-only and ci-test secret tokens in production and uat", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...baseStrictConfig,
        MFA_ENCRYPTION_KEY: "dev-only-mfa-fallback-key-32-chars!!",
      }),
    ).toThrow(/MFA_ENCRYPTION_KEY/);

    expect(() =>
      validateEnv({
        NODE_ENV: "uat",
        ...baseUatConfig,
        JWT_ACCESS_SECRET: "ci-test-jwt-access-secret-min-32-chars!!",
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it("allows omitting S3 storage configuration in production (defaults to disabled)", () => {
    const {
      STORAGE_DRIVER: _driver,
      S3_BUCKET: _bucket,
      S3_REGION: _region,
      S3_ACCESS_KEY: _access,
      S3_SECRET_KEY: _secret,
      ...withoutStorage
    } = baseStrictConfig;

    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...withoutStorage,
      }),
    ).not.toThrow();

    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...withoutStorage,
        STORAGE_DRIVER: "local",
      }),
    ).toThrow(/STORAGE_DRIVER/);
  });

  it("rejects COOKIE_SECURE=false across production, staging, and uat", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...baseStrictConfig,
        COOKIE_SECURE: "false",
      }),
    ).toThrow(/COOKIE_SECURE/);

    for (const env of ["staging", "uat"]) {
      expect(() =>
        validateEnv({
          NODE_ENV: env,
          ...baseUatConfig,
          COOKIE_SECURE: "false",
        }),
      ).toThrow(/COOKIE_SECURE/);
    }
  });

  it("fails fast on environment-to-database mismatches, Vercel Preview -> Production, and privileged runtime roles", () => {
    // Vercel Preview (NODE_ENV=production + VERCEL_ENV=preview) MUST reject Production DBs
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        ...baseStrictConfig,
      }),
    ).toThrow(/Preview|Production/);

    // Vercel Preview pointed at isolated UAT DBs succeeds cleanly
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        DATABASE_ENV: "uat",
        ...baseUatConfig,
      }),
    ).not.toThrow();

    // UAT pointing to Production DBs fails fast
    expect(() =>
      validateEnv({
        NODE_ENV: "uat",
        ...baseStrictConfig,
      }),
    ).toThrow(/non-UAT/);

    // Production pointing to UAT DBs fails fast
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...baseUatConfig,
      }),
    ).toThrow(/non-production/);

    // Development pointing to Production DBs fails fast
    expect(() =>
      validateEnv({
        NODE_ENV: "development",
        PLATFORM_DATABASE_URL: baseStrictConfig.PLATFORM_DATABASE_URL,
        BUSINESS_DB_URL_DUWUNSTAR: baseStrictConfig.BUSINESS_DB_URL_DUWUNSTAR,
      }),
    ).toThrow(/non-DEV/);

    // Runtime migrator/admin role is rejected at startup
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...baseStrictConfig,
        PLATFORM_DATABASE_URL:
          "postgresql://retail_erp_migrator:pw@prod-db.internal:5432/duwunstar_platform",
      }),
    ).toThrow(/NOBYPASSRLS|privileged/);
  });

  it("validates optional ALERT_WEBHOOK_URL and DB_SLOW_QUERY_THRESHOLD_MS", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...baseStrictConfig,
        ALERT_WEBHOOK_URL: "http://insecure.example.com/hook",
      }),
    ).toThrow(/ALERT_WEBHOOK_URL/);

    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...baseStrictConfig,
        ALERT_WEBHOOK_URL: "https://alerts.example.com/hook",
        DB_SLOW_QUERY_THRESHOLD_MS: "150",
      }),
    ).not.toThrow();

    expect(() =>
      validateEnv({
        NODE_ENV: "production",
        ...baseStrictConfig,
        DB_SLOW_QUERY_THRESHOLD_MS: "0",
      }),
    ).toThrow(/DB_SLOW_QUERY_THRESHOLD_MS/);
  });
});
