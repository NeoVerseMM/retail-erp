import type { QueryClient } from "@tanstack/react-query";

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
