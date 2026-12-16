import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  computeFileSha256,
  decryptBackupFile,
  encryptBackupFile,
  parseBackupEncryptionKey,
} from "./backup-crypto.js";
import {
  assertSafeBackupTargetUrl,
  resolveBusinessBackupConnection,
  resolvePlatformBackupConnection,
  validateBackupDbKey,
} from "./backup-target-guard.js";
import {
  assertSafeStorageObjectKey,
  BackupError,
  redactSensitiveBackupText,
  validateBackupManifest,
  type BackupManifest,
} from "./backup.types.js";
import { assertDeletableNeonSnapshotBranch, buildNeonSnapshotPlan } from "./neon-snapshot-guard.js";
import {
  buildRetentionPlan,
  parseRetentionPolicy,
  type StoredBackupRecord,
} from "./retention-planner.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "bkp-domain-spec-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

function buildSampleManifest(overrides: Partial<BackupManifest> = {}): BackupManifest {
  return {
    schemaVersion: 1,
    backupId: "bkp_test_business_duwunstar_20261215t000000z_a1b2c3d4",
    environment: "test",
    databaseDomain: "business",
    dbKey: "duwunstar",
    databaseName: "duwunstar_test",
    neonBranchId: null,
    createdAtUtc: "2026-12-15T00:00:00.000Z",
    postgresVersion: "15.17 (Homebrew)",
    backupToolVersion: "pg_dump (PostgreSQL) 15.17 (Homebrew)",
    backupFormat: "pg_custom",
    schemaMigrationState: {
      appliedCount: 15,
      failedCount: 0,
      latestMigration: "20261210_latest",
    },
    plaintextSizeBytes: 1024,
    encryptedSizeBytes: 1063,
    plaintextSha256: "a".repeat(64),
    encryptedSha256: "b".repeat(64),
    encryptionAlgorithm: "aes-256-gcm",
    encryptionKeyVersion: "v1",
    storageTarget: "local",
    storageObjectKey:
      "test/business/duwunstar/2026/12/15/bkp_test_business_duwunstar_20261215t000000z_a1b2c3d4.dump.enc",
    tocEntryCount: 950,
    verificationStatus: "VERIFIED",
    backupStatus: "COMPLETED",
    ...overrides,
  };
}

describe("Backup Encryption (AES-256-GCM) & Integrity", () => {
  it("encrypts and decrypts a backup artifact identically with key version metadata", async () => {
    const dir = await makeTempDir();
    const keyHex = randomBytes(32).toString("hex");
    const parsedKey = parseBackupEncryptionKey(keyHex, "v2-2026");

    const plainPath = join(dir, "sample.dump");
    const encPath = join(dir, "sample.dump.enc");
    const restoredPath = join(dir, "restored.dump");
    const payload = Buffer.concat([Buffer.from("PGDMP"), randomBytes(64 * 1024)]);
    await writeFile(plainPath, payload);

    const encResult = await encryptBackupFile(plainPath, encPath, parsedKey);
    expect(encResult.algorithm).toBe("aes-256-gcm");
    expect(encResult.keyVersion).toBe("v2-2026");
    expect(encResult.plaintextSizeBytes).toBe(payload.length);
    expect(encResult.encryptedSizeBytes).toBeGreaterThan(payload.length);
    expect(encResult.plaintextSha256).not.toBe(encResult.encryptedSha256);

    const encStat = await stat(encPath);
    expect(encStat.mode & 0o777).toBe(0o600);

    const decResult = await decryptBackupFile(encPath, restoredPath, parsedKey, {
      expectedEncryptedSha256: encResult.encryptedSha256,
      expectedKeyVersion: "v2-2026",
    });
    expect(decResult.plaintextSha256).toBe(encResult.plaintextSha256);
    expect(decResult.keyVersion).toBe("v2-2026");
    expect(await readFile(restoredPath)).toEqual(payload);
  });

  it("supports base64 32-byte keys and rejects missing, placeholder, or invalid keys", () => {
    const base64Key = randomBytes(32).toString("base64");
    expect(parseBackupEncryptionKey(base64Key, "v1").keyBytes.length).toBe(32);

    expect(() => parseBackupEncryptionKey("", "v1")).toThrowError(BackupError);
    expect(() => parseBackupEncryptionKey("CHANGE_ME_BACKUP_ENCRYPTION_KEY_64HEX", "v1")).toThrow(
      /placeholder/i,
    );
    expect(() => parseBackupEncryptionKey("abcd1234", "v1")).toThrow(/64-character hex/i);
    expect(() => parseBackupEncryptionKey(randomBytes(32).toString("hex"), "../bad")).toThrow(
      /BACKUP_ENCRYPTION_KEY_VERSION/i,
    );
  });

  it("rejects decryption with wrong key and cleans up partial output", async () => {
    const dir = await makeTempDir();
    const keyA = parseBackupEncryptionKey(randomBytes(32).toString("hex"), "v1");
    const keyB = parseBackupEncryptionKey(randomBytes(32).toString("hex"), "v1");

    const plainPath = join(dir, "sample.dump");
    const encPath = join(dir, "sample.dump.enc");
    const outPath = join(dir, "out.dump");
    await writeFile(plainPath, Buffer.from("secret-business-rows"));
    await encryptBackupFile(plainPath, encPath, keyA);

    await expect(decryptBackupFile(encPath, outPath, keyB)).rejects.toMatchObject({
      code: "BACKUP_DECRYPTION_FAILED",
    });
    await expect(stat(outPath)).rejects.toThrow();
  });

  it("rejects authentication-tag tampering and SHA-256 mismatch", async () => {
    const dir = await makeTempDir();
    const key = parseBackupEncryptionKey(randomBytes(32).toString("hex"), "v1");

    const plainPath = join(dir, "sample.dump");
    const encPath = join(dir, "sample.dump.enc");
    const outPath = join(dir, "out.dump");
    await writeFile(plainPath, Buffer.from("immutable-ledger-snapshot"));
    const enc = await encryptBackupFile(plainPath, encPath, key);

    // Flip last byte (inside GCM auth tag)
    const raw = Buffer.from(await readFile(encPath));
    raw[raw.length - 1] = (raw[raw.length - 1] ?? 0) ^ 0xff;
    await writeFile(encPath, raw);

    // Checksum check fails first when expected SHA-256 is supplied
    await expect(
      decryptBackupFile(encPath, outPath, key, { expectedEncryptedSha256: enc.encryptedSha256 }),
    ).rejects.toMatchObject({ code: "BACKUP_CHECKSUM_MISMATCH" });

    // Even with updated SHA-256, GCM auth tag check fails
    const { sha256: tamperedSha } = await computeFileSha256(encPath);
    await expect(
      decryptBackupFile(encPath, outPath, key, { expectedEncryptedSha256: tamperedSha }),
    ).rejects.toMatchObject({ code: "BACKUP_DECRYPTION_FAILED" });
  });
});

describe("Backup Manifest Validation & Secret Redaction", () => {
  it("validates clean manifests and rejects invalid fields, path traversal, and embedded secrets", () => {
    const valid = validateBackupManifest(buildSampleManifest());
    expect(valid.backupId).toContain("bkp_test_business_duwunstar");

    expect(() => validateBackupManifest(null)).toThrowError(BackupError);
    expect(() =>
      validateBackupManifest({ ...buildSampleManifest(), encryptedSha256: "short" }),
    ).toThrow(/SHA-256/i);
    expect(() =>
      validateBackupManifest({
        ...buildSampleManifest(),
        storageObjectKey: "../../etc/passwd",
      }),
    ).toThrowError(BackupError);
    expect(() =>
      validateBackupManifest({
        ...buildSampleManifest(),
        postgresVersion:
          "postgresql://neondb_owner:npg_superSecret123@ep-x.aws.neon.tech/duwunstar",
      }),
    ).toThrow(/prohibited secret/i);
    expect(() => assertSafeStorageObjectKey("../escape.enc")).toThrowError(BackupError);
  });

  it("redacts database URLs, Neon tokens, AWS keys, and passwords from error/log text", () => {
    const raw =
      "pg_dump failed on postgresql://neondb_owner:npg_TopSecret99@ep-abc.aws.neon.tech/duwunstardev?sslmode=require PGPASSWORD=myPass123 AKIAIOSFODNN7EXAMPLE";
    const redacted = redactSensitiveBackupText(raw);
    expect(redacted).not.toContain("npg_TopSecret99");
    expect(redacted).not.toContain("myPass123");
    expect(redacted).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(redacted).toContain("postgresql://[REDACTED]@ep-abc.aws.neon.tech/duwunstardev");
  });
});

describe("Backup Target & Production Safety Guards", () => {
  it("rejects Production environment and Production-named DB targets by default", () => {
    expect(() =>
      assertSafeBackupTargetUrl(
        "postgresql://retail_erp_backup:SecretPw@ep-prod.ap-southeast-1.aws.neon.tech/duwunstar_platform?sslmode=require",
        {
          environment: "production",
          domain: "platform",
          envVarName: "PLATFORM_BACKUP_DATABASE_URL",
        },
      ),
    ).toThrowError(/Refusing backup execution against Production/i);

    expect(() =>
      assertSafeBackupTargetUrl(
        "postgresql://retail_erp_backup:SecretPw@ep-prod.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require",
        { environment: "dev", domain: "business", envVarName: "BUSINESS_BACKUP_DB_URL_DUWUNSTAR" },
      ),
    ).toThrowError(/Production-named database/i);
  });

  it("rejects retail_erp_app, retail_erp_migrator on Business DB, pooled endpoints, and Neon in test env", () => {
    // Runtime role forbidden everywhere
    expect(() =>
      assertSafeBackupTargetUrl(
        "postgresql://retail_erp_app:app_dev_only@127.0.0.1:5432/duwunstar_platform_test",
        { environment: "test", domain: "platform", envVarName: "PLATFORM_BACKUP_DATABASE_URL" },
      ),
    ).toThrowError(/runtime role "retail_erp_app"/i);

    // Migrator role forbidden for Business DB backups (FORCE RLS)
    expect(() =>
      assertSafeBackupTargetUrl(
        "postgresql://retail_erp_migrator:migrator_dev_only@127.0.0.1:5432/duwunstar_test",
        { environment: "test", domain: "business", envVarName: "BUSINESS_BACKUP_DB_URL_DUWUNSTAR" },
      ),
    ).toThrowError(/migration role "retail_erp_migrator"/i);

    // Pooler forbidden
    expect(() =>
      assertSafeBackupTargetUrl(
        "postgresql://retail_erp_backup:SecretPw@ep-dev-pooler.ap-southeast-1.aws.neon.tech/duwunstardev?sslmode=require",
        { environment: "dev", domain: "business", envVarName: "BUSINESS_BACKUP_DB_URL_DUWUNSTAR" },
      ),
    ).toThrowError(/pooled PgBouncer endpoint/i);

    // Neon host forbidden in test env
    expect(() =>
      assertSafeBackupTargetUrl(
        "postgresql://retail_erp_backup:SecretPw@ep-dev.ap-southeast-1.aws.neon.tech/duwunstar_test?sslmode=require",
        { environment: "test", domain: "business", envVarName: "BUSINESS_BACKUP_DB_URL_DUWUNSTAR" },
      ),
    ).toThrowError(/remote\/Neon host/i);
  });

  it("validates db_key before env lookup and fails clearly when a registered Business DB URL is missing", () => {
    expect(() => validateBackupDbKey("../bad_key")).toThrowError(
      /Invalid Business database db_key/i,
    );
    expect(() => resolvePlatformBackupConnection({}, "test")).toThrowError(
      /PLATFORM_BACKUP_DATABASE_URL/i,
    );
    expect(() => resolveBusinessBackupConnection({}, "pool_01", "test")).toThrowError(
      /BUSINESS_BACKUP_DB_URL_POOL_01/,
    );
  });
});

describe("Retention Planner (GFS Safety Invariants)", () => {
  it("runs dry-run by default, protects last verified backup even if ancient, and isolates environments/invalid artifacts", () => {
    const now = new Date("2026-12-15T12:00:00.000Z");

    const ancientOnlyVerified: StoredBackupRecord = {
      manifestObjectKey: "test/platform/platform/2020/01/01/ancient.manifest.json",
      rawManifest: buildSampleManifest({
        backupId: "bkp_test_platform_platform_20200101t000000z_00000001",
        databaseDomain: "platform",
        dbKey: "platform",
        databaseName: "duwunstar_platform_test",
        createdAtUtc: "2020-01-01T00:00:00.000Z",
        storageObjectKey:
          "test/platform/platform/2020/01/01/bkp_test_platform_platform_20200101t000000z_00000001.dump.enc",
      }),
      artifactExists: true,
    };

    const recentBiz: StoredBackupRecord = {
      manifestObjectKey: "test/business/duwunstar/2026/12/15/recent.manifest.json",
      rawManifest: buildSampleManifest({
        backupId: "bkp_test_business_duwunstar_20261215t060000z_00000002",
        createdAtUtc: "2026-12-15T06:00:00.000Z",
        storageObjectKey:
          "test/business/duwunstar/2026/12/15/bkp_test_business_duwunstar_20261215t060000z_00000002.dump.enc",
      }),
      artifactExists: true,
    };

    const expiredBiz: StoredBackupRecord = {
      manifestObjectKey: "test/business/duwunstar/2024/01/01/expired.manifest.json",
      rawManifest: buildSampleManifest({
        backupId: "bkp_test_business_duwunstar_20240101t000000z_00000003",
        createdAtUtc: "2024-01-01T00:00:00.000Z",
        storageObjectKey:
          "test/business/duwunstar/2024/01/01/bkp_test_business_duwunstar_20240101t000000z_00000003.dump.enc",
      }),
      artifactExists: true,
    };

    const corruptedBiz: StoredBackupRecord = {
      manifestObjectKey: "test/business/duwunstar/2024/01/02/corrupt.manifest.json",
      rawManifest: buildSampleManifest({
        backupId: "bkp_test_business_duwunstar_20240102t000000z_00000004",
        createdAtUtc: "2024-01-02T00:00:00.000Z",
        storageObjectKey:
          "test/business/duwunstar/2024/01/02/bkp_test_business_duwunstar_20240102t000000z_00000004.dump.enc",
      }),
      artifactExists: true,
      artifactCorrupted: true,
    };

    const missingManifestRecord: StoredBackupRecord = {
      manifestObjectKey: "test/business/duwunstar/2024/01/03/broken.manifest.json",
      rawManifest: { broken: true },
      artifactExists: false,
    };

    const foreignEnvRecord: StoredBackupRecord = {
      manifestObjectKey: "uat/business/duwunstar/2024/01/01/uat.manifest.json",
      rawManifest: buildSampleManifest({
        environment: "uat",
        backupId: "bkp_uat_business_duwunstar_20240101t000000z_00000005",
        createdAtUtc: "2024-01-01T00:00:00.000Z",
        storageObjectKey:
          "uat/business/duwunstar/2024/01/01/bkp_uat_business_duwunstar_20240101t000000z_00000005.dump.enc",
      }),
      artifactExists: true,
    };

    const plan = buildRetentionPlan({
      environment: "test",
      records: [
        ancientOnlyVerified,
        recentBiz,
        expiredBiz,
        corruptedBiz,
        missingManifestRecord,
        foreignEnvRecord,
      ],
      policy: parseRetentionPolicy({
        BACKUP_RETENTION_DAILY_DAYS: "14",
        BACKUP_RETENTION_WEEKLY_WEEKS: "8",
        BACKUP_RETENTION_MONTHLY_MONTHS: "12",
      }),
      now,
    });

    expect(plan.dryRun).toBe(true);
    expect(plan.deletedObjectKeys).toEqual([]);

    // Ancient platform backup MUST be retained because it is the ONLY verified recovery point
    expect(plan.retained.map((r) => r.backupId)).toContain(
      "bkp_test_platform_platform_20200101t000000z_00000001",
    );
    expect(plan.retained.map((r) => r.backupId)).toContain(
      "bkp_test_business_duwunstar_20261215t060000z_00000002",
    );

    // Only the verified expired business backup (with a newer verified point) is a deletion candidate
    expect(plan.candidatesForDeletion.map((c) => c.backupId)).toEqual([
      "bkp_test_business_duwunstar_20240101t000000z_00000003",
    ]);

    // Corrupted, invalid manifest, and foreign environment records MUST be protected from auto-deletion
    expect(plan.protectedInvalid).toHaveLength(3);
  });
});

describe("Neon Snapshot Orchestration Guardrails", () => {
  it("blocks remote snapshot creation until explicit owner approval and prevents deleting long-lived branches", () => {
    expect(() =>
      buildNeonSnapshotPlan({
        targetEnv: "dev",
        sourceBranchName: "dev",
        neonApiKeyPresent: true,
        neonSnapshotApproved: false,
      }),
    ).toThrowError(/owner approval/i);

    expect(() =>
      buildNeonSnapshotPlan({
        targetEnv: "production",
        sourceBranchName: "production",
        neonApiKeyPresent: true,
        neonSnapshotApproved: true,
        allowProductionSnapshot: false,
      }),
    ).toThrowError(/allowProductionSnapshot/i);

    const plan = buildNeonSnapshotPlan({
      targetEnv: "dev",
      sourceBranchName: "dev",
      neonApiKeyPresent: true,
      neonSnapshotApproved: true,
      now: new Date("2026-12-15T18:00:00.000Z"),
    });
    expect(plan.snapshotBranchName).toMatch(/^dev-backup-snap-20261215t180000z-[a-f0-9]{6}$/);
    expect(plan.endpointType).toBe("read_only");
    expect(assertDeletableNeonSnapshotBranch(plan.snapshotBranchName)).toBe(
      plan.snapshotBranchName,
    );

    expect(() => assertDeletableNeonSnapshotBranch("production")).toThrowError(BackupError);
    expect(() => assertDeletableNeonSnapshotBranch("dev")).toThrowError(BackupError);
    expect(() => assertDeletableNeonSnapshotBranch("uat")).toThrowError(BackupError);
    expect(() => assertDeletableNeonSnapshotBranch("main")).toThrowError(BackupError);
  });
});
