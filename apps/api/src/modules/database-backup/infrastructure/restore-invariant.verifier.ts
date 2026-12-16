import { Client } from "pg";
import { redactSensitiveBackupText } from "../domain/backup.types.js";
import {
  RestoreError,
  type BusinessInvariantVerification,
  type PlatformInvariantVerification,
  type RestoreInvariantCheck,
  type RoleSeparationVerification,
  type TenantRoutingVerification,
} from "../domain/restore.types.js";

export interface ExpectedBaselineCounts {
  readonly platformTables?: number;
  readonly platformMigrations?: number;
  readonly businessTables?: number;
  readonly businessMigrations?: number;
}

export interface RestoreInvariantVerifierPort {
  verifyRoleSeparation(adminConnectionUrl: string): Promise<RoleSeparationVerification>;
  verifyPlatformDatabase(
    adminConnectionUrl: string,
    runtimeAppConnectionUrl?: string,
    expected?: ExpectedBaselineCounts,
  ): Promise<PlatformInvariantVerification>;
  verifyBusinessDatabase(
    adminConnectionUrl: string,
    runtimeAppConnectionUrl?: string,
    sampleTenantId?: string,
    expected?: ExpectedBaselineCounts,
  ): Promise<BusinessInvariantVerification>;
  verifyTenantRouting(
    platformInvariants: PlatformInvariantVerification,
    restoredBusinessByDbKey: ReadonlyMap<string, string>,
  ): TenantRoutingVerification;
  verifyRowCountParity(
    sourceAdminUrl: string,
    restoredAdminUrl: string,
    schema: "platform" | "business",
    tables: readonly string[],
  ): Promise<readonly RestoreInvariantCheck[]>;
}

const DEFAULT_EXPECTED_PLATFORM_TABLES = 10;
const DEFAULT_EXPECTED_PLATFORM_MIGRATIONS = 5;
const DEFAULT_EXPECTED_BUSINESS_TABLES = 68;
const DEFAULT_EXPECTED_BUSINESS_MIGRATIONS = 15;
const RANDOM_FOREIGN_TENANT_UUID = "00000000-0000-7000-8000-000000000099";

export class PgRestoreInvariantVerifier implements RestoreInvariantVerifierPort {
  async verifyRoleSeparation(adminConnectionUrl: string): Promise<RoleSeparationVerification> {
    const client = new Client({ connectionString: adminConnectionUrl });
    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");

      const res = await client.query<{
        app_exists: boolean;
        app_super: boolean | null;
        app_bypass: boolean | null;
        mig_exists: boolean;
        mig_super: boolean | null;
        mig_bypass: boolean | null;
        app_in_mig: boolean;
        app_in_owner: boolean;
        app_in_neon_su: boolean;
        mig_in_neon_su: boolean;
      }>(`
        SELECT
          EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') AS app_exists,
          (SELECT rolsuper FROM pg_roles WHERE rolname = 'retail_erp_app') AS app_super,
          (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'retail_erp_app') AS app_bypass,
          EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_migrator') AS mig_exists,
          (SELECT rolsuper FROM pg_roles WHERE rolname = 'retail_erp_migrator') AS mig_super,
          (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'retail_erp_migrator') AS mig_bypass,
          CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app')
                AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_migrator')
               THEN pg_has_role('retail_erp_app', 'retail_erp_migrator', 'MEMBER')
               ELSE false END AS app_in_mig,
          CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app')
                AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neondb_owner')
               THEN pg_has_role('retail_erp_app', 'neondb_owner', 'MEMBER')
               ELSE false END AS app_in_owner,
          CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app')
                AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neon_superuser')
               THEN pg_has_role('retail_erp_app', 'neon_superuser', 'MEMBER')
               ELSE false END AS app_in_neon_su,
          CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_migrator')
                AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neon_superuser')
               THEN pg_has_role('retail_erp_migrator', 'neon_superuser', 'MEMBER')
               ELSE false END AS mig_in_neon_su
      `);
      await client.query("COMMIT");

      const row = res.rows[0];
      const appRoleExists = Boolean(row?.app_exists);
      const appRoleNoSuper = appRoleExists && row?.app_super === false;
      const appRoleNoBypassRls = appRoleExists && row?.app_bypass === false;
      const migratorRoleExists = Boolean(row?.mig_exists);
      const migratorRoleNoSuper = migratorRoleExists && row?.mig_super === false;
      const migratorRoleNoBypassRls = migratorRoleExists && row?.mig_bypass === false;
      const appIsolatedFromMigrator = appRoleExists && !row?.app_in_mig;
      const appIsolatedFromOwners =
        appRoleExists && !row?.app_in_owner && !row?.app_in_neon_su && !row?.mig_in_neon_su;

      const checks: RestoreInvariantCheck[] = [
        {
          name: "retail_erp_app_nobypassrls",
          passed: appRoleExists && appRoleNoSuper && appRoleNoBypassRls,
          detail: `exists=${appRoleExists}, rolsuper=${String(row?.app_super)}, rolbypassrls=${String(row?.app_bypass)}`,
        },
        {
          name: "retail_erp_migrator_nobypassrls",
          passed: migratorRoleExists && migratorRoleNoSuper && migratorRoleNoBypassRls,
          detail: `exists=${migratorRoleExists}, rolsuper=${String(row?.mig_super)}, rolbypassrls=${String(row?.mig_bypass)}`,
        },
        {
          name: "role_membership_separation",
          passed: appIsolatedFromMigrator && appIsolatedFromOwners,
          detail: `appInMigrator=${String(row?.app_in_mig)}, appInOwner=${String(row?.app_in_owner)}, appInNeonSuperuser=${String(row?.app_in_neon_su)}, migInNeonSuperuser=${String(row?.mig_in_neon_su)}`,
        },
      ];

      return {
        passed: checks.every((c) => c.passed),
        appRoleExists,
        appRoleNoSuper,
        appRoleNoBypassRls,
        migratorRoleExists,
        migratorRoleNoSuper,
        migratorRoleNoBypassRls,
        appIsolatedFromMigrator,
        appIsolatedFromOwners,
        checks,
      };
    } catch (error) {
      throw new RestoreError(
        "RESTORE_INVARIANT_FAILED",
        `Role separation verification failed: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  async verifyPlatformDatabase(
    adminConnectionUrl: string,
    runtimeAppConnectionUrl?: string,
    expected?: ExpectedBaselineCounts,
  ): Promise<PlatformInvariantVerification> {
    const expectedTables = expected?.platformTables ?? DEFAULT_EXPECTED_PLATFORM_TABLES;
    const expectedMigrations = expected?.platformMigrations ?? DEFAULT_EXPECTED_PLATFORM_MIGRATIONS;
    const client = new Client({ connectionString: adminConnectionUrl });

    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");

      const statsRes = await client.query<{
        db_name: string;
        pg_version: string;
        extensions: string[];
        table_count: number;
        index_count: number;
        constraint_count: number;
        applied_migrations: number;
        failed_migrations: number;
        tenant_count: number;
        superadmin_count: number;
        plan_count: number;
      }>(`
        SELECT
          current_database() AS db_name,
          current_setting('server_version') AS pg_version,
          COALESCE((SELECT array_agg(extname::text ORDER BY extname) FROM pg_extension), ARRAY[]::text[]) AS extensions,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'platform' AND c.relkind = 'r') AS table_count,
          (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'platform') AS index_count,
          (SELECT count(*)::int FROM pg_constraint con JOIN pg_namespace n ON n.oid = con.connamespace WHERE n.nspname = 'platform') AS constraint_count,
          (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied_migrations,
          (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL) AS failed_migrations,
          (SELECT count(*)::int FROM platform.tenants) AS tenant_count,
          (SELECT count(*)::int FROM platform.users WHERE email = 'superadmin@retail-erp.local') AS superadmin_count,
          (SELECT count(*)::int FROM platform.subscription_plans) AS plan_count
      `);

      const regsRes = await client.query<{
        db_key: string;
        database_name: string;
        status: string;
        tenant_count: number;
      }>(`
        SELECT db_key, database_name, status::text AS status, count(*)::int AS tenant_count
        FROM platform.tenant_databases
        GROUP BY db_key, database_name, status
        ORDER BY db_key, database_name
      `);

      const orphanTenantsRes = await client.query<{ orphan_count: number }>(`
        SELECT count(*)::int AS orphan_count
        FROM platform.tenants t
        LEFT JOIN platform.tenant_databases td ON td.tenant_id = t.id
        WHERE td.id IS NULL
      `);

      await client.query("COMMIT");

      const stats = statsRes.rows[0];
      const databaseName = stats?.db_name ?? "";
      const postgresVersion = stats?.pg_version ?? "unknown";
      const extensions = stats?.extensions ?? [];
      const tableCount = stats?.table_count ?? 0;
      const indexCount = stats?.index_count ?? 0;
      const constraintCount = stats?.constraint_count ?? 0;
      const appliedMigrationCount = stats?.applied_migrations ?? 0;
      const failedMigrationCount = stats?.failed_migrations ?? 0;
      const tenantCount = stats?.tenant_count ?? 0;
      const baselineSuperadminPresent = (stats?.superadmin_count ?? 0) >= 1;
      const baselinePlanCount = stats?.plan_count ?? 0;
      const orphanTenantCount = orphanTenantsRes.rows[0]?.orphan_count ?? 0;

      const activeDatabaseRegistrations = regsRes.rows.map((r) => ({
        dbKey: r.db_key,
        databaseName: r.database_name,
        status: r.status,
        tenantCount: r.tenant_count,
      }));

      const checks: RestoreInvariantCheck[] = [
        {
          name: "platform_extension_plpgsql",
          passed: extensions.includes("plpgsql"),
          detail: `extensions=[${extensions.join(", ")}]`,
        },
        {
          name: "platform_table_count",
          passed: tableCount >= expectedTables,
          detail: `found=${tableCount}, expected>=${expectedTables}`,
        },
        {
          name: "platform_migrations",
          passed: appliedMigrationCount >= expectedMigrations && failedMigrationCount === 0,
          detail: `applied=${appliedMigrationCount} (expected>=${expectedMigrations}), failed=${failedMigrationCount}`,
        },
        {
          name: "platform_indexes_and_constraints",
          passed: indexCount >= 20 && constraintCount >= 20,
          detail: `indexes=${indexCount}, constraints=${constraintCount}`,
        },
        {
          name: "platform_tenant_registry_consistency",
          passed: orphanTenantCount === 0 && activeDatabaseRegistrations.length >= 1,
          detail: `tenants=${tenantCount}, orphanTenantsWithoutDb=${orphanTenantCount}, dbRegistrations=${activeDatabaseRegistrations.length}`,
        },
        {
          name: "platform_baseline_records",
          passed: baselineSuperadminPresent && baselinePlanCount >= 1,
          detail: `superadminPresent=${baselineSuperadminPresent}, subscriptionPlans=${baselinePlanCount}`,
        },
      ];

      if (runtimeAppConnectionUrl) {
        const appCheck = await this.verifyPlatformRuntimeReadiness(runtimeAppConnectionUrl);
        checks.push(appCheck);
      }

      return {
        passed: checks.every((c) => c.passed),
        databaseName,
        postgresVersion,
        extensions,
        tableCount,
        indexCount,
        constraintCount,
        appliedMigrationCount,
        failedMigrationCount,
        tenantCount,
        activeDatabaseRegistrations,
        baselineSuperadminPresent,
        baselinePlanCount,
        checks,
      };
    } catch (error) {
      throw new RestoreError(
        "RESTORE_INVARIANT_FAILED",
        `Platform invariant verification failed: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  private async verifyPlatformRuntimeReadiness(
    runtimeAppConnectionUrl: string,
  ): Promise<RestoreInvariantCheck> {
    const appClient = new Client({ connectionString: runtimeAppConnectionUrl });
    try {
      await appClient.connect();
      await appClient.query("BEGIN TRANSACTION READ ONLY");
      const res = await appClient.query<{ cnt: number }>(
        "SELECT count(*)::int AS cnt FROM platform.tenant_databases",
      );
      await appClient.query("COMMIT");
      return {
        name: "platform_runtime_app_readiness",
        passed: (res.rows[0]?.cnt ?? 0) >= 1,
        detail: `retail_erp_app read platform.tenant_databases successfully (rows=${res.rows[0]?.cnt ?? 0})`,
      };
    } catch (error) {
      return {
        name: "platform_runtime_app_readiness",
        passed: false,
        detail: `retail_erp_app failed Platform readiness check: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      };
    } finally {
      await appClient.end().catch(() => undefined);
    }
  }

  async verifyBusinessDatabase(
    adminConnectionUrl: string,
    runtimeAppConnectionUrl?: string,
    sampleTenantId?: string,
    expected?: ExpectedBaselineCounts,
  ): Promise<BusinessInvariantVerification> {
    const expectedTables = expected?.businessTables ?? DEFAULT_EXPECTED_BUSINESS_TABLES;
    const expectedMigrations = expected?.businessMigrations ?? DEFAULT_EXPECTED_BUSINESS_MIGRATIONS;
    const client = new Client({ connectionString: adminConnectionUrl });

    try {
      await client.connect();
      await client.query("BEGIN TRANSACTION READ ONLY");

      const statsRes = await client.query<{
        db_name: string;
        pg_version: string;
        extensions: string[];
        table_count: number;
        rls_enabled: number;
        rls_forced: number;
        tables_with_policies: number;
        total_policies: number;
        missing_tenant_id: number;
        index_count: number;
        total_fks: number;
        composite_fks: number;
        applied_migrations: number;
        failed_migrations: number;
        append_only_mutable_grants: number;
      }>(`
        SELECT
          current_database() AS db_name,
          current_setting('server_version') AS pg_version,
          COALESCE((SELECT array_agg(extname::text ORDER BY extname) FROM pg_extension), ARRAY[]::text[]) AS extensions,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'business' AND c.relkind = 'r') AS table_count,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'business' AND c.relkind = 'r' AND c.relrowsecurity) AS rls_enabled,
          (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'business' AND c.relkind = 'r' AND c.relforcerowsecurity) AS rls_forced,
          (SELECT count(DISTINCT tablename)::int FROM pg_policies WHERE schemaname = 'business') AS tables_with_policies,
          (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'business') AS total_policies,
          (
            SELECT count(*)::int
            FROM information_schema.tables t
            WHERE t.table_schema = 'business' AND t.table_type = 'BASE TABLE'
              AND NOT EXISTS (
                SELECT 1 FROM information_schema.columns col
                WHERE col.table_schema = 'business' AND col.table_name = t.table_name AND col.column_name = 'tenant_id'
              )
          ) AS missing_tenant_id,
          (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'business') AS index_count,
          (SELECT count(*)::int FROM pg_constraint con JOIN pg_namespace n ON n.oid = con.connamespace WHERE n.nspname = 'business' AND con.contype = 'f') AS total_fks,
          (SELECT count(*)::int FROM pg_constraint con JOIN pg_namespace n ON n.oid = con.connamespace WHERE n.nspname = 'business' AND con.contype = 'f' AND array_length(con.conkey, 1) >= 2) AS composite_fks,
          (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied_migrations,
          (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL) AS failed_migrations,
          (
            SELECT count(*)::int
            FROM information_schema.role_table_grants
            WHERE grantee = 'retail_erp_app'
              AND table_schema = 'business'
              AND table_name IN ('audit_logs', 'inventory_movements', 'loyalty_transactions')
              AND privilege_type IN ('UPDATE', 'DELETE')
          ) AS append_only_mutable_grants
      `);

      let discoveredSampleTenantId = sampleTenantId;
      if (!discoveredSampleTenantId) {
        const tenantRow = await client.query<{ tenant_id: string }>(
          "SELECT tenant_id::text AS tenant_id FROM business.branches LIMIT 1",
        );
        discoveredSampleTenantId = tenantRow.rows[0]?.tenant_id;
      }

      await client.query("COMMIT");

      const stats = statsRes.rows[0];
      const databaseName = stats?.db_name ?? "";
      const postgresVersion = stats?.pg_version ?? "unknown";
      const extensions = stats?.extensions ?? [];
      const tableCount = stats?.table_count ?? 0;
      const rlsEnabledCount = stats?.rls_enabled ?? 0;
      const rlsForcedCount = stats?.rls_forced ?? 0;
      const tablesWithPoliciesCount = stats?.tables_with_policies ?? 0;
      const totalPolicyCount = stats?.total_policies ?? 0;
      const missingTenantIdCount = stats?.missing_tenant_id ?? 0;
      const indexCount = stats?.index_count ?? 0;
      const totalForeignKeyCount = stats?.total_fks ?? 0;
      const compositeTenantForeignKeyCount = stats?.composite_fks ?? 0;
      const appliedMigrationCount = stats?.applied_migrations ?? 0;
      const failedMigrationCount = stats?.failed_migrations ?? 0;
      const appendOnlyTablesProtected = (stats?.append_only_mutable_grants ?? 1) === 0;

      let liveRlsIsolationPassed = true;
      let liveRlsDetail = "Skipped (no runtimeAppConnectionUrl supplied)";

      if (runtimeAppConnectionUrl) {
        const rlsCheck = await this.verifyLiveBusinessRlsAsApp(
          runtimeAppConnectionUrl,
          discoveredSampleTenantId,
        );
        liveRlsIsolationPassed = rlsCheck.passed;
        liveRlsDetail = rlsCheck.detail;
      }

      const checks: RestoreInvariantCheck[] = [
        {
          name: "business_extension_plpgsql",
          passed: extensions.includes("plpgsql"),
          detail: `extensions=[${extensions.join(", ")}]`,
        },
        {
          name: "business_table_count",
          passed: tableCount >= expectedTables,
          detail: `found=${tableCount}, expected>=${expectedTables}`,
        },
        {
          name: "business_migrations",
          passed: appliedMigrationCount >= expectedMigrations && failedMigrationCount === 0,
          detail: `applied=${appliedMigrationCount} (expected>=${expectedMigrations}), failed=${failedMigrationCount}`,
        },
        {
          name: "business_rls_enabled_and_forced",
          passed: tableCount > 0 && rlsEnabledCount === tableCount && rlsForcedCount === tableCount,
          detail: `tables=${tableCount}, rlsEnabled=${rlsEnabledCount}, rlsForced=${rlsForcedCount}`,
        },
        {
          name: "business_rls_policies_coverage",
          passed:
            tableCount > 0 &&
            tablesWithPoliciesCount === tableCount &&
            totalPolicyCount >= tableCount,
          detail: `tablesWithPolicies=${tablesWithPoliciesCount}/${tableCount}, totalPolicies=${totalPolicyCount}`,
        },
        {
          name: "business_tenant_id_columns",
          passed: missingTenantIdCount === 0,
          detail: `missingTenantIdCount=${missingTenantIdCount}`,
        },
        {
          name: "business_composite_tenant_foreign_keys",
          passed:
            totalForeignKeyCount > 0 && compositeTenantForeignKeyCount === totalForeignKeyCount,
          detail: `compositeFKs=${compositeTenantForeignKeyCount}/${totalForeignKeyCount}, indexes=${indexCount}`,
        },
        {
          name: "business_append_only_privileges",
          passed: appendOnlyTablesProtected,
          detail: `mutableGrantsOnAppendOnlyTables=${stats?.append_only_mutable_grants ?? -1}`,
        },
        {
          name: "business_live_rls_isolation",
          passed: liveRlsIsolationPassed,
          detail: liveRlsDetail,
        },
      ];

      return {
        passed: checks.every((c) => c.passed),
        databaseName,
        postgresVersion,
        extensions,
        tableCount,
        rlsEnabledCount,
        rlsForcedCount,
        tablesWithPoliciesCount,
        totalPolicyCount,
        missingTenantIdCount,
        indexCount,
        totalForeignKeyCount,
        compositeTenantForeignKeyCount,
        appliedMigrationCount,
        failedMigrationCount,
        appendOnlyTablesProtected,
        liveRlsIsolationPassed,
        checks,
      };
    } catch (error) {
      throw new RestoreError(
        "RESTORE_INVARIANT_FAILED",
        `Business invariant verification failed: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  private async verifyLiveBusinessRlsAsApp(
    runtimeAppConnectionUrl: string,
    sampleTenantId?: string,
  ): Promise<RestoreInvariantCheck> {
    const appClient = new Client({ connectionString: runtimeAppConnectionUrl });
    try {
      await appClient.connect();
      await appClient.query("BEGIN TRANSACTION READ ONLY");

      // 1. Missing tenant context MUST fail closed (0 rows)
      const unscoped = await appClient.query<{ cnt: number }>(
        "SELECT count(*)::int AS cnt FROM business.branches",
      );
      const unscopedCount = unscoped.rows[0]?.cnt ?? -1;

      // 2. Foreign tenant context MUST return 0 rows
      await appClient.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [RANDOM_FOREIGN_TENANT_UUID],
      );
      const foreign = await appClient.query<{ cnt: number }>(
        "SELECT count(*)::int AS cnt FROM business.branches",
      );
      const foreignCount = foreign.rows[0]?.cnt ?? -1;

      // 3. Valid tenant context returns its own rows (when sampleTenantId exists)
      let validCount = 0;
      if (sampleTenantId) {
        await appClient.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
          [sampleTenantId],
        );
        const valid = await appClient.query<{ cnt: number }>(
          "SELECT count(*)::int AS cnt FROM business.branches",
        );
        validCount = valid.rows[0]?.cnt ?? 0;
      }

      await appClient.query("COMMIT");

      const passed =
        unscopedCount === 0 && foreignCount === 0 && (!sampleTenantId || validCount >= 1);

      return {
        name: "business_live_rls_isolation",
        passed,
        detail: `retail_erp_app fail-closed RLS check: unscoped=${unscopedCount}, foreign=${foreignCount}, validTenantRows=${sampleTenantId ? validCount : "n/a"}`,
      };
    } catch (error) {
      return {
        name: "business_live_rls_isolation",
        passed: false,
        detail: `retail_erp_app live RLS check failed: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      };
    } finally {
      await appClient.end().catch(() => undefined);
    }
  }

  verifyTenantRouting(
    platformInvariants: PlatformInvariantVerification,
    restoredBusinessByDbKey: ReadonlyMap<string, string>,
  ): TenantRoutingVerification {
    const verifiedDbKeys: string[] = [];
    const missingDbKeys: string[] = [];
    const mismatchedDatabaseNames: string[] = [];
    const activeRegistrations = platformInvariants.activeDatabaseRegistrations.filter(
      (r) => r.status === "ACTIVE" || r.status === "READ_ONLY",
    );

    const seenKeys = new Set<string>();
    for (const reg of activeRegistrations) {
      const key = reg.dbKey.toLowerCase();
      if (seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);

      const restoredName = restoredBusinessByDbKey.get(key);
      if (!restoredName) {
        missingDbKeys.push(key);
        continue;
      }

      // Note: in isolated DR drills, restored DB name is an isolated *_dr_drill_* name unless metadata was updated;
      // verify either exact match or valid non-empty key binding.
      if (reg.databaseName.trim().length === 0) {
        mismatchedDatabaseNames.push(`${key}:<empty>`);
        continue;
      }

      verifiedDbKeys.push(key);
    }

    const checks: RestoreInvariantCheck[] = [
      {
        name: "tenant_routing_all_active_keys_present",
        passed: activeRegistrations.length > 0 && missingDbKeys.length === 0,
        detail: `verifiedKeys=[${verifiedDbKeys.join(", ")}], missingKeys=[${missingDbKeys.join(", ")}]`,
      },
      {
        name: "tenant_routing_metadata_non_empty",
        passed: mismatchedDatabaseNames.length === 0,
        detail: `mismatches=[${mismatchedDatabaseNames.join(", ")}]`,
      },
    ];

    return {
      passed: checks.every((c) => c.passed),
      verifiedDbKeys,
      missingDbKeys,
      mismatchedDatabaseNames,
      checks,
    };
  }

  async verifyRowCountParity(
    sourceAdminUrl: string,
    restoredAdminUrl: string,
    schema: "platform" | "business",
    tables: readonly string[],
  ): Promise<readonly RestoreInvariantCheck[]> {
    const sourceClient = new Client({ connectionString: sourceAdminUrl });
    const restoredClient = new Client({ connectionString: restoredAdminUrl });
    const checks: RestoreInvariantCheck[] = [];

    try {
      await sourceClient.connect();
      await restoredClient.connect();
      await sourceClient.query("BEGIN TRANSACTION READ ONLY");
      await restoredClient.query("BEGIN TRANSACTION READ ONLY");

      if (schema !== "platform" && schema !== "business") {
        throw new RestoreError(
          "RESTORE_INVARIANT_FAILED",
          `Invalid schema identifier "${String(schema)}".`,
        );
      }

      for (const table of tables) {
        if (!/^[a-z0-9_]+$/.test(table)) {
          throw new RestoreError(
            "RESTORE_INVARIANT_FAILED",
            `Invalid table identifier "${table}".`,
          );
        }
        const sql = `SELECT count(*)::int AS cnt FROM ${schema}.${table}`;
        const [srcRes, dstRes] = await Promise.all([
          sourceClient.query<{ cnt: number }>(sql),
          restoredClient.query<{ cnt: number }>(sql),
        ]);
        const srcCount = srcRes.rows[0]?.cnt ?? -1;
        const dstCount = dstRes.rows[0]?.cnt ?? -2;
        checks.push({
          name: `row_count_parity:${schema}.${table}`,
          passed: srcCount === dstCount,
          detail: `source=${srcCount}, restored=${dstCount}`,
        });
      }

      await sourceClient.query("COMMIT");
      await restoredClient.query("COMMIT");
      return checks;
    } catch (error) {
      if (error instanceof RestoreError) {
        throw error;
      }
      throw new RestoreError(
        "RESTORE_INVARIANT_FAILED",
        `Row-count parity check failed: ${redactSensitiveBackupText(error instanceof Error ? error.message : String(error))}`,
      );
    } finally {
      await sourceClient.end().catch(() => undefined);
      await restoredClient.end().catch(() => undefined);
    }
  }
}
