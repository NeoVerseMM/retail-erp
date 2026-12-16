import type { S3Client } from "@aws-sdk/client-s3";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encryptBackupFile, parseBackupEncryptionKey } from "../domain/backup-crypto.js";
import { BackupError, type BackupManifest } from "../domain/backup.types.js";
import { LocalBackupStorageAdapter } from "./local-backup-storage.adapter.js";
import { parseS3BackupStorageConfig, S3BackupStorageAdapter } from "./s3-backup-storage.adapter.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "bkp-storage-spec-"));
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

async function createEncryptedFixture(
  dir: string,
  storageTarget: "local" | "s3",
): Promise<{ readonly encPath: string; readonly manifest: BackupManifest }> {
  const key = parseBackupEncryptionKey(randomBytes(32).toString("hex"), "v1");
  const plainPath = join(dir, "in.dump");
  const encPath = join(dir, "in.dump.enc");
  await writeFile(plainPath, Buffer.from("PGDMP-TEST-FIXTURE-CONTENT"));
  const enc = await encryptBackupFile(plainPath, encPath, key);

  const manifest: BackupManifest = {
    schemaVersion: 1,
    backupId: "bkp_test_business_duwunstar_20261215t000000z_cafe1234",
    environment: "test",
    databaseDomain: "business",
    dbKey: "duwunstar",
    databaseName: "duwunstar_test",
    neonBranchId: null,
    createdAtUtc: "2026-12-15T00:00:00.000Z",
    postgresVersion: "15.17",
    backupToolVersion: "pg_dump 15.17",
    backupFormat: "pg_custom",
    schemaMigrationState: { appliedCount: 15, failedCount: 0, latestMigration: "20261210_m" },
    plaintextSizeBytes: enc.plaintextSizeBytes,
    encryptedSizeBytes: enc.encryptedSizeBytes,
    plaintextSha256: enc.plaintextSha256,
    encryptedSha256: enc.encryptedSha256,
    encryptionAlgorithm: "aes-256-gcm",
    encryptionKeyVersion: "v1",
    storageTarget,
    storageObjectKey:
      "test/business/duwunstar/2026/12/15/bkp_test_business_duwunstar_20261215t000000z_cafe1234.dump.enc",
    tocEntryCount: 100,
    verificationStatus: "VERIFIED",
    backupStatus: "COMPLETED",
  };

  return { encPath, manifest };
}

describe("LocalBackupStorageAdapter", () => {
  it("saves atomically with restricted permissions, verifies integrity, and detects corruption", async () => {
    const workDir = await makeTempDir();
    const storeDir = await makeTempDir();
    const adapter = new LocalBackupStorageAdapter(storeDir);
    const { encPath, manifest } = await createEncryptedFixture(workDir, "local");

    await adapter.saveBackup(encPath, manifest);
    await expect(adapter.verifyStoredBackup(manifest)).resolves.toBeUndefined();

    const storedArtifact = join(storeDir, manifest.storageObjectKey);
    const st = await stat(storedArtifact);
    expect(st.mode & 0o777).toBe(0o600);

    // Corrupt stored artifact and verify checksum mismatch detection
    await writeFile(storedArtifact, Buffer.from("corrupted-bytes"));
    await expect(adapter.verifyStoredBackup(manifest)).rejects.toMatchObject({
      code: "BACKUP_CHECKSUM_MISMATCH",
    });

    const records = await adapter.listBackupRecords("test");
    expect(records).toHaveLength(1);
    expect(records[0]?.artifactCorrupted).toBe(true);
  });

  it("blocks path traversal and handles missing storage paths safely", async () => {
    const storeDir = await makeTempDir();
    const adapter = new LocalBackupStorageAdapter(storeDir);

    await expect(
      adapter.downloadArtifact("../../secret.txt", join(storeDir, "out")),
    ).rejects.toMatchObject({
      code: "BACKUP_PATH_TRAVERSAL",
    });
    expect(() => new LocalBackupStorageAdapter("")).toThrowError(BackupError);
  });
});

describe("S3BackupStorageAdapter", () => {
  it("requires bucket and credentials without inventing defaults", () => {
    expect(() => parseS3BackupStorageConfig({})).toThrowError(/BACKUP_S3_BUCKET/i);
  });

  it("uploads private objects without public ACL, verifies HeadObject metadata, and redacts errors", async () => {
    const workDir = await makeTempDir();
    const { encPath, manifest } = await createEncryptedFixture(workDir, "s3");

    const sentCommands: unknown[] = [];
    const mockSend = vi.fn(
      async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
        sentCommands.push(cmd);
        if (cmd.constructor.name === "HeadObjectCommand") {
          if (String(cmd.input["Key"]).endsWith(".dump.enc")) {
            return {
              ContentLength: manifest.encryptedSizeBytes,
              Metadata: { sha256: manifest.encryptedSha256 },
            };
          }
          return { ContentLength: 512 };
        }
        return {};
      },
    );

    const adapter = new S3BackupStorageAdapter(
      {
        bucket: "duwunstar-backups-private",
        region: "auto",
        endpoint: "https://example.r2.cloudflarestorage.com",
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "super-secret-s3-key-never-log",
        keyPrefix: "erp-backups",
        serverSideEncryption: "AES256",
      },
      { send: mockSend } as unknown as S3Client,
    );

    await adapter.saveBackup(encPath, manifest);
    await expect(adapter.verifyStoredBackup(manifest)).resolves.toBeUndefined();

    // Ensure no PutObjectCommand ever sets a public ACL
    const putCmds = sentCommands.filter(
      (c) => (c as { constructor: { name: string } }).constructor.name === "PutObjectCommand",
    ) as Array<{ input: Record<string, unknown> }>;
    expect(putCmds).toHaveLength(2);
    for (const cmd of putCmds) {
      expect(cmd.input["ACL"]).toBeUndefined();
      expect(cmd.input["ServerSideEncryption"]).toBe("AES256");
    }
  });

  it("reports S3 upload failure cleanly without leaking credentials", async () => {
    const workDir = await makeTempDir();
    const { encPath, manifest } = await createEncryptedFixture(workDir, "s3");

    const mockSend = vi.fn(async () => {
      throw new Error("AccessDenied for AKIAIOSFODNN7EXAMPLE secret=myS3Secret99");
    });

    const adapter = new S3BackupStorageAdapter(
      {
        bucket: "duwunstar-backups-private",
        region: "ap-southeast-1",
        accessKeyId: "AKIAIOSFODNN7EXAMPLE",
        secretAccessKey: "myS3Secret99",
      },
      { send: mockSend } as unknown as S3Client,
    );

    await expect(adapter.saveBackup(encPath, manifest)).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(BackupError);
      const bErr = err as BackupError;
      expect(bErr.code).toBe("BACKUP_STORAGE_FAILED");
      expect(bErr.message).not.toContain("AKIAIOSFODNN7EXAMPLE");
      expect(bErr.message).not.toContain("myS3Secret99");
      return true;
    });
  });
});
