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
        ...baseStrictConfig,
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
    for (const env of ["production", "staging", "uat"]) {
      expect(() =>
        validateEnv({
          NODE_ENV: env,
          ...baseStrictConfig,
          COOKIE_SECURE: "false",
        }),
      ).toThrow(/COOKIE_SECURE/);
    }
  });
});
