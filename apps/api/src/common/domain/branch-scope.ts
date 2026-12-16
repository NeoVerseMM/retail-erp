import { ForbiddenDomainError } from "./domain-error.js";
import type { StaffTenantContext } from "./tenant-context.js";

function normalizePermissionsToCheck(
  requiredPermission?: string | readonly string[],
  activeRoutePermissions?: readonly string[],
): readonly string[] {
  if (requiredPermission !== undefined) {
    const rawList =
      typeof requiredPermission === "string" ? [requiredPermission] : requiredPermission;
    return rawList.filter((perm) => perm.length > 0);
  }
  return activeRoutePermissions ?? [];
}

function hasScopedPermissionMetadata(principal: StaffTenantContext): boolean {
  return principal.tenantWidePermissions !== undefined || principal.branchPermissions !== undefined;
}

function getBaseAllowedBranchIds(principal: StaffTenantContext): readonly string[] | undefined {
  return "membershipAllowedBranchIds" in principal
    ? principal.membershipAllowedBranchIds
    : principal.allowedBranchIds;
}

function resolveAuthorizedBranchesForPermissions(
  principal: StaffTenantContext,
  permsToCheck: readonly string[],
): { readonly unrestricted: boolean; readonly authorizedBranches: readonly string[] } {
  const baseAllowed = getBaseAllowedBranchIds(principal);
  const tenantWideSet = new Set(principal.tenantWidePermissions ?? []);
  const allTenantWide = permsToCheck.every((perm) => tenantWideSet.has(perm));

  if (allTenantWide && baseAllowed === undefined) {
    return { unrestricted: true, authorizedBranches: [] };
  }

  const candidateBranches = baseAllowed ?? Object.keys(principal.branchPermissions ?? {});
  const authorizedBranches = candidateBranches.filter((candidateBranchId) => {
    const branchSet = new Set(principal.branchPermissions?.[candidateBranchId] ?? []);
    return permsToCheck.every((perm) => tenantWideSet.has(perm) || branchSet.has(perm));
  });

  return { unrestricted: false, authorizedBranches };
}

/**
 * Checks whether a staff principal holds a specific permission on a target branch,
 * honoring per-branch role assignments while maintaining backward compatibility for mocks.
 */
export function hasBranchPermission(
  principal: StaffTenantContext,
  branchId: string,
  permission: string,
): boolean {
  if (principal.isOwner) {
    return true;
  }

  if (!principal.permissions.includes(permission)) {
    return false;
  }

  if (!hasScopedPermissionMetadata(principal)) {
    return (
      principal.allowedBranchIds === undefined || principal.allowedBranchIds.includes(branchId)
    );
  }

  const { unrestricted, authorizedBranches } = resolveAuthorizedBranchesForPermissions(principal, [
    permission,
  ]);
  return unrestricted || authorizedBranches.includes(branchId);
}

/**
 * Checks whether a staff principal holds AT LEAST ONE of `permissions` on `branchId`.
 */
export function hasAnyBranchPermission(
  principal: StaffTenantContext,
  branchId: string,
  permissions: readonly string[],
): boolean {
  if (principal.isOwner) {
    return true;
  }
  return permissions.some((perm) => hasBranchPermission(principal, branchId, perm));
}

/**
 * Fails closed (`403`) unless the staff principal holds AT LEAST ONE of `permissions`
 * on the target `branchId`.
 */
export function assertBranchAnyPermission(
  principal: StaffTenantContext,
  branchId: string,
  permissions: readonly string[],
  errorMessage?: string,
): void {
  if (principal.isOwner) {
    return;
  }
  if (!permissions.some((perm) => principal.permissions.includes(perm))) {
    throw new ForbiddenDomainError(
      errorMessage ?? `Missing required permission (one of: ${permissions.join(", ")}).`,
      "INSUFFICIENT_PERMISSIONS",
    );
  }
  if (!hasAnyBranchPermission(principal, branchId, permissions)) {
    throw new ForbiddenDomainError(
      "You do not have access to the requested branch.",
      "BRANCH_ACCESS_DENIED",
    );
  }
}

/**
 * Resolves a branch filter restricting list queries to branches where the staff principal
 * holds AT LEAST ONE of `permissions`. Fails closed (`403`) when the principal lacks all
 * listed permissions entirely or requests an unauthorized branch.
 */
export function resolveBranchFilterForAnyPermission(
  principal: StaffTenantContext,
  requestedBranchId: string | undefined,
  permissions: readonly string[],
  errorMessage?: string,
): { readonly branchId?: string; readonly allowedBranchIds?: readonly string[] } {
  if (principal.isOwner) {
    return requestedBranchId ? { branchId: requestedBranchId } : {};
  }
  if (!permissions.some((perm) => principal.permissions.includes(perm))) {
    throw new ForbiddenDomainError(
      errorMessage ?? `Missing required permission (one of: ${permissions.join(", ")}).`,
      "INSUFFICIENT_PERMISSIONS",
    );
  }
  if (requestedBranchId) {
    assertBranchAnyPermission(principal, requestedBranchId, permissions, errorMessage);
    return { branchId: requestedBranchId };
  }
  if (!hasScopedPermissionMetadata(principal)) {
    return principal.allowedBranchIds !== undefined
      ? { allowedBranchIds: principal.allowedBranchIds }
      : {};
  }

  const baseAllowed = getBaseAllowedBranchIds(principal);
  const tenantWideSet = new Set(principal.tenantWidePermissions ?? []);
  if (baseAllowed === undefined && permissions.some((perm) => tenantWideSet.has(perm))) {
    return {};
  }

  const candidateBranches = baseAllowed ?? Object.keys(principal.branchPermissions ?? {});
  const authorizedBranches = candidateBranches.filter((candidateBranchId) =>
    hasAnyBranchPermission(principal, candidateBranchId, permissions),
  );
  return { allowedBranchIds: authorizedBranches };
}

/**
 * Enforces branch-level RBAC restrictions stored on the staff principal.
 */
export function assertBranchAccess(
  principal: StaffTenantContext,
  branchId: string,
  requiredPermission?: string | readonly string[],
): void {
  if (principal.isOwner) {
    return;
  }

  if (!hasScopedPermissionMetadata(principal)) {
    if (principal.allowedBranchIds === undefined) {
      return;
    }

    if (!principal.allowedBranchIds.includes(branchId)) {
      throw new ForbiddenDomainError(
        "You do not have access to the requested branch.",
        "BRANCH_ACCESS_DENIED",
      );
    }
    return;
  }

  const permsToCheck = normalizePermissionsToCheck(
    requiredPermission,
    principal.activeRoutePermissions,
  );

  if (permsToCheck.length > 0) {
    const { unrestricted, authorizedBranches } = resolveAuthorizedBranchesForPermissions(
      principal,
      permsToCheck,
    );
    if (unrestricted) {
      return;
    }

    if (!authorizedBranches.includes(branchId)) {
      throw new ForbiddenDomainError(
        "You do not have access to the requested branch.",
        "BRANCH_ACCESS_DENIED",
      );
    }
    return;
  }

  const baseAllowed = getBaseAllowedBranchIds(principal);
  if (baseAllowed === undefined) {
    return;
  }

  if (!baseAllowed.includes(branchId)) {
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
  requiredPermission?: string | readonly string[],
): { readonly branchId?: string; readonly allowedBranchIds?: readonly string[] } {
  if (principal.isOwner) {
    return requestedBranchId ? { branchId: requestedBranchId } : {};
  }

  if (requestedBranchId) {
    assertBranchAccess(principal, requestedBranchId, requiredPermission);
    return { branchId: requestedBranchId };
  }

  if (!hasScopedPermissionMetadata(principal)) {
    if (principal.allowedBranchIds !== undefined) {
      return { allowedBranchIds: principal.allowedBranchIds };
    }
    return {};
  }

  const permsToCheck = normalizePermissionsToCheck(
    requiredPermission,
    principal.activeRoutePermissions,
  );

  if (permsToCheck.length > 0) {
    const { unrestricted, authorizedBranches } = resolveAuthorizedBranchesForPermissions(
      principal,
      permsToCheck,
    );
    if (unrestricted) {
      return {};
    }
    return { allowedBranchIds: authorizedBranches };
  }

  const baseAllowed = getBaseAllowedBranchIds(principal);
  if (baseAllowed !== undefined) {
    return { allowedBranchIds: baseAllowed };
  }

  return {};
}

/**
 * Narrows `principal.allowedBranchIds` and `principal.branchId` to the branches authorized
 * for `activeRoutePermissions` while preserving `membershipAllowedBranchIds` for explicit
 * cross-permission checks (`SEC-01-R1`).
 */
export function narrowPrincipalForRoutePermissions(
  principal: StaffTenantContext,
  activeRoutePermissions: readonly string[],
): StaffTenantContext {
  if (!hasScopedPermissionMetadata(principal)) {
    return {
      ...principal,
      activeRoutePermissions,
    };
  }

  const baseAllowed = getBaseAllowedBranchIds(principal);
  const withRoutePerms: StaffTenantContext = {
    ...principal,
    membershipAllowedBranchIds: baseAllowed,
    activeRoutePermissions,
  };

  if (principal.isOwner || activeRoutePermissions.length === 0) {
    return withRoutePerms;
  }

  const narrowed = resolveScopedBranchFilter(withRoutePerms);
  const nextBranchId =
    narrowed.allowedBranchIds?.length === 1 ? narrowed.allowedBranchIds[0] : undefined;
  const { allowedBranchIds: _prevAllowed, branchId: _prevBranchId, ...rest } = withRoutePerms;

  return {
    ...rest,
    ...(narrowed.allowedBranchIds !== undefined
      ? { allowedBranchIds: narrowed.allowedBranchIds }
      : {}),
    ...(nextBranchId !== undefined ? { branchId: nextBranchId } : {}),
  };
}
