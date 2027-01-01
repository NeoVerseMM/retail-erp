import type { QueryClient } from "@tanstack/react-query";

export const NO_TENANT_QUERY_SCOPE = "no-tenant" as const;

export function resolveTenantQueryScope(tenantId?: string | null): string {
  const trimmed = tenantId?.trim();
  return trimmed ? trimmed : NO_TENANT_QUERY_SCOPE;
}

/**
 * Cancels every in-flight query and clears the client query/mutation caches so
 * resolving requests from a previous tenant or staff session cannot populate
 * unscoped or newly mounted cache entries.
 */
export function resetClientQueryCache(queryClient: QueryClient): void {
  void queryClient.cancelQueries();
  queryClient.clear();
}

/**
 * Structured TanStack Query keys for shop branch queries.
 * Separating `list` (paginated `{ data, meta }` envelope) from `options`
 * (unwrapped `BranchItemDto[]`) prevents cache-shape collisions across pages
 * while allowing `BRANCH_QUERY_KEYS.all` to invalidate both prefixes together.
 */
export const BRANCH_QUERY_KEYS = {
  all: ["branches"] as const,
  list: ["branches", "list"] as const,
  options: ["branches", "options"] as const,
} as const;

const LEGACY_BRANCH_OPTION_KEYS = [
  ["branches-options"],
  ["dashboard-branches"],
  ["imports-branches"],
  ["branches-po"],
  ["reports-branches"],
  ["settings-branches"],
] as const;

/**
 * Invalidates every branch list and branch option query cache slot across the portal.
 */
export async function invalidateAllBranchQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: BRANCH_QUERY_KEYS.all }),
    ...LEGACY_BRANCH_OPTION_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  ]);
}

/**
 * Structured TanStack Query keys for RBAC roles and permission catalog queries.
 */
export const ROLE_QUERY_KEYS = {
  all: ["roles"] as const,
  list: ["roles", "list"] as const,
  permissions: ["permissions"] as const,
} as const;

/**
 * Invalidates every role and permission query cache slot across Staff & Settings views.
 */
export async function invalidateAllRoleQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ROLE_QUERY_KEYS.all }),
    queryClient.invalidateQueries({ queryKey: ["tenant-roles"] }),
    queryClient.invalidateQueries({ queryKey: ROLE_QUERY_KEYS.permissions }),
  ]);
}

/**
 * Tenant-aware TanStack Query key builders. Leading root segments match existing
 * invalidation prefixes (e.g. `["shop-profile"]`, `["branches"]`, `["roles"]`) so
 * prefix invalidation continues to work across both legacy and tenant-scoped callers.
 */
export const queryKeys = {
  shopProfile: (tenantId?: string | null) =>
    ["shop-profile", resolveTenantQueryScope(tenantId)] as const,
  tenantBilling: (tenantId?: string | null) =>
    ["tenant-billing", resolveTenantQueryScope(tenantId)] as const,
  tenantSettings: (tenantId?: string | null) =>
    ["tenant-settings", resolveTenantQueryScope(tenantId)] as const,
  branches: {
    all: (tenantId?: string | null) =>
      tenantId !== undefined
        ? (["branches", resolveTenantQueryScope(tenantId)] as const)
        : BRANCH_QUERY_KEYS.all,
    list: (tenantId?: string | null, filters?: Record<string, unknown>) =>
      filters !== undefined
        ? ([
            "branches",
            "list",
            ...(tenantId !== undefined ? [resolveTenantQueryScope(tenantId)] : []),
            filters,
          ] as const)
        : tenantId !== undefined
          ? (["branches", "list", resolveTenantQueryScope(tenantId)] as const)
          : BRANCH_QUERY_KEYS.list,
    options: (tenantId?: string | null) =>
      tenantId !== undefined
        ? (["branches", "options", resolveTenantQueryScope(tenantId)] as const)
        : BRANCH_QUERY_KEYS.options,
  },
  roles: {
    all: (tenantId?: string | null) =>
      tenantId !== undefined
        ? (["roles", resolveTenantQueryScope(tenantId)] as const)
        : ROLE_QUERY_KEYS.all,
    list: (tenantId?: string | null) =>
      tenantId !== undefined
        ? (["roles", "list", resolveTenantQueryScope(tenantId)] as const)
        : ROLE_QUERY_KEYS.list,
    permissions: (tenantId?: string | null) =>
      tenantId !== undefined
        ? (["permissions", resolveTenantQueryScope(tenantId)] as const)
        : ROLE_QUERY_KEYS.permissions,
  },
  offlineConflicts: {
    all: (tenantId?: string | null) =>
      tenantId !== undefined
        ? (["offline-conflicts", resolveTenantQueryScope(tenantId)] as const)
        : (["offline-conflicts"] as const),
    list: (
      tenantId: string | null | undefined,
      filters: {
        readonly branchId?: string;
        readonly status?: string;
        readonly page?: number;
      },
    ) => ["offline-conflicts", resolveTenantQueryScope(tenantId), "list", filters] as const,
    openCount: (tenantId?: string | null, branchId?: string) =>
      [
        "offline-conflicts",
        resolveTenantQueryScope(tenantId),
        "open-count",
        branchId ?? "",
      ] as const,
  },
} as const;
