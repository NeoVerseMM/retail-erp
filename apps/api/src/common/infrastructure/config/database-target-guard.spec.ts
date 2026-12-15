import { describe, expect, it } from "vitest";
import { resolveBenchmarkDatabaseEnv } from "../../../../scripts/benchmark-pos-checkout.js";
import { buildValidatedIntegrationTestEnv } from "../../../../scripts/run-integration-tests.js";
import {
  assertSafeMigrationTargetEnvironment,
  assertSafePrismaCliTarget,
  assertSafeRuntimeDatabaseEnvironment,
  assertSafeTestDatabaseEnvironment,
  assertSafeTestDatabaseTarget,
  DatabaseTargetGuardError,
  extractPrismaCommandTokens,
  isProductionLikeDatabaseName,
  parseDatabaseTargetUrl,
  resolveRuntimeDatabaseEnvironment,
} from "./database-target-guard.js";

const VALID_LOCAL_TEST_ENV = {
  NODE_ENV: "test",
  DEFAULT_BUSINESS_DB_KEY: "duwunstar",
  PLATFORM_DATABASE_URL:
    "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_test",
  BUSINESS_DB_URL_DUWUNSTAR:
    "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_test",
} as const;

const VALID_LOOPBACK_TEST_ENV = {
  NODE_ENV: "test",
  DEFAULT_BUSINESS_DB_KEY: "duwunstar",
  PLATFORM_DATABASE_URL:
    "postgresql://retail_erp_app:app_dev_only@127.0.0.1:5432/duwunstar_platform_test",
  BUSINESS_DB_URL_DUWUNSTAR:
    "postgresql://retail_erp_app:app_dev_only@127.0.0.1:5432/duwunstar_test",
} as const;

const DUMMY_NEON_PROD_PLATFORM =
  "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-prod-pooler.ap-southeast-1.aws.neon.tech/duwunstar_platform?sslmode=require";
const DUMMY_NEON_PROD_BUSINESS =
  "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-prod-pooler.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require";
const DUMMY_NEON_DIRECT_PLATFORM =
  "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-prod.ap-southeast-1.aws.neon.tech/duwunstar_platform?sslmode=require";
const DUMMY_NEON_DIRECT_BUSINESS =
  "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-prod.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require";
const DUMMY_NEON_TEST_NAMED =
  "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-branch-pooler.ap-southeast-1.aws.neon.tech/duwunstar_test?sslmode=require";

function expectGuardError(fn: () => unknown, expectedCode: string): DatabaseTargetGuardError {
  try {
    fn();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(DatabaseTargetGuardError);
    const guardErr = error as DatabaseTargetGuardError;
    expect(guardErr.code).toBe(expectedCode);
    // Guard errors must never leak raw credentials.
    expect(guardErr.message).not.toContain("DummySecretPw123");
    expect(guardErr.message).not.toContain("DummyMigratorPw123");
    return guardErr;
  }
  throw new Error(`Expected DatabaseTargetGuardError(${expectedCode}) but function succeeded.`);
}

describe("database-target-guard (Phase 1 Production Safety Guardrails)", () => {
  describe("parseDatabaseTargetUrl & classification", () => {
    it("parses local and Neon URLs cleanly and detects production-like DB names", () => {
      const local = parseDatabaseTargetUrl(
        VALID_LOCAL_TEST_ENV.PLATFORM_DATABASE_URL,
        "PLATFORM_DATABASE_URL",
      );
      expect(local.host).toBe("localhost");
      expect(local.databaseName).toBe("duwunstar_platform_test");
      expect(local.isLocalHost).toBe(true);
      expect(local.isNeonHost).toBe(false);
      expect(local.isPoolerHost).toBe(false);
      expect(local.safeTargetLabel).toBe("localhost/duwunstar_platform_test");

      const neonPooler = parseDatabaseTargetUrl(
        DUMMY_NEON_PROD_BUSINESS,
        "BUSINESS_DB_URL_DUWUNSTAR",
      );
      expect(neonPooler.isLocalHost).toBe(false);
      expect(neonPooler.isNeonHost).toBe(true);
      expect(neonPooler.isPoolerHost).toBe(true);

      expect(isProductionLikeDatabaseName("duwunstar")).toBe(true);
      expect(isProductionLikeDatabaseName("duwunstar_platform")).toBe(true);
      expect(isProductionLikeDatabaseName("duwunstar_pool_01")).toBe(true);
      expect(isProductionLikeDatabaseName("duwunstardev")).toBe(false);
      expect(isProductionLikeDatabaseName("duwunstar_platform_dev")).toBe(false);
      expect(isProductionLikeDatabaseName("duwunstar_platform_uat")).toBe(false);
      expect(isProductionLikeDatabaseName("duwunstar_test")).toBe(false);
    });

    it("fails safely when URL is missing, invalid, non-postgres, or missing database path without leaking secrets", () => {
      expectGuardError(
        () => parseDatabaseTargetUrl(undefined, "PLATFORM_DATABASE_URL"),
        "MISSING_DATABASE_URL",
      );
      expectGuardError(
        () => parseDatabaseTargetUrl("   ", "PLATFORM_DATABASE_URL"),
        "MISSING_DATABASE_URL",
      );
      expectGuardError(
        () => parseDatabaseTargetUrl("not-a-url-DummySecretPw123", "PLATFORM_DATABASE_URL"),
        "INVALID_DATABASE_URL",
      );
      expectGuardError(
        () =>
          parseDatabaseTargetUrl(
            "http://retail_erp_app:DummySecretPw123@localhost:5432/duwunstar_test",
            "PLATFORM_DATABASE_URL",
          ),
        "INVALID_DATABASE_URL",
      );
      expectGuardError(
        () =>
          parseDatabaseTargetUrl(
            "postgresql://retail_erp_app:DummySecretPw123@localhost:5432/",
            "PLATFORM_DATABASE_URL",
          ),
        "MISSING_DATABASE_NAME",
      );
    });
  });

  describe("integration test target validation (positive & negative)", () => {
    it("allows valid localhost and 127.0.0.1 *_test databases with retail_erp_app", () => {
      const localValidated = assertSafeTestDatabaseEnvironment(VALID_LOCAL_TEST_ENV, {
        context: "unit-check",
        expectedPlatformDbName: "duwunstar_platform_test",
        expectedBusinessDbName: "duwunstar_test",
      });
      expect(localValidated.platformTarget.databaseName).toBe("duwunstar_platform_test");
      expect(localValidated.businessTarget.databaseName).toBe("duwunstar_test");

      const loopbackValidated = assertSafeTestDatabaseEnvironment(VALID_LOOPBACK_TEST_ENV, {
        context: "unit-check",
        expectedPlatformDbName: "duwunstar_platform_test",
        expectedBusinessDbName: "duwunstar_test",
      });
      expect(loopbackValidated.platformTarget.host).toBe("127.0.0.1");
      expect(loopbackValidated.businessTarget.host).toBe("127.0.0.1");
    });

    it("rejects Production Neon endpoints (even if database name ends in _test)", () => {
      expectGuardError(
        () =>
          assertSafeTestDatabaseEnvironment(
            {
              NODE_ENV: "test",
              PLATFORM_DATABASE_URL: DUMMY_NEON_PROD_PLATFORM,
              BUSINESS_DB_URL_DUWUNSTAR: DUMMY_NEON_PROD_BUSINESS,
            },
            { context: "integration tests" },
          ),
        "NEON_ENDPOINT_FORBIDDEN",
      );

      expectGuardError(
        () =>
          assertSafeTestDatabaseTarget(DUMMY_NEON_TEST_NAMED, "BUSINESS_DB_URL_DUWUNSTAR", {
            context: "integration tests",
          }),
        "NEON_ENDPOINT_FORBIDDEN",
      );
    });

    it("rejects non-local remote hosts", () => {
      expectGuardError(
        () =>
          assertSafeTestDatabaseTarget(
            "postgresql://retail_erp_app:DummySecretPw123@10.0.1.25:5432/duwunstar_test",
            "BUSINESS_DB_URL_DUWUNSTAR",
            { context: "integration tests" },
          ),
        "NON_LOCAL_HOST_FORBIDDEN",
      );
      expectGuardError(
        () =>
          assertSafeTestDatabaseTarget(
            "postgresql://retail_erp_app:DummySecretPw123@prod-db.internal:5432/duwunstar_test",
            "BUSINESS_DB_URL_DUWUNSTAR",
            { context: "integration tests" },
          ),
        "NON_LOCAL_HOST_FORBIDDEN",
      );
    });

    it("rejects DEV databases (duwunstar_platform_dev and duwunstardev)", () => {
      expectGuardError(
        () =>
          assertSafeTestDatabaseEnvironment(
            {
              NODE_ENV: "test",
              PLATFORM_DATABASE_URL:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_dev",
              BUSINESS_DB_URL_DUWUNSTAR:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
            },
            { context: "integration tests" },
          ),
        "NON_TEST_DATABASE_FORBIDDEN",
      );
    });

    it("rejects UAT databases (duwunstar_platform_uat and duwunstaruat)", () => {
      expectGuardError(
        () =>
          assertSafeTestDatabaseEnvironment(
            {
              NODE_ENV: "test",
              PLATFORM_DATABASE_URL:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_uat",
              BUSINESS_DB_URL_DUWUNSTAR:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstaruat",
            },
            { context: "integration tests" },
          ),
        "NON_TEST_DATABASE_FORBIDDEN",
      );
    });

    it("rejects local production-named and other non-_test databases", () => {
      for (const nonTestDb of [
        "duwunstar",
        "duwunstar_platform",
        "duwunstar_pool_01",
        "duwunstar_staging",
        "duwunstar_demo",
        "duwunstar_test_backup",
        "duwunstar_dev_test",
        "duwunstar_uat_test",
        "duwunstar_prod_test",
      ]) {
        expectGuardError(
          () =>
            assertSafeTestDatabaseTarget(
              `postgresql://retail_erp_app:app_dev_only@localhost:5432/${nonTestDb}`,
              "BUSINESS_DB_URL_DUWUNSTAR",
              { context: "integration tests" },
            ),
          "NON_TEST_DATABASE_FORBIDDEN",
        );
      }
    });

    it("fails safely when DB configuration is missing or incomplete", () => {
      expectGuardError(
        () =>
          assertSafeTestDatabaseEnvironment({ NODE_ENV: "test" }, { context: "integration tests" }),
        "MISSING_DATABASE_URL",
      );
      expectGuardError(
        () =>
          assertSafeTestDatabaseEnvironment(
            {
              NODE_ENV: "test",
              PLATFORM_DATABASE_URL: VALID_LOCAL_TEST_ENV.PLATFORM_DATABASE_URL,
            },
            { context: "integration tests" },
          ),
        "MISSING_DATABASE_URL",
      );
    });

    it("rejects strict NODE_ENV, Neon admin URLs, privileged roles, and unsafe extra BUSINESS_DB_URL_*", () => {
      expectGuardError(
        () =>
          assertSafeTestDatabaseEnvironment(
            { ...VALID_LOCAL_TEST_ENV, NODE_ENV: "production" },
            { context: "integration tests" },
          ),
        "STRICT_NODE_ENV_FORBIDDEN",
      );
      expectGuardError(
        () =>
          assertSafeTestDatabaseEnvironment(
            {
              ...VALID_LOCAL_TEST_ENV,
              NEON_PLATFORM_ADMIN_URL: DUMMY_NEON_DIRECT_PLATFORM,
            },
            { context: "integration tests" },
          ),
        "NEON_ADMIN_ENV_FORBIDDEN",
      );
      expectGuardError(
        () =>
          assertSafeTestDatabaseTarget(
            "postgresql://retail_erp_migrator:DummyMigratorPw123@localhost:5432/duwunstar_test",
            "BUSINESS_DB_URL_DUWUNSTAR",
            { context: "integration tests" },
          ),
        "PRIVILEGED_ROLE_FORBIDDEN",
      );
      expectGuardError(
        () =>
          assertSafeTestDatabaseEnvironment(
            {
              ...VALID_LOCAL_TEST_ENV,
              BUSINESS_DB_URL_POOL_01: DUMMY_NEON_PROD_BUSINESS,
            },
            { context: "integration tests" },
          ),
        "NEON_ENDPOINT_FORBIDDEN",
      );
    });
  });

  describe("run-integration-tests shell anti-redirection & local *_test wiring", () => {
    const sampleDevDotEnv = {
      POSTGRES_HOST: "localhost",
      POSTGRES_PORT: "5432",
      RETAIL_ERP_APP_PASSWORD: "app_dev_only",
      PLATFORM_DATABASE_URL:
        "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_dev",
      BUSINESS_DB_URL_DUWUNSTAR:
        "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
      JWT_ACCESS_SECRET: "dev-jwt-secret-min-32-characters-long!!",
    } as const;

    it("wires clean local developer shell directly to duwunstar_platform_test and duwunstar_test (ignoring .env DEV URLs)", () => {
      const resolved = buildValidatedIntegrationTestEnv({}, sampleDevDotEnv);
      expect(resolved.env["NODE_ENV"]).toBe("test");
      expect(resolved.validated.platformTarget.safeTargetLabel).toBe(
        "localhost/duwunstar_platform_test",
      );
      expect(resolved.validated.businessTarget.safeTargetLabel).toBe("localhost/duwunstar_test");
      expect(resolved.env["PLATFORM_DIRECT_DATABASE_URL"]).toBeUndefined();
      expect(resolved.env["BUSINESS_DIRECT_DATABASE_URL"]).toBeUndefined();
    });

    it("passes through valid CI *_test shell configuration", () => {
      const resolved = buildValidatedIntegrationTestEnv(VALID_LOCAL_TEST_ENV, {});
      expect(resolved.validated.platformTarget.databaseName).toBe("duwunstar_platform_test");
      expect(resolved.validated.businessTarget.databaseName).toBe("duwunstar_test");
    });

    it("prevents shell env vars from silently redirecting tests to DEV, UAT, Neon Production, or another DB", () => {
      expectGuardError(
        () =>
          buildValidatedIntegrationTestEnv(
            {
              PLATFORM_DATABASE_URL: DUMMY_NEON_PROD_PLATFORM,
              BUSINESS_DB_URL_DUWUNSTAR: DUMMY_NEON_PROD_BUSINESS,
            },
            sampleDevDotEnv,
          ),
        "NEON_ENDPOINT_FORBIDDEN",
      );

      expectGuardError(
        () =>
          buildValidatedIntegrationTestEnv(
            {
              PLATFORM_DATABASE_URL:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_dev",
              BUSINESS_DB_URL_DUWUNSTAR:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
            },
            sampleDevDotEnv,
          ),
        "NON_TEST_DATABASE_FORBIDDEN",
      );

      expectGuardError(
        () =>
          buildValidatedIntegrationTestEnv(
            {
              PLATFORM_DATABASE_URL:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/other_platform_test",
              BUSINESS_DB_URL_DUWUNSTAR: VALID_LOCAL_TEST_ENV.BUSINESS_DB_URL_DUWUNSTAR,
            },
            sampleDevDotEnv,
          ),
        "UNEXPECTED_TEST_DATABASE_NAME",
      );

      // Partial shell override fails closed instead of mixing shell + .env
      expectGuardError(
        () =>
          buildValidatedIntegrationTestEnv(
            { PLATFORM_DATABASE_URL: VALID_LOCAL_TEST_ENV.PLATFORM_DATABASE_URL },
            sampleDevDotEnv,
          ),
        "MISSING_DATABASE_URL",
      );

      // Sourced Neon direct migrator URL in shell fails loudly
      expectGuardError(
        () =>
          buildValidatedIntegrationTestEnv(
            { PLATFORM_DIRECT_DATABASE_URL: DUMMY_NEON_DIRECT_PLATFORM },
            sampleDevDotEnv,
          ),
        "NEON_ENDPOINT_FORBIDDEN",
      );
    });
  });

  describe("POS benchmark safety (benchmark-pos-checkout.ts)", () => {
    it("allows explicit local *_test targets and refuses missing, DEV, UAT, and Neon Production targets", () => {
      const ok = resolveBenchmarkDatabaseEnv(VALID_LOCAL_TEST_ENV, {
        JWT_ACCESS_SECRET: "local-bench-jwt-secret-min-32-chars!!",
      });
      expect(ok.validated.platformTarget.databaseName).toBe("duwunstar_platform_test");
      expect(ok.validated.businessTarget.databaseName).toBe("duwunstar_test");
      expect(ok.env["NODE_ENV"]).toBe("test");

      // Missing DB URLs fail safely even when .env contains DEV DB URLs
      expectGuardError(
        () =>
          resolveBenchmarkDatabaseEnv(
            {},
            {
              PLATFORM_DATABASE_URL:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_dev",
              BUSINESS_DB_URL_DUWUNSTAR:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
            },
          ),
        "MISSING_DATABASE_URL",
      );

      // Rejects DEV
      expectGuardError(
        () =>
          resolveBenchmarkDatabaseEnv(
            {
              PLATFORM_DATABASE_URL:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_dev",
              BUSINESS_DB_URL_DUWUNSTAR:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
            },
            {},
          ),
        "NON_TEST_DATABASE_FORBIDDEN",
      );

      // Rejects UAT
      expectGuardError(
        () =>
          resolveBenchmarkDatabaseEnv(
            {
              PLATFORM_DATABASE_URL:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_uat",
              BUSINESS_DB_URL_DUWUNSTAR:
                "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstaruat",
            },
            {},
          ),
        "NON_TEST_DATABASE_FORBIDDEN",
      );

      // Rejects Neon Production
      expectGuardError(
        () =>
          resolveBenchmarkDatabaseEnv(
            {
              PLATFORM_DATABASE_URL: DUMMY_NEON_PROD_PLATFORM,
              BUSINESS_DB_URL_DUWUNSTAR: DUMMY_NEON_PROD_BUSINESS,
            },
            {},
          ),
        "NEON_ENDPOINT_FORBIDDEN",
      );
    });
  });

  describe("Prisma CLI safety (platform.config.ts & business.config.ts)", () => {
    it("extracts Prisma command tokens regardless of flag placement", () => {
      expect(
        extractPrismaCommandTokens([
          "node",
          "/path/prisma",
          "migrate",
          "reset",
          "--force",
          "--config",
          "prisma/business.config.ts",
        ]),
      ).toEqual(["migrate", "reset"]);
      expect(
        extractPrismaCommandTokens([
          "node",
          "/path/prisma",
          "--config",
          "prisma/platform.config.ts",
          "db",
          "push",
        ]),
      ).toEqual(["db", "push"]);
      expect(
        extractPrismaCommandTokens(["migrate", "deploy", "--config=prisma/platform.config.ts"]),
      ).toEqual(["migrate", "deploy"]);
    });

    it("blocks migrate reset, migrate dev, db push, and db execute against Neon and Production endpoints", () => {
      for (const dangerousArgs of [
        ["node", "prisma", "migrate", "reset", "--force"],
        ["node", "prisma", "migrate", "dev", "--name", "unsafe"],
        ["node", "prisma", "db", "push"],
        ["node", "prisma", "db", "execute"],
      ]) {
        // Against Neon endpoint even with NODE_ENV=development
        expectGuardError(
          () =>
            assertSafePrismaCliTarget({
              schemaKind: "business",
              directDatabaseUrl: DUMMY_NEON_DIRECT_BUSINESS,
              nodeEnv: "development",
              argv: dangerousArgs,
            }),
          "PRISMA_DANGEROUS_COMMAND_ON_NEON",
        );

        // Against Production NODE_ENV even on localhost
        expectGuardError(
          () =>
            assertSafePrismaCliTarget({
              schemaKind: "platform",
              directDatabaseUrl:
                "postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstar_platform",
              nodeEnv: "production",
              argv: dangerousArgs,
            }),
          "PRISMA_DANGEROUS_COMMAND_IN_PRODUCTION",
        );

        // Against local production-named database even with NODE_ENV=development
        expectGuardError(
          () =>
            assertSafePrismaCliTarget({
              schemaKind: "business",
              directDatabaseUrl:
                "postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstar",
              nodeEnv: "development",
              argv: dangerousArgs,
            }),
          "PRISMA_DANGEROUS_COMMAND_ON_PROD_DB",
        );
      }
    });

    it("preserves legitimate controlled production migrate deploy while blocking accidental local prod deploy, pooler URLs, wrong roles, and schema mismatch", () => {
      // Legitimate CI/CD cd-production.yml migrate deploy succeeds
      expect(() =>
        assertSafePrismaCliTarget({
          schemaKind: "platform",
          directDatabaseUrl: DUMMY_NEON_DIRECT_PLATFORM,
          nodeEnv: "production",
          argv: ["node", "prisma", "migrate", "deploy", "--config", "prisma/platform.config.ts"],
        }),
      ).not.toThrow();

      expect(() =>
        assertSafePrismaCliTarget({
          schemaKind: "business",
          directDatabaseUrl: DUMMY_NEON_DIRECT_BUSINESS,
          nodeEnv: "production",
          argv: ["node", "prisma", "migrate", "deploy", "--config", "prisma/business.config.ts"],
        }),
      ).not.toThrow();

      // Local dev migrate dev/reset/deploy against localhost DEV still succeeds
      expect(() =>
        assertSafePrismaCliTarget({
          schemaKind: "business",
          directDatabaseUrl:
            "postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstardev",
          shadowDatabaseUrl:
            "postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstardev_shadow",
          nodeEnv: "development",
          argv: ["node", "prisma", "migrate", "dev", "--config", "prisma/business.config.ts"],
        }),
      ).not.toThrow();

      // Accidental local migrate deploy against Neon Production with NODE_ENV=development is blocked
      expectGuardError(
        () =>
          assertSafePrismaCliTarget({
            schemaKind: "business",
            directDatabaseUrl: DUMMY_NEON_DIRECT_BUSINESS,
            nodeEnv: "development",
            argv: ["node", "prisma", "migrate", "deploy"],
          }),
        "PRISMA_PROD_DEPLOY_REQUIRES_PRODUCTION_NODE_ENV",
      );

      // Pooled PgBouncer URL is rejected for migrate deploy
      expectGuardError(
        () =>
          assertSafePrismaCliTarget({
            schemaKind: "business",
            directDatabaseUrl:
              "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-prod-pooler.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require",
            nodeEnv: "production",
            argv: ["node", "prisma", "migrate", "deploy"],
          }),
        "PRISMA_POOLED_ENDPOINT_FORBIDDEN",
      );

      // neondb_owner role is rejected for production migrate deploy
      expectGuardError(
        () =>
          assertSafePrismaCliTarget({
            schemaKind: "business",
            directDatabaseUrl:
              "postgresql://neondb_owner:DummyMigratorPw123@ep-dummy-prod.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require",
            nodeEnv: "production",
            argv: ["node", "prisma", "migrate", "deploy"],
          }),
        "PRISMA_PROD_DEPLOY_REQUIRES_MIGRATOR_ROLE",
      );

      // Platform schema pointed at Business DB is rejected
      expectGuardError(
        () =>
          assertSafePrismaCliTarget({
            schemaKind: "platform",
            directDatabaseUrl: DUMMY_NEON_DIRECT_BUSINESS,
            nodeEnv: "production",
            argv: ["node", "prisma", "migrate", "deploy"],
          }),
        "PRISMA_SCHEMA_DATABASE_MISMATCH",
      );
    });
  });

  describe("runtime & migration environment-to-target matching (Phase 2)", () => {
    it("resolves DATABASE_ENV / VERCEL_ENV / NODE_ENV and blocks Preview -> Production", () => {
      expect(resolveRuntimeDatabaseEnvironment({ NODE_ENV: "development" })).toBe("dev");
      expect(resolveRuntimeDatabaseEnvironment({ NODE_ENV: "test" })).toBe("test");
      expect(resolveRuntimeDatabaseEnvironment({ NODE_ENV: "uat" })).toBe("uat");
      expect(resolveRuntimeDatabaseEnvironment({ NODE_ENV: "production" })).toBe("production");
      expect(
        resolveRuntimeDatabaseEnvironment({ NODE_ENV: "production", VERCEL_ENV: "preview" }),
      ).toBe("preview");
      expect(
        resolveRuntimeDatabaseEnvironment({
          NODE_ENV: "production",
          VERCEL_ENV: "preview",
          DATABASE_ENV: "uat",
        }),
      ).toBe("uat");

      expectGuardError(
        () =>
          resolveRuntimeDatabaseEnvironment({
            NODE_ENV: "production",
            VERCEL_ENV: "preview",
            DATABASE_ENV: "production",
          }),
        "PREVIEW_PRODUCTION_FORBIDDEN",
      );

      expectGuardError(
        () =>
          resolveRuntimeDatabaseEnvironment({
            NODE_ENV: "development",
            DATABASE_ENV: "production",
          }),
        "DATABASE_ENV_MISMATCH",
      );

      expectGuardError(
        () => resolveRuntimeDatabaseEnvironment({ DATABASE_ENV: "unknown-env" }),
        "INVALID_DATABASE_ENV",
      );
    });

    it("enforces runtime environment-to-database parity and NOBYPASSRLS role separation", () => {
      // Valid Neon DEV runtime (canonical DATABASE_ENV=development)
      const devOk = assertSafeRuntimeDatabaseEnvironment({
        NODE_ENV: "development",
        DATABASE_ENV: "development",
        PLATFORM_DATABASE_URL:
          "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-dev-pooler.ap-southeast-1.aws.neon.tech/duwunstar_platform_dev?sslmode=verify-full",
        BUSINESS_DB_URL_DUWUNSTAR:
          "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-dev-pooler.ap-southeast-1.aws.neon.tech/duwunstardev?sslmode=verify-full",
      });
      expect(devOk.databaseEnv).toBe("dev");
      expect(devOk.platformTarget.databaseName).toBe("duwunstar_platform_dev");

      // Valid Vercel Preview targeting Neon UAT
      const previewOk = assertSafeRuntimeDatabaseEnvironment({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        DATABASE_ENV: "uat",
        PLATFORM_DATABASE_URL:
          "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-uat-pooler.ap-southeast-1.aws.neon.tech/duwunstar_platform_uat?sslmode=verify-full",
        BUSINESS_DB_URL_DUWUNSTAR:
          "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-uat-pooler.ap-southeast-1.aws.neon.tech/duwunstaruat?sslmode=verify-full",
      });
      expect(previewOk.databaseEnv).toBe("uat");

      // Vercel Preview targeting Production DB is blocked
      expectGuardError(
        () =>
          assertSafeRuntimeDatabaseEnvironment({
            NODE_ENV: "production",
            VERCEL_ENV: "preview",
            PLATFORM_DATABASE_URL: DUMMY_NEON_PROD_PLATFORM,
            BUSINESS_DB_URL_DUWUNSTAR: DUMMY_NEON_PROD_BUSINESS,
          }),
        "PREVIEW_PRODUCTION_FORBIDDEN",
      );

      // DEV targeting UAT DB is blocked
      expectGuardError(
        () =>
          assertSafeRuntimeDatabaseEnvironment({
            NODE_ENV: "development",
            DATABASE_ENV: "dev",
            PLATFORM_DATABASE_URL:
              "postgresql://retail_erp_app:app_pw@localhost:5432/duwunstar_platform_uat",
            BUSINESS_DB_URL_DUWUNSTAR:
              "postgresql://retail_erp_app:app_pw@localhost:5432/duwunstaruat",
          }),
        "DATABASE_ENV_TARGET_MISMATCH",
      );

      // Runtime neondb_owner role is rejected
      expectGuardError(
        () =>
          assertSafeRuntimeDatabaseEnvironment({
            NODE_ENV: "development",
            PLATFORM_DATABASE_URL:
              "postgresql://neondb_owner:DummySecretPw123@ep-dummy-dev.ap-southeast-1.aws.neon.tech/duwunstar_platform_dev",
            BUSINESS_DB_URL_DUWUNSTAR:
              "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-dev-pooler.ap-southeast-1.aws.neon.tech/duwunstardev",
          }),
        "PRIVILEGED_ROLE_FORBIDDEN",
      );

      // Platform/Business DB swap is rejected
      expectGuardError(
        () =>
          assertSafeRuntimeDatabaseEnvironment({
            NODE_ENV: "development",
            PLATFORM_DATABASE_URL:
              "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev",
            BUSINESS_DB_URL_DUWUNSTAR:
              "postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_dev",
          }),
        "DATABASE_ROLE_MISMATCH",
      );
    });

    it("enforces fail-closed DEV and UAT migration target validation", () => {
      // Missing target env fails closed
      expectGuardError(
        () =>
          assertSafeMigrationTargetEnvironment(
            {
              PLATFORM_DIRECT_DATABASE_URL:
                "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-dev.ap-southeast-1.aws.neon.tech/duwunstar_platform_dev",
              BUSINESS_DIRECT_DATABASE_URL:
                "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-dev.ap-southeast-1.aws.neon.tech/duwunstardev",
            },
            undefined,
          ),
        "MIGRATION_TARGET_ENV_REQUIRED",
      );

      // Valid Neon DEV migration targets succeed
      const devMig = assertSafeMigrationTargetEnvironment(
        {
          PLATFORM_DIRECT_DATABASE_URL:
            "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-dev.ap-southeast-1.aws.neon.tech/duwunstar_platform_dev?sslmode=verify-full",
          BUSINESS_DIRECT_DATABASE_URL:
            "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-dev.ap-southeast-1.aws.neon.tech/duwunstardev?sslmode=verify-full",
        },
        "dev",
      );
      expect(devMig.targetEnv).toBe("dev");

      // Valid Neon UAT migration targets succeed
      const uatMig = assertSafeMigrationTargetEnvironment(
        {
          PLATFORM_DIRECT_DATABASE_URL:
            "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-uat.ap-southeast-1.aws.neon.tech/duwunstar_platform_uat?sslmode=verify-full",
          BUSINESS_DIRECT_DATABASE_URL:
            "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-uat.ap-southeast-1.aws.neon.tech/duwunstaruat?sslmode=verify-full",
        },
        "uat",
      );
      expect(uatMig.targetEnv).toBe("uat");

      // DEV migration given Neon Production URLs is blocked
      expectGuardError(
        () =>
          assertSafeMigrationTargetEnvironment(
            {
              PLATFORM_DIRECT_DATABASE_URL: DUMMY_NEON_DIRECT_PLATFORM,
              BUSINESS_DIRECT_DATABASE_URL: DUMMY_NEON_DIRECT_BUSINESS,
            },
            "dev",
          ),
        "DATABASE_ENV_TARGET_MISMATCH",
      );

      // UAT migration given Neon Production URLs is blocked
      expectGuardError(
        () =>
          assertSafeMigrationTargetEnvironment(
            {
              PLATFORM_DIRECT_DATABASE_URL: DUMMY_NEON_DIRECT_PLATFORM,
              BUSINESS_DIRECT_DATABASE_URL: DUMMY_NEON_DIRECT_BUSINESS,
            },
            "uat",
          ),
        "DATABASE_ENV_TARGET_MISMATCH",
      );

      // UAT migration given -pooler endpoint is blocked
      expectGuardError(
        () =>
          assertSafeMigrationTargetEnvironment(
            {
              PLATFORM_DIRECT_DATABASE_URL:
                "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-uat-pooler.ap-southeast-1.aws.neon.tech/duwunstar_platform_uat",
              BUSINESS_DIRECT_DATABASE_URL:
                "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-uat.ap-southeast-1.aws.neon.tech/duwunstaruat",
            },
            "uat",
          ),
        "PRISMA_POOLED_ENDPOINT_FORBIDDEN",
      );

      // Migration using retail_erp_app or neondb_owner instead of retail_erp_migrator is blocked
      expectGuardError(
        () =>
          assertSafeMigrationTargetEnvironment(
            {
              PLATFORM_DIRECT_DATABASE_URL:
                "postgresql://retail_erp_app:DummySecretPw123@ep-dummy-uat.ap-southeast-1.aws.neon.tech/duwunstar_platform_uat",
              BUSINESS_DIRECT_DATABASE_URL:
                "postgresql://retail_erp_migrator:DummyMigratorPw123@ep-dummy-uat.ap-southeast-1.aws.neon.tech/duwunstaruat",
            },
            "uat",
          ),
        "MIGRATION_ROLE_REQUIRED",
      );
    });
  });
});
