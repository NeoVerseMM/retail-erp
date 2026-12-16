import { Client } from "pg";
import { redactSensitiveBackupText } from "../../database-backup/domain/backup.types.js";
import type { RawRegistryTenantDatabaseRow } from "../domain/migration-registry.validator.js";
import { MigrationOrchestrationError } from "../domain/migration.types.js";

export interface MigrationRegistryReaderPort {
  readTenantDatabaseRegistrations(
    platformDirectUrl: string,
  ): Promise<readonly RawRegistryTenantDatabaseRow[]>;
}

/**
 * Queries `platform.tenant_databases JOIN platform.tenants` inside a strictly
 * READ ONLY transaction to discover all registered Business DB aliases and their eligibility.
 */
export class PgMigrationRegistryReader implements MigrationRegistryReaderPort {
  async readTenantDatabaseRegistrations(
    platformDirectUrl: string,
  ): Promise<readonly RawRegistryTenantDatabaseRow[]> {
    const client = new Client({ connectionString: platformDirectUrl });
    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");
      const tableCheck = await client.query<{
        has_registry: boolean;
        has_migrations: boolean;
      }>(`
        SELECT
          to_regclass('platform.tenant_databases') IS NOT NULL AS has_registry,
          to_regclass('public._prisma_migrations') IS NOT NULL AS has_migrations
      `);
      const hasRegistry = Boolean(tableCheck.rows[0]?.has_registry);
      const hasMigrations = Boolean(tableCheck.rows[0]?.has_migrations);
      if (!hasRegistry) {
        await client.query("COMMIT");
        if (!hasMigrations) {
          // Fresh uninitialized Platform DB before initial migrations have been applied.
          return [];
        }
        throw new MigrationOrchestrationError(
          "MIGRATION_EXECUTION_FAILED",
          "Platform database has migration history but is missing platform.tenant_databases.",
        );
      }

      const result = await client.query<{
        db_key: string;
        database_name: string;
        db_status: string;
        tenant_status: string;
        is_archived_workspace: boolean;
        tenant_count: number;
      }>(`
        SELECT
          td.db_key,
          td.database_name,
          td.status::text AS db_status,
          t.status::text AS tenant_status,
          t.is_archived_workspace,
          count(*)::int AS tenant_count
        FROM platform.tenant_databases td
        JOIN platform.tenants t ON t.id = td.tenant_id
        GROUP BY td.db_key, td.database_name, td.status, t.status, t.is_archived_workspace
        ORDER BY td.db_key ASC, td.database_name ASC
      `);
      await client.query("COMMIT");

      return result.rows.map((row) => ({
        dbKey: row.db_key,
        databaseName: row.database_name,
        dbStatus: row.db_status,
        tenantStatus: row.tenant_status,
        isArchivedWorkspace: row.is_archived_workspace,
        tenantCount: row.tenant_count,
      }));
    } catch (error) {
      if (error instanceof MigrationOrchestrationError) {
        throw error;
      }
      throw new MigrationOrchestrationError(
        "MIGRATION_EXECUTION_FAILED",
        `Failed reading registered Business databases from platform.tenant_databases: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}
