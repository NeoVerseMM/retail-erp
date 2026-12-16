import { createHash } from "node:crypto";
import type { MigrationDatabaseDomain } from "./migration.types.js";

/**
 * Distinct 32-bit advisory lock namespace ("DSMG" = 0x44534D47 = 1146310023)
 * guaranteed never to collide with Prisma Migrate's internal lock (72707369)
 * or application-level transactions.
 */
export const MIGRATION_ADVISORY_LOCK_CLASS_ID = 0x44534d47;

export interface MigrationAdvisoryLockKey {
  readonly classId: number;
  readonly objectId: number;
  readonly label: string;
}

/**
 * Derives a deterministic PostgreSQL two-int32 advisory lock key `(classId, objectId)`
 * for a specific migration target database.
 */
export function computeMigrationAdvisoryLockKey(
  domain: MigrationDatabaseDomain,
  dbKey: string,
  databaseName: string,
): MigrationAdvisoryLockKey {
  const normalizedLabel = `duwunstar:migration:${domain}:${dbKey.trim().toLowerCase()}:${databaseName.trim().toLowerCase()}`;
  const digest = createHash("sha256").update(normalizedLabel, "utf8").digest();
  // Read signed 32-bit integer matching PostgreSQL `integer` (int4) range
  const objectId = digest.readInt32BE(0);
  return {
    classId: MIGRATION_ADVISORY_LOCK_CLASS_ID,
    objectId,
    label: normalizedLabel,
  };
}
