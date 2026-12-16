import { Client } from "pg";
import { redactSensitiveBackupText } from "../../database-backup/domain/backup.types.js";
import type { MigrationAdvisoryLockKey } from "../domain/advisory-lock.key.js";
import { MigrationOrchestrationError } from "../domain/migration.types.js";

export interface HeldAdvisoryLock {
  readonly key: MigrationAdvisoryLockKey;
  release(): Promise<boolean>;
}

export interface AdvisoryLockManagerPort {
  tryAcquire(
    connectionUrl: string,
    key: MigrationAdvisoryLockKey,
  ): Promise<HeldAdvisoryLock | null>;
}

/**
 * Session-scoped PostgreSQL advisory lock manager using `pg_try_advisory_lock(int4, int4)`.
 * Keeps one dedicated lightweight session per held migration lock so lock contention
 * returns immediately without blocking or interfering with application transactions.
 */
export class PgAdvisoryLockManager implements AdvisoryLockManagerPort {
  async tryAcquire(
    connectionUrl: string,
    key: MigrationAdvisoryLockKey,
  ): Promise<HeldAdvisoryLock | null> {
    const client = new Client({ connectionString: connectionUrl });
    // Prevent unhandled Node EventEmitter crashes if the server terminates an idle lock session
    client.on("error", () => undefined);
    try {
      await client.connect();
      const res = await client.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_lock($1::int, $2::int) AS acquired",
        [key.classId, key.objectId],
      );
      const acquired = Boolean(res.rows[0]?.acquired);
      if (!acquired) {
        await client.end().catch(() => undefined);
        return null;
      }

      let released = false;
      return {
        key,
        async release(): Promise<boolean> {
          if (released) {
            return true;
          }
          released = true;
          try {
            const unlockRes = await client.query<{ unlocked: boolean }>(
              "SELECT pg_advisory_unlock($1::int, $2::int) AS unlocked",
              [key.classId, key.objectId],
            );
            return Boolean(unlockRes.rows[0]?.unlocked);
          } finally {
            await client.end().catch(() => undefined);
          }
        },
      };
    } catch (error) {
      await client.end().catch(() => undefined);
      throw new MigrationOrchestrationError(
        "MIGRATION_EXECUTION_FAILED",
        `Failed acquiring PostgreSQL advisory lock (${key.classId}, ${key.objectId}): ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    }
  }
}
