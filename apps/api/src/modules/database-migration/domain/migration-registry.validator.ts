import { validateMigrationDbKey } from "./migration-target-guard.js";
import {
  MigrationOrchestrationError,
  type ExcludedDatabaseRegistration,
} from "./migration.types.js";

// Only ACTIVE registrations trigger automatic DDL migration by default.
// READ_ONLY is reserved for tenant promotion (`promote-tenant-db.sh`, ADR-0022) and
// incident/DR write-freezes; excluding READ_ONLY-only DBs prevents mid-copy DDL mutations
// (shared DBs with at least one ACTIVE tenant still migrate normally, and backups still cover READ_ONLY).
const ELIGIBLE_DB_STATUSES = new Set(["ACTIVE"]);
const ELIGIBLE_TENANT_STATUSES = new Set(["ACTIVE", "TRIAL", "PAST_DUE"]);
const SAFE_DB_NAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;

export interface RawRegistryTenantDatabaseRow {
  readonly dbKey: string;
  readonly databaseName: string;
  readonly dbStatus: string;
  readonly tenantStatus: string;
  readonly isArchivedWorkspace: boolean;
  readonly tenantCount: number;
}

export interface EligibleBusinessDatabaseTarget {
  readonly dbKey: string;
  readonly databaseName: string;
  readonly activeTenantCount: number;
  readonly statuses: readonly string[];
}

export interface RegistryDiscoveryEvaluation {
  readonly totalDistinctDbKeys: number;
  readonly eligibleTargets: readonly EligibleBusinessDatabaseTarget[];
  readonly excludedRegistrations: readonly ExcludedDatabaseRegistration[];
}

/**
 * Evaluates rows read from `platform.tenant_databases JOIN platform.tenants`:
 * - Validates every `db_key` and `database_name`
 * - Rejects conflicting mappings where one `db_key` points to multiple physical database names
 * - Rejects duplicate aliases where two distinct `db_key`s point to the same physical database name
 * - Excludes disabled (`SUSPENDED`, `PROVISIONING`) or archived-only registrations transparently
 */
export function evaluateRegistryBusinessDatabases(
  rows: readonly RawRegistryTenantDatabaseRow[],
): RegistryDiscoveryEvaluation {
  interface MutableGroup {
    readonly dbKey: string;
    readonly databaseNames: Set<string>;
    readonly eligibleStatuses: Set<string>;
    readonly excludedReasons: Set<string>;
    eligibleTenantCount: number;
  }

  const byKey = new Map<string, MutableGroup>();

  for (const row of rows) {
    const dbKey = validateMigrationDbKey(row.dbKey);
    const databaseName = row.databaseName.trim();
    if (!SAFE_DB_NAME_REGEX.test(databaseName)) {
      throw new MigrationOrchestrationError(
        "MIGRATION_REGISTRY_CONFLICT",
        `Invalid database_name "${row.databaseName}" registered for db_key "${dbKey}".`,
      );
    }

    const group = byKey.get(dbKey) ?? {
      dbKey,
      databaseNames: new Set<string>(),
      eligibleStatuses: new Set<string>(),
      excludedReasons: new Set<string>(),
      eligibleTenantCount: 0,
    };
    group.databaseNames.add(databaseName);

    const dbStatus = row.dbStatus.trim().toUpperCase();
    const tenantStatus = row.tenantStatus.trim().toUpperCase();

    if (
      ELIGIBLE_DB_STATUSES.has(dbStatus) &&
      !row.isArchivedWorkspace &&
      ELIGIBLE_TENANT_STATUSES.has(tenantStatus)
    ) {
      group.eligibleStatuses.add(dbStatus);
      group.eligibleTenantCount += row.tenantCount;
    } else {
      const reasonParts: string[] = [];
      if (!ELIGIBLE_DB_STATUSES.has(dbStatus)) {
        reasonParts.push(`db_status=${dbStatus}`);
      }
      if (row.isArchivedWorkspace) {
        reasonParts.push("archived_workspace=true");
      }
      if (!ELIGIBLE_TENANT_STATUSES.has(tenantStatus)) {
        reasonParts.push(`tenant_status=${tenantStatus}`);
      }
      group.excludedReasons.add(reasonParts.join(", "));
    }

    byKey.set(dbKey, group);
  }

  // Detect conflicting db_key -> multiple database_names AND duplicate database_name -> multiple db_keys
  const dbNameOwnerByLower = new Map<string, string>();
  const eligibleTargets: EligibleBusinessDatabaseTarget[] = [];
  const excludedRegistrations: ExcludedDatabaseRegistration[] = [];

  for (const dbKey of [...byKey.keys()].sort((a, b) => a.localeCompare(b))) {
    const group = byKey.get(dbKey)!;
    const dbNames = [...group.databaseNames].sort();
    if (dbNames.length > 1) {
      throw new MigrationOrchestrationError(
        "MIGRATION_REGISTRY_CONFLICT",
        `Conflicting registry mapping for db_key "${dbKey}": maps to multiple database names [${dbNames.join(", ")}].`,
      );
    }

    const databaseName = dbNames[0]!;
    const dbNameLower = databaseName.toLowerCase();
    const existingOwner = dbNameOwnerByLower.get(dbNameLower);
    if (existingOwner && existingOwner !== dbKey) {
      throw new MigrationOrchestrationError(
        "MIGRATION_REGISTRY_CONFLICT",
        `Duplicate physical database registration: "${databaseName}" is claimed by multiple db_keys ("${existingOwner}" and "${dbKey}").`,
      );
    }
    dbNameOwnerByLower.set(dbNameLower, dbKey);

    if (group.eligibleTenantCount > 0 && group.eligibleStatuses.size > 0) {
      eligibleTargets.push({
        dbKey,
        databaseName,
        activeTenantCount: group.eligibleTenantCount,
        statuses: [...group.eligibleStatuses].sort(),
      });
    } else {
      excludedRegistrations.push({
        dbKey,
        databaseName,
        reason: [...group.excludedReasons].sort().join("; ") || "ineligible",
      });
    }
  }

  return {
    totalDistinctDbKeys: byKey.size,
    eligibleTargets,
    excludedRegistrations,
  };
}
