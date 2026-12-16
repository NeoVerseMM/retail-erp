import { describe, expect, it, vi } from "vitest";
import type { BackupLogger } from "../../database-backup/application/database-backup.service.js";
import type { MigrationAdvisoryLockKey } from "../domain/advisory-lock.key.js";
import type { RawRegistryTenantDatabaseRow } from "../domain/migration-registry.validator.js";
import type {
  MigrationDatabaseDomain,
  PostMigrationVerificationSummary,
} from "../domain/migration.types.js";
import type { MigrationRegistryReaderPort } from "../infrastructure/migration-registry.reader.js";
import type {
  AdvisoryLockManagerPort,
  HeldAdvisoryLock,
} from "../infrastructure/pg-advisory-lock.manager.js";
import type {
  DatabaseMigrationStateSnapshot,
  PrismaMigrationExecutorPort,
} from "../infrastructure/prisma-migration.executor.js";
import { MultiDbMigrationService } from "./multi-db-migration.service.js";

const BASE_ENV: Record<string, string> = {
  NODE_ENV: "test",
  DEFAULT_BUSINESS_DB_KEY: "duwunstar",
  PLATFORM_DIRECT_DATABASE_URL:
    "postgresql://retail_erp_migrator:secret_platform_pw@127.0.0.1:5432/duwunstar_platform_test",
  BUSINESS_DIRECT_DB_URL_ALPHA:
    "postgresql://retail_erp_migrator:secret_alpha_pw@127.0.0.1:5432/duwunstar_alpha_test",
  BUSINESS_DIRECT_DB_URL_BETA:
    "postgresql://retail_erp_migrator:secret_beta_pw@127.0.0.1:5432/duwunstar_beta_test",
};

const TWO_SHARD_REGISTRY: readonly RawRegistryTenantDatabaseRow[] = [
  {
    dbKey: "beta",
    databaseName: "duwunstar_beta_test",
    dbStatus: "ACTIVE",
    tenantStatus: "ACTIVE",
    isArchivedWorkspace: false,
    tenantCount: 2,
  },
  {
    dbKey: "alpha",
    databaseName: "duwunstar_alpha_test",
    dbStatus: "ACTIVE",
    tenantStatus: "ACTIVE",
    isArchivedWorkspace: false,
    tenantCount: 1,
  },
  {
    dbKey: "disabled_shard",
    databaseName: "duwunstar_disabled_test",
    dbStatus: "SUSPENDED",
    tenantStatus: "ACTIVE",
    isArchivedWorkspace: false,
    tenantCount: 1,
  },
];

function okVerification(domain: MigrationDatabaseDomain): PostMigrationVerificationSummary {
  return {
    passed: true,
    postgresVersion: "18.7",
    appliedMigrationCount: domain === "platform" ? 5 : 15,
    failedMigrationCount: 0,
    latestMigration: domain === "platform" ? "20260401_platform_latest" : "20260402_biz_latest",
    appRoleNoBypassRls: true,
    migratorRoleNoBypassRls: true,
    ...(domain === "business" ? { businessTableCount: 68, forceRlsTableCount: 68 } : {}),
    failureReason: null,
  };
}

function makeState(
  dbName: string,
  pending: readonly string[] = [],
  failed: readonly string[] = [],
): DatabaseMigrationStateSnapshot {
  return {
    databaseName: dbName,
    postgresVersion: "18.7",
    postgresMajorVersion: 18,
    committedMigrationCount: 15,
    appliedMigrations: [],
    failedMigrations: failed,
    pendingMigrations: pending,
  };
}

describe("Phase 3.3 — MultiDbMigrationService Orchestrator", () => {
  it("executes strictly sequentially (Platform -> sorted Business DBs), acquires & releases advisory locks, and logs zero credentials", async () => {
    const events: string[] = [];
    const logs: Record<string, unknown>[] = [];
    const logger: BackupLogger = {
      info: (e) => logs.push(e),
      warn: (e) => logs.push(e),
      error: (e) => logs.push(e),
    };

    const registryReader: MigrationRegistryReaderPort = {
      readTenantDatabaseRegistrations: vi.fn(async () => TWO_SHARD_REGISTRY),
    };

    const lockManager: AdvisoryLockManagerPort = {
      tryAcquire: vi.fn(async (_url: string, key: MigrationAdvisoryLockKey) => {
        events.push(`lock:${key.label}`);
        const held: HeldAdvisoryLock = {
          key,
          release: vi.fn(async () => {
            events.push(`unlock:${key.label}`);
            return true;
          }),
        };
        return held;
      }),
    };

    const executor: PrismaMigrationExecutorPort = {
      inspectMigrationState: vi.fn(async (url: string, domain: MigrationDatabaseDomain) => {
        const dbName = new URL(url).pathname.slice(1);
        events.push(`inspect:${dbName}`);
        return makeState(dbName, domain === "platform" ? [] : ["20260402_biz_latest"]);
      }),
      deployMigrations: vi.fn(async (url: string) => {
        const dbName = new URL(url).pathname.slice(1);
        events.push(`deploy:${dbName}`);
      }),
      verifyPostMigrationInvariants: vi.fn(async (url: string, domain: MigrationDatabaseDomain) => {
        const dbName = new URL(url).pathname.slice(1);
        events.push(`verify:${dbName}`);
        return okVerification(domain);
      }),
    };

    const service = new MultiDbMigrationService(registryReader, lockManager, executor, logger);
    const summary = await service.execute({
      targetEnv: "test",
      env: BASE_ENV,
      mode: "deploy",
    });

    expect(summary.overallStatus).toBe("SUCCEEDED");
    expect(summary.executionOrder).toBe("sequential");
    expect(summary.totalDiscovered).toBe(4); // 1 platform + 3 distinct business keys
    expect(summary.totalEligible).toBe(3); // platform + alpha + beta
    expect(summary.totalExcluded).toBe(1); // disabled_shard
    expect(summary.totalValidated).toBe(3);
    expect(summary.totalUpToDate).toBe(1); // platform
    expect(summary.totalMigrated).toBe(2); // alpha + beta
    expect(summary.totalSkipped).toBe(0);
    expect(summary.totalFailed).toBe(0);

    // Strictly sequential order: platform completes & unlocks BEFORE alpha starts; alpha unlocks BEFORE beta starts
    expect(events).toEqual([
      "lock:duwunstar:migration:platform:platform:duwunstar_platform_test",
      "inspect:duwunstar_platform_test",
      "verify:duwunstar_platform_test",
      "unlock:duwunstar:migration:platform:platform:duwunstar_platform_test",
      "lock:duwunstar:migration:business:alpha:duwunstar_alpha_test",
      "inspect:duwunstar_alpha_test",
      "deploy:duwunstar_alpha_test",
      "verify:duwunstar_alpha_test",
      "unlock:duwunstar:migration:business:alpha:duwunstar_alpha_test",
      "lock:duwunstar:migration:business:beta:duwunstar_beta_test",
      "inspect:duwunstar_beta_test",
      "deploy:duwunstar_beta_test",
      "verify:duwunstar_beta_test",
      "unlock:duwunstar:migration:business:beta:duwunstar_beta_test",
    ]);

    const serialized = JSON.stringify({ summary, logs });
    expect(serialized).not.toContain("secret_platform_pw");
    expect(serialized).not.toContain("secret_alpha_pw");
    expect(serialized).not.toContain("secret_beta_pw");
  });

  it("enforces stop-on-first-failure: isolates alpha failure, releases alpha lock, skips beta, preserves platform", async () => {
    let alphaReleased = false;

    const registryReader: MigrationRegistryReaderPort = {
      readTenantDatabaseRegistrations: vi.fn(async () => TWO_SHARD_REGISTRY),
    };
    const lockManager: AdvisoryLockManagerPort = {
      tryAcquire: vi.fn(async (_url, key) => ({
        key,
        release: vi.fn(async () => {
          if (key.label.includes(":alpha:")) {
            alphaReleased = true;
          }
          return true;
        }),
      })),
    };
    const executor: PrismaMigrationExecutorPort = {
      inspectMigrationState: vi.fn(async (url) => {
        const dbName = new URL(url).pathname.slice(1);
        return makeState(dbName, dbName.includes("alpha") ? ["20260402_pending"] : []);
      }),
      deployMigrations: vi.fn(async (url) => {
        if (url.includes("duwunstar_alpha_test")) {
          throw new Error(
            "Migration failed on postgresql://retail_erp_migrator:secret_alpha_pw@127.0.0.1:5432/duwunstar_alpha_test",
          );
        }
      }),
      verifyPostMigrationInvariants: vi.fn(async (_url, domain) => okVerification(domain)),
    };

    const silent: BackupLogger = { info: () => {}, warn: () => {}, error: () => {} };
    const service = new MultiDbMigrationService(registryReader, lockManager, executor, silent);
    const summary = await service.execute({
      targetEnv: "test",
      env: BASE_ENV,
      mode: "deploy",
      failurePolicy: "stop-on-first-failure",
    });

    expect(summary.overallStatus).toBe("FAILED");
    expect(summary.totalUpToDate).toBe(1);
    expect(summary.totalFailed).toBe(1);
    expect(summary.totalSkipped).toBe(1);
    expect(alphaReleased).toBe(true);

    const [platformRes, alphaRes, betaRes] = summary.results;
    expect(platformRes?.status).toBe("UP_TO_DATE");
    expect(alphaRes?.status).toBe("FAILED");
    expect(alphaRes?.lock?.acquired).toBe(true);
    expect(alphaRes?.lock?.released).toBe(true);
    expect(alphaRes?.errorMessage).not.toContain("secret_alpha_pw");
    expect(betaRes?.status).toBe("SKIPPED");
  });

  it("enforces continue-on-failure: isolates alpha failure while beta still migrates cleanly, reporting overall FAILED", async () => {
    const registryReader: MigrationRegistryReaderPort = {
      readTenantDatabaseRegistrations: vi.fn(async () => TWO_SHARD_REGISTRY),
    };
    const lockManager: AdvisoryLockManagerPort = {
      tryAcquire: vi.fn(async (_url, key) => ({
        key,
        release: vi.fn(async () => true),
      })),
    };
    const executor: PrismaMigrationExecutorPort = {
      inspectMigrationState: vi.fn(async (url, domain) => {
        const dbName = new URL(url).pathname.slice(1);
        return makeState(dbName, domain === "business" ? ["20260402_pending"] : []);
      }),
      deployMigrations: vi.fn(async (url) => {
        if (url.includes("duwunstar_alpha_test")) {
          throw new Error("Simulated DDL conflict on shard alpha");
        }
      }),
      verifyPostMigrationInvariants: vi.fn(async (_url, domain) => okVerification(domain)),
    };

    const silent: BackupLogger = { info: () => {}, warn: () => {}, error: () => {} };
    const service = new MultiDbMigrationService(registryReader, lockManager, executor, silent);
    const summary = await service.execute({
      targetEnv: "test",
      env: BASE_ENV,
      mode: "deploy",
      failurePolicy: "continue-on-failure",
    });

    expect(summary.overallStatus).toBe("FAILED");
    expect(summary.totalUpToDate).toBe(1);
    expect(summary.totalFailed).toBe(1);
    expect(summary.totalMigrated).toBe(1);
    expect(summary.totalSkipped).toBe(0);

    const [platformRes, alphaRes, betaRes] = summary.results;
    expect(platformRes?.status).toBe("UP_TO_DATE");
    expect(alphaRes?.status).toBe("FAILED");
    expect(betaRes?.status).toBe("MIGRATED");
  });

  it("reports LOCK_CONTENTION immediately when advisory lock is held by another migration process", async () => {
    const registryReader: MigrationRegistryReaderPort = {
      readTenantDatabaseRegistrations: vi.fn(async () => TWO_SHARD_REGISTRY),
    };
    const lockManager: AdvisoryLockManagerPort = {
      tryAcquire: vi.fn(async (_url, key) => {
        if (key.label.includes(":alpha:")) {
          return null; // Contention on alpha!
        }
        return { key, release: vi.fn(async () => true) };
      }),
    };
    const deploySpy = vi.fn(async () => undefined);
    const executor: PrismaMigrationExecutorPort = {
      inspectMigrationState: vi.fn(async (url) => makeState(new URL(url).pathname.slice(1))),
      deployMigrations: deploySpy,
      verifyPostMigrationInvariants: vi.fn(async (_url, domain) => okVerification(domain)),
    };

    const silent: BackupLogger = { info: () => {}, warn: () => {}, error: () => {} };
    const service = new MultiDbMigrationService(registryReader, lockManager, executor, silent);
    const summary = await service.execute({
      targetEnv: "test",
      env: BASE_ENV,
      mode: "deploy",
      failurePolicy: "stop-on-first-failure",
    });

    expect(summary.overallStatus).toBe("FAILED");
    expect(summary.results[1]?.status).toBe("LOCK_CONTENTION");
    expect(summary.results[1]?.errorCode).toBe("MIGRATION_LOCK_CONTENTION");
    expect(summary.results[1]?.lock?.acquired).toBe(false);
    expect(summary.results[2]?.status).toBe("SKIPPED");
    expect(deploySpy).not.toHaveBeenCalled();
  });

  it("fails closed when post-migration RLS or role separation invariants fail", async () => {
    const registryReader: MigrationRegistryReaderPort = {
      readTenantDatabaseRegistrations: vi.fn(async () => [TWO_SHARD_REGISTRY[1]!]),
    };
    const releaseSpy = vi.fn(async () => true);
    const lockManager: AdvisoryLockManagerPort = {
      tryAcquire: vi.fn(async (_url, key) => ({ key, release: releaseSpy })),
    };
    const executor: PrismaMigrationExecutorPort = {
      inspectMigrationState: vi.fn(async (url) => makeState(new URL(url).pathname.slice(1))),
      deployMigrations: vi.fn(async () => undefined),
      verifyPostMigrationInvariants: vi.fn(async (_url, domain) => {
        if (domain === "business") {
          return {
            ...okVerification("business"),
            passed: false,
            forceRlsTableCount: 67,
            failureReason: "business RLS invariant failed (tables=68, forceRls=67)",
          };
        }
        return okVerification("platform");
      }),
    };

    const silent: BackupLogger = { info: () => {}, warn: () => {}, error: () => {} };
    const service = new MultiDbMigrationService(registryReader, lockManager, executor, silent);
    const summary = await service.execute({
      targetEnv: "test",
      env: BASE_ENV,
      mode: "deploy",
    });

    expect(summary.overallStatus).toBe("FAILED");
    expect(summary.results[1]?.status).toBe("FAILED");
    expect(summary.results[1]?.errorCode).toBe("MIGRATION_VERIFICATION_FAILED");
    expect(summary.results[1]?.lock?.released).toBe(true);
    expect(releaseSpy).toHaveBeenCalledTimes(2);
  });

  it("supports read-only status mode reporting PENDING vs UP_TO_DATE without invoking deployMigrations", async () => {
    const registryReader: MigrationRegistryReaderPort = {
      readTenantDatabaseRegistrations: vi.fn(async () => TWO_SHARD_REGISTRY),
    };
    const tryAcquireSpy = vi.fn();
    const deploySpy = vi.fn();
    const lockManager: AdvisoryLockManagerPort = { tryAcquire: tryAcquireSpy };
    const executor: PrismaMigrationExecutorPort = {
      inspectMigrationState: vi.fn(async (url) => {
        const dbName = new URL(url).pathname.slice(1);
        return makeState(dbName, dbName.includes("beta") ? ["20260405_new_col"] : []);
      }),
      deployMigrations: deploySpy,
      verifyPostMigrationInvariants: vi.fn(async (_url, domain) => okVerification(domain)),
    };

    const silent: BackupLogger = { info: () => {}, warn: () => {}, error: () => {} };
    const service = new MultiDbMigrationService(registryReader, lockManager, executor, silent);
    const summary = await service.execute({
      targetEnv: "test",
      env: BASE_ENV,
      mode: "status",
    });

    expect(summary.overallStatus).toBe("SUCCEEDED");
    expect(summary.totalUpToDate).toBe(2); // platform + alpha
    expect(summary.totalPending).toBe(1); // beta
    expect(tryAcquireSpy).not.toHaveBeenCalled();
    expect(deploySpy).not.toHaveBeenCalled();
  });
});
