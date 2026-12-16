import { Client } from "pg";
import { validateBackupDbKey } from "../domain/backup-target-guard.js";
import { BackupError, redactSensitiveBackupText } from "../domain/backup.types.js";

export interface DiscoveredBusinessDatabase {
  readonly dbKey: string;
  readonly databaseName: string;
  readonly status: string;
  readonly tenantCount: number;
}

export interface PlatformRegistryDiscoveryPort {
  discoverBusinessDatabases(
    platformBackupConnectionUrl: string,
  ): Promise<readonly DiscoveredBusinessDatabase[]>;
}

/**
 * Discovers all distinct Business DB registrations dynamically from
 * `platform.tenant_databases` in a strictly READ ONLY transaction.
 * Never hardcodes a fixed Business DB list.
 */
export class PgPlatformRegistryDiscovery implements PlatformRegistryDiscoveryPort {
  async discoverBusinessDatabases(
    platformBackupConnectionUrl: string,
  ): Promise<readonly DiscoveredBusinessDatabase[]> {
    const client = new Client({ connectionString: platformBackupConnectionUrl });
    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");
      const result = await client.query<{
        db_key: string;
        database_name: string;
        status: string;
        tenant_count: number;
      }>(`
        SELECT
          db_key,
          database_name,
          status::text AS status,
          count(*)::int AS tenant_count
        FROM platform.tenant_databases
        GROUP BY db_key, database_name, status
        ORDER BY db_key ASC, database_name ASC, status ASC
      `);
      await client.query("COMMIT");

      return result.rows.map((row) => ({
        dbKey: validateBackupDbKey(row.db_key),
        databaseName: row.database_name.trim(),
        status: row.status.trim(),
        tenantCount: row.tenant_count,
      }));
    } catch (error) {
      if (error instanceof BackupError) {
        throw error;
      }
      throw new BackupError(
        "BACKUP_DUMP_FAILED",
        `Failed discovering registered Business databases from platform.tenant_databases: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}
