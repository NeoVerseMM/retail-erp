import { ForbiddenDomainError } from "./domain-error.js";
import type { StaffTenantContext } from "./tenant-context.js";

/**
 * Enforces branch-level RBAC restrictions stored on the staff principal.
 */
export function assertBranchAccess(principal: StaffTenantContext, branchId: string): void {
  if (!principal.allowedBranchIds) {
    return;
  }

  if (!principal.allowedBranchIds.includes(branchId)) {
    throw new ForbiddenDomainError(
      "You do not have access to the requested branch.",
      "BRANCH_ACCESS_DENIED",
    );
  }
}

/**
 * Resolves the effective branch filter for list queries while honoring branch scope.
 */
export function resolveScopedBranchFilter(
  principal: StaffTenantContext,
  requestedBranchId?: string,
): { readonly branchId?: string; readonly allowedBranchIds?: readonly string[] } {
  if (requestedBranchId) {
    assertBranchAccess(principal, requestedBranchId);
    return { branchId: requestedBranchId };
  }

  if (principal.allowedBranchIds) {
    return { allowedBranchIds: principal.allowedBranchIds };
  }

  return {};
}
