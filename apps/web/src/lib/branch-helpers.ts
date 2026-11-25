export interface BranchSelectorCandidate {
  readonly isActive?: boolean;
}

/**
 * Filters a tenant branch list down to active branches for selector UIs.
 */
export function filterActiveBranches<T extends BranchSelectorCandidate>(
  branches: readonly T[] | undefined,
): readonly T[] {
  return (branches ?? []).filter((branch) => branch.isActive !== false);
}

/**
 * Returns true only when a tenant has more than one active branch so
 * single-branch tenants are not shown redundant branch dropdowns.
 */
export function hasMultipleBranches<T extends BranchSelectorCandidate>(
  branches: readonly T[] | undefined,
): boolean {
  return filterActiveBranches(branches).length > 1;
}
