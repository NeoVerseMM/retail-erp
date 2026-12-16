import { describe, expect, it } from "vitest";
import { parseMultiDbMigrationCliArgs } from "../../../../scripts/db-migrate-multi.js";
import {
  computeMigrationAdvisoryLockKey,
  MIGRATION_ADVISORY_LOCK_CLASS_ID,
} from "./advisory-lock.key.js";
import { evaluateRegistryBusinessDatabases } from "./migration-registry.validator.js";
import {
  assertMigrationEnvironmentAllowed,
  assertSafeMigrationConnectionUrl,
  resolveBusinessMigrationConnection,
  resolvePlatformMigrationConnection,
  validateMigrationDbKey,
} from "./migration-target-guard.js";
import { MigrationOrchestrationError } from "./migration.types.js";

describe("Phase 3.3 — Multi-Database Migration Domain & Safety Guards", () => {
  describe("Advisory lock key derivation", () => {
    it("produces deterministic int32 lock keys that never collide with Prisma's internal lock (72707369)", () => {
      const keyA1 = computeMigrationAdvisoryLockKey("business", "shard_a", "duwunstar_sharda_test");
      const keyA2 = computeMigrationAdvisoryLockKey("business", "SHARD_A", "DUWUNSTAR_SHARDA_TEST");
      const keyB = computeMigrationAdvisoryLockKey("business", "shard_b", "duwunstar_shardb_test");
      const keyPlatform = computeMigrationAdvisoryLockKey(
        "platform",
        "platform",
        "duwunstar_platform_test",
      );

      expect(keyA1.classId).toBe(MIGRATION_ADVISORY_LOCK_CLASS_ID);
      expect(keyA1.classId).not.toBe(72707369);
      expect(keyA1.objectId).toBe(keyA2.objectId);
      expect(keyA1.objectId).not.toBe(keyB.objectId);
      expect(keyA1.objectId).not.toBe(keyPlatform.objectId);
      expect(Number.isInteger(keyA1.objectId)).toBe(true);
      expect(keyA1.objectId).toBeGreaterThanOrEqual(-2147483648);
      expect(keyA1.objectId).toBeLessThanOrEqual(2147483647);
    });
  });

  describe("Registry discovery & validation", () => {
    it("discovers active business databases in deterministic sorted order and excludes READ_ONLY/disabled/archived registrations", () => {
      const result = evaluateRegistryBusinessDatabases([
        {
          dbKey: "shard_b",
          databaseName: "duwunstar_shardb_test",
          dbStatus: "ACTIVE",
          tenantStatus: "PAST_DUE",
          isArchivedWorkspace: false,
          tenantCount: 1,
        },
        {
          dbKey: "shard_readonly",
          databaseName: "duwunstar_ro_test",
          dbStatus: "READ_ONLY",
          tenantStatus: "ACTIVE",
          isArchivedWorkspace: false,
          tenantCount: 1,
        },
        {
          dbKey: "duwunstar",
          databaseName: "duwunstar_test",
          dbStatus: "ACTIVE",
          tenantStatus: "ACTIVE",
          isArchivedWorkspace: false,
          tenantCount: 3,
        },
        {
          dbKey: "duwunstar",
          databaseName: "duwunstar_test",
          dbStatus: "ACTIVE",
          tenantStatus: "TRIAL",
          isArchivedWorkspace: false,
          tenantCount: 2,
        },
        {
          dbKey: "shard_suspended",
          databaseName: "duwunstar_suspended_test",
          dbStatus: "SUSPENDED",
          tenantStatus: "ACTIVE",
          isArchivedWorkspace: false,
          tenantCount: 1,
        },
        {
          dbKey: "shard_provisioning",
          databaseName: "duwunstar_prov_test",
          dbStatus: "PROVISIONING",
          tenantStatus: "ACTIVE",
          isArchivedWorkspace: false,
          tenantCount: 1,
        },
        {
          dbKey: "shard_archived",
          databaseName: "duwunstar_archived_test",
          dbStatus: "ACTIVE",
          tenantStatus: "ACTIVE",
          isArchivedWorkspace: true,
          tenantCount: 1,
        },
        {
          dbKey: "shard_tenant_suspended",
          databaseName: "duwunstar_tsusp_test",
          dbStatus: "ACTIVE",
          tenantStatus: "SUSPENDED",
          isArchivedWorkspace: false,
          tenantCount: 1,
        },
      ]);

      expect(result.totalDistinctDbKeys).toBe(7);
      expect(result.eligibleTargets).toEqual([
        {
          dbKey: "duwunstar",
          databaseName: "duwunstar_test",
          activeTenantCount: 5,
          statuses: ["ACTIVE"],
        },
        {
          dbKey: "shard_b",
          databaseName: "duwunstar_shardb_test",
          activeTenantCount: 1,
          statuses: ["ACTIVE"],
        },
      ]);
      expect(result.excludedRegistrations).toHaveLength(5);
      expect(result.excludedRegistrations.map((e) => e.dbKey)).toEqual([
        "shard_archived",
        "shard_provisioning",
        "shard_readonly",
        "shard_suspended",
        "shard_tenant_suspended",
      ]);
      expect(
        result.excludedRegistrations.find((e) => e.dbKey === "shard_readonly")?.reason,
      ).toContain("db_status=READ_ONLY");
    });

    it("rejects conflicting mappings where one db_key maps to multiple physical database names", () => {
      expect(() =>
        evaluateRegistryBusinessDatabases([
          {
            dbKey: "duwunstar",
            databaseName: "duwunstar_a_test",
            dbStatus: "ACTIVE",
            tenantStatus: "ACTIVE",
            isArchivedWorkspace: false,
            tenantCount: 1,
          },
          {
            dbKey: "duwunstar",
            databaseName: "duwunstar_b_test",
            dbStatus: "ACTIVE",
            tenantStatus: "ACTIVE",
            isArchivedWorkspace: false,
            tenantCount: 1,
          },
        ]),
      ).toThrowError(MigrationOrchestrationError);

      try {
        evaluateRegistryBusinessDatabases([
          {
            dbKey: "duwunstar",
            databaseName: "duwunstar_a_test",
            dbStatus: "ACTIVE",
            tenantStatus: "ACTIVE",
            isArchivedWorkspace: false,
            tenantCount: 1,
          },
          {
            dbKey: "duwunstar",
            databaseName: "duwunstar_b_test",
            dbStatus: "ACTIVE",
            tenantStatus: "ACTIVE",
            isArchivedWorkspace: false,
            tenantCount: 1,
          },
        ]);
      } catch (err) {
        expect((err as MigrationOrchestrationError).code).toBe("MIGRATION_REGISTRY_CONFLICT");
      }
    });

    it("rejects duplicate physical database registrations claimed by two distinct db_keys", () => {
      try {
        evaluateRegistryBusinessDatabases([
          {
            dbKey: "shard_a",
            databaseName: "duwunstar_shared_test",
            dbStatus: "ACTIVE",
            tenantStatus: "ACTIVE",
            isArchivedWorkspace: false,
            tenantCount: 1,
          },
          {
            dbKey: "shard_b",
            databaseName: "duwunstar_shared_test",
            dbStatus: "ACTIVE",
            tenantStatus: "ACTIVE",
            isArchivedWorkspace: false,
            tenantCount: 1,
          },
        ]);
        expect.unreachable("Should have rejected duplicate physical database registration");
      } catch (err) {
        expect(err).toBeInstanceOf(MigrationOrchestrationError);
        expect((err as MigrationOrchestrationError).code).toBe("MIGRATION_REGISTRY_CONFLICT");
      }
    });

    it("rejects invalid db_key and unsafe database_name characters", () => {
      expect(() => validateMigrationDbKey("BAD-KEY;DROP")).toThrowError(
        MigrationOrchestrationError,
      );
      expect(() =>
        evaluateRegistryBusinessDatabases([
          {
            dbKey: "valid_key",
            databaseName: "db; DROP TABLE tenants",
            dbStatus: "ACTIVE",
            tenantStatus: "ACTIVE",
            isArchivedWorkspace: false,
            tenantCount: 1,
          },
        ]),
      ).toThrowError(MigrationOrchestrationError);
    });
  });

  describe("Environment, role, pooled endpoint, and Production safety guards", () => {
    it("rejects Production environment unless BOTH allowProductionMigration=true AND NODE_ENV=production", () => {
      expect(() =>
        assertMigrationEnvironmentAllowed({
          rawEnvironment: "production",
          nodeEnv: "production",
          allowProductionMigration: false,
        }),
      ).toThrowError(/allowProductionMigration=true/);

      expect(() =>
        assertMigrationEnvironmentAllowed({
          rawEnvironment: "production",
          nodeEnv: "development",
          allowProductionMigration: true,
        }),
      ).toThrowError(/NODE_ENV="production"/);

      expect(
        assertMigrationEnvironmentAllowed({
          rawEnvironment: "production",
          nodeEnv: "production",
          allowProductionMigration: true,
        }),
      ).toBe("production");
    });

    it("rejects Production-named databases when running in dev, uat, or test", () => {
      const prodUrl =
        "postgresql://retail_erp_migrator:secret_pw_123@ep-demo.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require";

      for (const env of ["dev", "uat", "test"] as const) {
        try {
          assertSafeMigrationConnectionUrl(prodUrl, {
            environment: env,
            domain: "business",
            envVarName: "BUSINESS_DIRECT_DATABASE_URL",
          });
          expect.unreachable(`Expected Production DB to be blocked in ${env}`);
        } catch (err) {
          expect(err).toBeInstanceOf(MigrationOrchestrationError);
          expect((err as MigrationOrchestrationError).code).toBe("MIGRATION_PRODUCTION_FORBIDDEN");
          expect((err as Error).message).not.toContain("secret_pw_123");
        }
      }
    });

    it("rejects pooled PgBouncer / Neon -pooler endpoints", () => {
      const pooledUrl =
        "postgresql://retail_erp_migrator:secret_pw_123@ep-demo-pooler.ap-southeast-1.aws.neon.tech/duwunstardev?sslmode=require";

      try {
        assertSafeMigrationConnectionUrl(pooledUrl, {
          environment: "dev",
          domain: "business",
          envVarName: "BUSINESS_DIRECT_DATABASE_URL",
        });
        expect.unreachable("Should reject -pooler endpoint");
      } catch (err) {
        expect((err as MigrationOrchestrationError).code).toBe(
          "MIGRATION_POOLED_ENDPOINT_FORBIDDEN",
        );
        expect((err as Error).message).not.toContain("secret_pw_123");
      }
    });

    it("rejects runtime role (retail_erp_app) and admin/superuser roles (neondb_owner, postgres)", () => {
      for (const role of ["retail_erp_app", "neondb_owner", "postgres"]) {
        const url = `postgresql://${role}:super_secret_pw@127.0.0.1:5432/duwunstar_test`;
        try {
          assertSafeMigrationConnectionUrl(url, {
            environment: "test",
            domain: "business",
            envVarName: "BUSINESS_DIRECT_DATABASE_URL",
          });
          expect.unreachable(`Should reject role ${role}`);
        } catch (err) {
          expect((err as MigrationOrchestrationError).code).toBe("MIGRATION_FORBIDDEN_ROLE");
          expect((err as Error).message).not.toContain("super_secret_pw");
        }
      }
    });

    it("rejects cross-environment mismatches (dev↔uat↔test and Neon in test)", () => {
      expect(() =>
        assertSafeMigrationConnectionUrl(
          "postgresql://retail_erp_migrator:pw@ep-demo.ap-southeast-1.aws.neon.tech/duwunstaruat",
          {
            environment: "dev",
            domain: "business",
            envVarName: "BUSINESS_DIRECT_DATABASE_URL",
          },
        ),
      ).toThrowError(/non-DEV database/);

      expect(() =>
        assertSafeMigrationConnectionUrl(
          "postgresql://retail_erp_migrator:pw@ep-demo.ap-southeast-1.aws.neon.tech/duwunstardev",
          {
            environment: "uat",
            domain: "business",
            envVarName: "BUSINESS_DIRECT_DATABASE_URL",
          },
        ),
      ).toThrowError(/non-UAT database/);

      expect(() =>
        assertSafeMigrationConnectionUrl(
          "postgresql://retail_erp_migrator:pw@ep-demo.ap-southeast-1.aws.neon.tech/duwunstar_test",
          {
            environment: "test",
            domain: "business",
            envVarName: "BUSINESS_DIRECT_DATABASE_URL",
          },
        ),
      ).toThrowError(/remote\/Neon host/);
    });

    it("rejects Platform <-> Business schema parity mismatches", () => {
      expect(() =>
        assertSafeMigrationConnectionUrl(
          "postgresql://retail_erp_migrator:pw@127.0.0.1:5432/duwunstar_test",
          {
            environment: "test",
            domain: "platform",
            envVarName: "PLATFORM_DIRECT_DATABASE_URL",
          },
        ),
      ).toThrowError(/Platform database/);

      expect(() =>
        assertSafeMigrationConnectionUrl(
          "postgresql://retail_erp_migrator:pw@127.0.0.1:5432/duwunstar_platform_test",
          {
            environment: "test",
            domain: "business",
            envVarName: "BUSINESS_DIRECT_DATABASE_URL",
          },
        ),
      ).toThrowError(/Business database/);
    });

    it("resolves per-key Business URLs, supports default fallback for duwunstar, and rejects missing or mismatched DB names", () => {
      const env = {
        DEFAULT_BUSINESS_DB_KEY: "duwunstar",
        PLATFORM_DIRECT_DATABASE_URL:
          "postgresql://retail_erp_migrator:pw@127.0.0.1:5432/duwunstar_platform_test",
        BUSINESS_DIRECT_DATABASE_URL:
          "postgresql://retail_erp_migrator:pw@127.0.0.1:5432/duwunstar_test",
        BUSINESS_DIRECT_DB_URL_SHARD_A:
          "postgresql://retail_erp_migrator:pw@127.0.0.1:5432/duwunstar_sharda_test",
        BUSINESS_DIRECT_DB_URL_SHARD_WRONG:
          "postgresql://retail_erp_migrator:pw@127.0.0.1:5432/duwunstar_other_test",
      };

      const platformConn = resolvePlatformMigrationConnection(env, "test");
      expect(platformConn.target.databaseName).toBe("duwunstar_platform_test");

      const defaultBiz = resolveBusinessMigrationConnection(
        env,
        "duwunstar",
        "duwunstar_test",
        "test",
      );
      expect(defaultBiz.envVarName).toBe("BUSINESS_DIRECT_DATABASE_URL");

      const shardA = resolveBusinessMigrationConnection(
        env,
        "shard_a",
        "duwunstar_sharda_test",
        "test",
      );
      expect(shardA.envVarName).toBe("BUSINESS_DIRECT_DB_URL_SHARD_A");

      // Missing non-default key never falls back to BUSINESS_DIRECT_DATABASE_URL
      expect(() =>
        resolveBusinessMigrationConnection(env, "shard_missing", "duwunstar_missing_test", "test"),
      ).toThrowError(/BUSINESS_DIRECT_DB_URL_SHARD_MISSING/);

      // Registry database_name mismatch fails closed
      expect(() =>
        resolveBusinessMigrationConnection(env, "shard_wrong", "duwunstar_expected_test", "test"),
      ).toThrowError(/Registry mismatch/);
    });

    it("redacts PostgreSQL passwords embedded inside MigrationOrchestrationError messages", () => {
      const err = new MigrationOrchestrationError(
        "MIGRATION_EXECUTION_FAILED",
        "Connection failed for postgresql://retail_erp_migrator:MyUltraSecret99@ep-test.neon.tech/duwunstardev?sslmode=require",
      );
      expect(err.message).not.toContain("MyUltraSecret99");
      expect(err.message).toContain("[REDACTED]");
    });
  });

  describe("CLI argument parsing", () => {
    it("defaults to safe status mode and stop-on-first-failure policy", () => {
      const parsed = parseMultiDbMigrationCliArgs([
        "node",
        "db-migrate-multi.ts",
        "--",
        "--target-env",
        "dev",
        "--json",
      ]);
      expect(parsed).toEqual({
        targetEnv: "dev",
        mode: "status",
        failurePolicy: "stop-on-first-failure",
        includePlatform: true,
        allowProduction: false,
        jsonOutput: true,
      });
    });

    it("rejects arbitrary database URL flags and invalid failure policies", () => {
      expect(() =>
        parseMultiDbMigrationCliArgs([
          "node",
          "db-migrate-multi.ts",
          "--url",
          "postgresql://user:pw@localhost:5432/db",
        ]),
      ).toThrowError(/Unknown option/);

      expect(() =>
        parseMultiDbMigrationCliArgs([
          "node",
          "db-migrate-multi.ts",
          "--failure-policy",
          "ignore-all",
        ]),
      ).toThrowError(/--failure-policy must be/);
    });
  });
});
