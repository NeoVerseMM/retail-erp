import { randomBytes } from "node:crypto";
import {
  chmod,
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { computeFileSha256 } from "../domain/backup-crypto.js";
import {
  assertSafeStorageObjectKey,
  BackupError,
  type BackupEnvironment,
  type BackupManifest,
  validateBackupManifest,
} from "../domain/backup.types.js";
import type { StoredBackupRecord } from "../domain/retention-planner.js";
import { type BackupStoragePort, deriveManifestObjectKey } from "./backup-storage.port.js";

/**
 * Private local filesystem backup storage adapter with:
 * - Path traversal prevention
 * - Restricted directory/file permissions (0700 / 0600)
 * - Atomic temporary-file write + rename for both artifacts and manifests
 * - Read-back SHA-256 and manifest verification
 */
export class LocalBackupStorageAdapter implements BackupStoragePort {
  readonly targetType = "local" as const;
  readonly locationLabel: string;
  private readonly rootDir: string;

  constructor(rootDir: string) {
    const trimmed = rootDir.trim();
    if (trimmed.length === 0) {
      throw new BackupError("BACKUP_STORAGE_FAILED", "Local backup directory path is required.");
    }
    this.rootDir = resolve(trimmed);
    this.locationLabel = this.rootDir;
  }

  private resolveSafePath(objectKey: string): string {
    const safeKey = assertSafeStorageObjectKey(objectKey);
    const fullPath = resolve(this.rootDir, safeKey);
    const rel = relative(this.rootDir, fullPath);
    if (rel.length === 0 || rel.startsWith("..") || isAbsolute(rel)) {
      throw new BackupError(
        "BACKUP_PATH_TRAVERSAL",
        `Resolved backup path escapes root storage directory for key "${safeKey}".`,
      );
    }
    return fullPath;
  }

  private async atomicWriteBuffer(targetPath: string, content: Buffer): Promise<void> {
    const dir = dirname(targetPath);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const tempPath = `${targetPath}.tmp.${process.pid}.${randomBytes(4).toString("hex")}`;
    try {
      await writeFile(tempPath, content, { mode: 0o600 });
      await chmod(tempPath, 0o600);
      await rename(tempPath, targetPath);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw new BackupError(
        "BACKUP_STORAGE_FAILED",
        `Failed writing local backup file: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async atomicCopyFile(sourcePath: string, targetPath: string): Promise<void> {
    const dir = dirname(targetPath);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const tempPath = `${targetPath}.tmp.${process.pid}.${randomBytes(4).toString("hex")}`;
    try {
      await copyFile(sourcePath, tempPath);
      await chmod(tempPath, 0o600);
      await rename(tempPath, targetPath);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw new BackupError(
        "BACKUP_STORAGE_FAILED",
        `Failed saving local backup artifact: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async saveBackup(encryptedArtifactPath: string, manifest: BackupManifest): Promise<void> {
    const validated = validateBackupManifest(manifest);
    await mkdir(this.rootDir, { recursive: true, mode: 0o700 });
    await chmod(this.rootDir, 0o700).catch(() => undefined);

    const artifactTargetPath = this.resolveSafePath(validated.storageObjectKey);
    const manifestKey = deriveManifestObjectKey(validated.storageObjectKey);
    const manifestTargetPath = this.resolveSafePath(manifestKey);

    await this.atomicCopyFile(encryptedArtifactPath, artifactTargetPath);
    const serializedManifest = Buffer.from(`${JSON.stringify(validated, null, 2)}\n`, "utf8");
    await this.atomicWriteBuffer(manifestTargetPath, serializedManifest);
  }

  async verifyStoredBackup(manifest: BackupManifest): Promise<void> {
    const validated = validateBackupManifest(manifest);
    const artifactPath = this.resolveSafePath(validated.storageObjectKey);
    const manifestKey = deriveManifestObjectKey(validated.storageObjectKey);
    const manifestPath = this.resolveSafePath(manifestKey);

    let artifactInfo: { readonly sha256: string; readonly sizeBytes: number };
    try {
      artifactInfo = await computeFileSha256(artifactPath);
    } catch (error) {
      throw new BackupError(
        "BACKUP_STORAGE_FAILED",
        `Stored local backup artifact is unreadable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    if (artifactInfo.sizeBytes !== validated.encryptedSizeBytes) {
      throw new BackupError(
        "BACKUP_CHECKSUM_MISMATCH",
        `Stored artifact byte size mismatch (expected=${validated.encryptedSizeBytes}, actual=${artifactInfo.sizeBytes}).`,
      );
    }

    if (artifactInfo.sha256 !== validated.encryptedSha256) {
      throw new BackupError(
        "BACKUP_CHECKSUM_MISMATCH",
        `Stored artifact SHA-256 mismatch (expected=${validated.encryptedSha256}, actual=${artifactInfo.sha256}).`,
      );
    }

    let rawManifestText: string;
    try {
      rawManifestText = await readFile(manifestPath, "utf8");
    } catch (error) {
      throw new BackupError(
        "BACKUP_MANIFEST_INVALID",
        `Stored local backup manifest is unreadable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    let parsedManifest: BackupManifest;
    try {
      parsedManifest = validateBackupManifest(JSON.parse(rawManifestText));
    } catch (error) {
      if (error instanceof BackupError) {
        throw error;
      }
      throw new BackupError(
        "BACKUP_MANIFEST_INVALID",
        `Stored local backup manifest JSON is malformed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    if (
      parsedManifest.backupId !== validated.backupId ||
      parsedManifest.encryptedSha256 !== validated.encryptedSha256
    ) {
      throw new BackupError(
        "BACKUP_MANIFEST_INVALID",
        "Stored backup manifest metadata does not match expected backupId/SHA-256.",
      );
    }
  }

  async listBackupRecords(environment: BackupEnvironment): Promise<readonly StoredBackupRecord[]> {
    const envDir = this.resolveSafePath(environment);
    try {
      const envStat = await stat(envDir);
      if (!envStat.isDirectory()) {
        return [];
      }
    } catch {
      return [];
    }

    const manifestPaths: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = resolve(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else if (entry.isFile() && entry.name.endsWith(".manifest.json")) {
          manifestPaths.push(full);
        }
      }
    };

    await walk(envDir);
    manifestPaths.sort();

    const records: StoredBackupRecord[] = [];
    for (const fullManifestPath of manifestPaths) {
      const manifestObjectKey = relative(this.rootDir, fullManifestPath).split("\\").join("/");
      let rawManifest: unknown = null;
      let artifactExists = false;
      let artifactCorrupted = false;

      try {
        rawManifest = JSON.parse(await readFile(fullManifestPath, "utf8"));
      } catch {
        rawManifest = null;
      }

      if (rawManifest && typeof rawManifest === "object" && !Array.isArray(rawManifest)) {
        const keyCandidate = (rawManifest as Record<string, unknown>)["storageObjectKey"];
        const shaCandidate = (rawManifest as Record<string, unknown>)["encryptedSha256"];
        if (typeof keyCandidate === "string" && keyCandidate.trim().length > 0) {
          try {
            const artifactPath = this.resolveSafePath(keyCandidate);
            const info = await computeFileSha256(artifactPath);
            artifactExists = true;
            if (typeof shaCandidate === "string" && info.sha256 !== shaCandidate) {
              artifactCorrupted = true;
            }
          } catch {
            artifactExists = false;
          }
        }
      }

      records.push({
        manifestObjectKey,
        rawManifest,
        artifactExists,
        artifactCorrupted,
      });
    }

    return records;
  }

  async downloadArtifact(objectKey: string, destinationPath: string): Promise<void> {
    const sourcePath = this.resolveSafePath(objectKey);
    await this.atomicCopyFile(sourcePath, destinationPath);
  }

  async deleteBackup(manifest: BackupManifest, manifestObjectKey: string): Promise<void> {
    const validated = validateBackupManifest(manifest);
    const artifactPath = this.resolveSafePath(validated.storageObjectKey);
    const manifestPath = this.resolveSafePath(manifestObjectKey);
    await rm(artifactPath, { force: true });
    await rm(manifestPath, { force: true });
  }
}
