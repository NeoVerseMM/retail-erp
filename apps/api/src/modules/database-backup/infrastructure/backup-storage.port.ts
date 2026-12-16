import type {
  BackupEnvironment,
  BackupManifest,
  BackupStorageTarget,
} from "../domain/backup.types.js";
import type { StoredBackupRecord } from "../domain/retention-planner.js";

export interface BackupStoragePort {
  readonly targetType: BackupStorageTarget;
  readonly locationLabel: string;

  saveBackup(encryptedArtifactPath: string, manifest: BackupManifest): Promise<void>;

  verifyStoredBackup(manifest: BackupManifest): Promise<void>;

  listBackupRecords(environment: BackupEnvironment): Promise<readonly StoredBackupRecord[]>;

  downloadArtifact(objectKey: string, destinationPath: string): Promise<void>;

  deleteBackup(manifest: BackupManifest, manifestObjectKey: string): Promise<void>;
}

export function deriveManifestObjectKey(artifactObjectKey: string): string {
  if (artifactObjectKey.endsWith(".dump.enc")) {
    return `${artifactObjectKey.slice(0, -".dump.enc".length)}.manifest.json`;
  }
  return `${artifactObjectKey}.manifest.json`;
}
