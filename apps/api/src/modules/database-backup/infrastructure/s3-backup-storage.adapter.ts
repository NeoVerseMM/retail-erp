import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
  type ServerSideEncryption,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, rm } from "node:fs/promises";
import {
  assertSafeStorageObjectKey,
  BackupError,
  redactSensitiveBackupText,
  type BackupEnvironment,
  type BackupManifest,
  validateBackupManifest,
} from "../domain/backup.types.js";
import type { StoredBackupRecord } from "../domain/retention-planner.js";
import { type BackupStoragePort, deriveManifestObjectKey } from "./backup-storage.port.js";

export interface S3BackupStorageConfig {
  readonly bucket: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly endpoint?: string;
  readonly keyPrefix?: string;
  readonly serverSideEncryption?: ServerSideEncryption;
  readonly kmsKeyId?: string;
  readonly verifyByDownload?: boolean;
}

export function parseS3BackupStorageConfig(
  env: Readonly<Record<string, string | undefined>>,
): S3BackupStorageConfig {
  const bucket = (env["BACKUP_S3_BUCKET"] ?? "").trim();
  const region = (env["BACKUP_S3_REGION"] ?? "auto").trim();
  const accessKeyId = (env["BACKUP_S3_ACCESS_KEY"] ?? "").trim();
  const secretAccessKey = (env["BACKUP_S3_SECRET_KEY"] ?? "").trim();
  const endpoint = (env["BACKUP_S3_ENDPOINT"] ?? "").trim() || undefined;
  const keyPrefix = (env["BACKUP_S3_PREFIX"] ?? "").trim().replace(/^\/+|\/+$/g, "") || undefined;
  const rawSse = (env["BACKUP_S3_SSE"] ?? "").trim();
  const kmsKeyId = (env["BACKUP_S3_KMS_KEY_ID"] ?? "").trim() || undefined;

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new BackupError(
      "BACKUP_STORAGE_FAILED",
      "S3 backup storage requires BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY, and BACKUP_S3_SECRET_KEY. Provision a private S3/R2 bucket before enabling remote S3 backups.",
    );
  }

  let serverSideEncryption: ServerSideEncryption | undefined;
  if (rawSse.length > 0) {
    if (rawSse !== "AES256" && rawSse !== "aws:kms") {
      throw new BackupError(
        "BACKUP_STORAGE_FAILED",
        `Unsupported BACKUP_S3_SSE="${rawSse}". Expected "AES256" or "aws:kms".`,
      );
    }
    serverSideEncryption = rawSse;
  }

  return {
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    ...(endpoint ? { endpoint } : {}),
    ...(keyPrefix ? { keyPrefix } : {}),
    ...(serverSideEncryption ? { serverSideEncryption } : {}),
    ...(kmsKeyId ? { kmsKeyId } : {}),
    verifyByDownload: env["BACKUP_S3_VERIFY_DOWNLOAD"] === "true",
  };
}

async function readStreamToUtf8(body: unknown): Promise<string> {
  if (!body || typeof body !== "object") {
    return "";
  }
  const chunks: Buffer[] = [];
  for await (const chunk of body as AsyncIterable<Uint8Array>) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function hashAsyncStreamSha256(body: unknown): Promise<{
  readonly sha256: string;
  readonly sizeBytes: number;
}> {
  if (!body || typeof body !== "object") {
    throw new BackupError("BACKUP_STORAGE_FAILED", "S3 GetObject returned an empty response body.");
  }
  const hash = createHash("sha256");
  let sizeBytes = 0;
  for await (const chunk of body as AsyncIterable<Uint8Array>) {
    const buf = Buffer.from(chunk);
    sizeBytes += buf.length;
    hash.update(buf);
  }
  return { sha256: hash.digest("hex"), sizeBytes };
}

/**
 * Private S3-compatible backup storage adapter (AWS S3, Cloudflare R2, Backblaze B2, MinIO).
 * - Never sets public ACLs
 * - Uploads AES-256-GCM encrypted artifacts + operational manifests only
 * - Verifies stored object size & SHA-256 metadata via HeadObject (and optional stream read-back)
 * - Never prints credentials or secrets in logs or errors
 */
export class S3BackupStorageAdapter implements BackupStoragePort {
  readonly targetType = "s3" as const;
  readonly locationLabel: string;
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly keyPrefix: string;
  private readonly serverSideEncryption?: ServerSideEncryption;
  private readonly kmsKeyId?: string;
  private readonly verifyByDownload: boolean;

  constructor(config: S3BackupStorageConfig, injectedClient?: S3Client) {
    this.bucket = config.bucket;
    this.keyPrefix = config.keyPrefix ? assertSafeStorageObjectKey(config.keyPrefix) : "";
    this.serverSideEncryption = config.serverSideEncryption;
    this.kmsKeyId = config.kmsKeyId;
    this.verifyByDownload = config.verifyByDownload ?? false;
    this.locationLabel = this.keyPrefix
      ? `s3://${this.bucket}/${this.keyPrefix}`
      : `s3://${this.bucket}`;

    if (injectedClient) {
      this.client = injectedClient;
    } else {
      const clientConfig: S3ClientConfig = {
        region: config.region,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
        forcePathStyle: Boolean(config.endpoint),
        ...(config.endpoint ? { endpoint: config.endpoint } : {}),
      };
      this.client = new S3Client(clientConfig);
    }
  }

  private qualifyKey(objectKey: string): string {
    const safe = assertSafeStorageObjectKey(objectKey);
    return this.keyPrefix ? `${this.keyPrefix}/${safe}` : safe;
  }

  private stripPrefix(fullKey: string): string {
    if (this.keyPrefix && fullKey.startsWith(`${this.keyPrefix}/`)) {
      return fullKey.slice(this.keyPrefix.length + 1);
    }
    return fullKey;
  }

  private wrapError(operation: string, error: unknown): BackupError {
    if (error instanceof BackupError) {
      return error;
    }
    const rawMsg = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return new BackupError(
      "BACKUP_STORAGE_FAILED",
      `S3 backup ${operation} failed [bucket=${this.bucket}]: ${redactSensitiveBackupText(rawMsg)}`,
    );
  }

  async saveBackup(encryptedArtifactPath: string, manifest: BackupManifest): Promise<void> {
    const validated = validateBackupManifest(manifest);
    const artifactKey = this.qualifyKey(validated.storageObjectKey);
    const manifestKey = this.qualifyKey(deriveManifestObjectKey(validated.storageObjectKey));

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: artifactKey,
          Body: createReadStream(encryptedArtifactPath),
          ContentLength: validated.encryptedSizeBytes,
          ContentType: "application/octet-stream",
          Metadata: {
            "backup-id": validated.backupId,
            environment: validated.environment,
            "database-domain": validated.databaseDomain,
            "db-key": validated.dbKey,
            sha256: validated.encryptedSha256,
            "encryption-algorithm": validated.encryptionAlgorithm,
            "encryption-key-version": validated.encryptionKeyVersion,
          },
          ...(this.serverSideEncryption ? { ServerSideEncryption: this.serverSideEncryption } : {}),
          ...(this.kmsKeyId ? { SSEKMSKeyId: this.kmsKeyId } : {}),
        }),
      );

      const serializedManifest = `${JSON.stringify(validated, null, 2)}\n`;
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: manifestKey,
          Body: Buffer.from(serializedManifest, "utf8"),
          ContentType: "application/json; charset=utf-8",
          Metadata: {
            "backup-id": validated.backupId,
            environment: validated.environment,
            sha256: validated.encryptedSha256,
          },
          ...(this.serverSideEncryption ? { ServerSideEncryption: this.serverSideEncryption } : {}),
          ...(this.kmsKeyId ? { SSEKMSKeyId: this.kmsKeyId } : {}),
        }),
      );
    } catch (error) {
      throw this.wrapError("upload", error);
    }
  }

  async verifyStoredBackup(manifest: BackupManifest): Promise<void> {
    const validated = validateBackupManifest(manifest);
    const artifactKey = this.qualifyKey(validated.storageObjectKey);
    const manifestKey = this.qualifyKey(deriveManifestObjectKey(validated.storageObjectKey));

    try {
      const artifactHead = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: artifactKey,
        }),
      );

      if (artifactHead.ContentLength !== validated.encryptedSizeBytes) {
        throw new BackupError(
          "BACKUP_CHECKSUM_MISMATCH",
          `S3 artifact size mismatch (expected=${validated.encryptedSizeBytes}, actual=${artifactHead.ContentLength ?? -1}).`,
        );
      }

      const storedSha = artifactHead.Metadata?.["sha256"];
      if (storedSha && storedSha !== validated.encryptedSha256) {
        throw new BackupError(
          "BACKUP_CHECKSUM_MISMATCH",
          `S3 artifact metadata SHA-256 mismatch (expected=${validated.encryptedSha256}, actual=${storedSha}).`,
        );
      }

      const manifestHead = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: manifestKey,
        }),
      );
      if (!manifestHead.ContentLength || manifestHead.ContentLength <= 0) {
        throw new BackupError("BACKUP_MANIFEST_INVALID", "Uploaded S3 manifest object is empty.");
      }

      if (this.verifyByDownload) {
        const obj = await this.client.send(
          new GetObjectCommand({
            Bucket: this.bucket,
            Key: artifactKey,
          }),
        );
        const downloaded = await hashAsyncStreamSha256(obj.Body);
        if (
          downloaded.sizeBytes !== validated.encryptedSizeBytes ||
          downloaded.sha256 !== validated.encryptedSha256
        ) {
          throw new BackupError(
            "BACKUP_CHECKSUM_MISMATCH",
            "S3 downloaded artifact failed SHA-256 verification.",
          );
        }
      }
    } catch (error) {
      throw this.wrapError("verification", error);
    }
  }

  async listBackupRecords(environment: BackupEnvironment): Promise<readonly StoredBackupRecord[]> {
    const envPrefix = this.qualifyKey(`${environment}/`);
    const manifestKeys: string[] = [];
    let continuationToken: string | undefined;

    try {
      do {
        const resp = await this.client.send(
          new ListObjectsV2Command({
            Bucket: this.bucket,
            Prefix: envPrefix,
            ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
          }),
        );
        for (const obj of resp.Contents ?? []) {
          if (obj.Key && obj.Key.endsWith(".manifest.json")) {
            manifestKeys.push(obj.Key);
          }
        }
        continuationToken = resp.IsTruncated ? resp.NextContinuationToken : undefined;
      } while (continuationToken);
    } catch (error) {
      throw this.wrapError("list", error);
    }

    manifestKeys.sort();
    const records: StoredBackupRecord[] = [];
    for (const fullManifestKey of manifestKeys) {
      let rawManifest: unknown = null;
      let artifactExists = false;

      try {
        const resp = await this.client.send(
          new GetObjectCommand({ Bucket: this.bucket, Key: fullManifestKey }),
        );
        rawManifest = JSON.parse(await readStreamToUtf8(resp.Body));
      } catch {
        rawManifest = null;
      }

      if (rawManifest && typeof rawManifest === "object" && !Array.isArray(rawManifest)) {
        const storageKey = (rawManifest as Record<string, unknown>)["storageObjectKey"];
        if (typeof storageKey === "string" && storageKey.trim().length > 0) {
          try {
            await this.client.send(
              new HeadObjectCommand({
                Bucket: this.bucket,
                Key: this.qualifyKey(storageKey),
              }),
            );
            artifactExists = true;
          } catch {
            artifactExists = false;
          }
        }
      }

      records.push({
        manifestObjectKey: this.stripPrefix(fullManifestKey),
        rawManifest,
        artifactExists,
      });
    }

    return records;
  }

  async downloadArtifact(objectKey: string, destinationPath: string): Promise<void> {
    const qualifiedKey = this.qualifyKey(objectKey);
    try {
      const resp = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: qualifiedKey }),
      );
      if (!resp.Body || typeof resp.Body !== "object") {
        throw new BackupError("BACKUP_STORAGE_FAILED", "S3 GetObject returned empty stream.");
      }
      const out = createWriteStream(destinationPath, { mode: 0o600 });
      try {
        for await (const chunk of resp.Body as AsyncIterable<Uint8Array>) {
          const buf = Buffer.from(chunk);
          if (!out.write(buf)) {
            await new Promise<void>((resolve, reject) => {
              out.once("drain", resolve);
              out.once("error", reject);
            });
          }
        }
        out.end();
        await new Promise<void>((resolve, reject) => {
          out.once("finish", resolve);
          out.once("error", reject);
        });
        await chmod(destinationPath, 0o600);
      } catch (writeErr) {
        out.destroy();
        await rm(destinationPath, { force: true }).catch(() => undefined);
        throw writeErr;
      }
    } catch (error) {
      throw this.wrapError("download", error);
    }
  }

  async deleteBackup(manifest: BackupManifest, manifestObjectKey: string): Promise<void> {
    const validated = validateBackupManifest(manifest);
    const artifactKey = this.qualifyKey(validated.storageObjectKey);
    const manifestKey = this.qualifyKey(manifestObjectKey);

    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: artifactKey }));
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: manifestKey }));
    } catch (error) {
      throw this.wrapError("delete", error);
    }
  }
}
