import type { components } from "@retail-erp/api-client";
import { compareDecimal, roundMoney, toDecimal } from "@retail-erp/shared-utils";

export type PermissionItemDto = components["schemas"]["PermissionItemDto"];
export type RoleItemDto = components["schemas"]["RoleItemDto"];
export type StaffMemberItemDto = components["schemas"]["StaffMemberItemDto"];

export type PermissionDomainKey =
  "sales" | "catalog" | "procurement" | "customers" | "finance" | "admin" | "other";

export interface PermissionDomainDefinition {
  readonly key: PermissionDomainKey;
  readonly modules: readonly string[];
}

export const PERMISSION_DOMAIN_GROUPS: readonly PermissionDomainDefinition[] = [
  { key: "sales", modules: ["sales", "invoices", "payments", "receipts", "cash", "pos"] },
  { key: "catalog", modules: ["products", "inventory"] },
  { key: "procurement", modules: ["purchases", "suppliers"] },
  { key: "customers", modules: ["customers", "loyalty"] },
  { key: "finance", modules: ["expenses", "reports"] },
  { key: "admin", modules: ["branches", "users", "roles", "settings", "audit-logs"] },
] as const;

export interface GroupedPermissionDomain {
  readonly key: PermissionDomainKey;
  readonly permissions: readonly PermissionItemDto[];
}

export interface GroupedPermissionCodeDomain {
  readonly key: PermissionDomainKey;
  readonly codes: readonly string[];
}

export interface EffectiveStaffAccessSummary {
  readonly permissionCodes: readonly string[];
  readonly maxDiscountPercent: string;
  readonly isTenantWide: boolean;
  readonly branchIds: readonly string[];
}

export interface RoleEditorFieldErrors {
  readonly name?: string;
  readonly description?: string;
  readonly maxDiscountPercent?: string;
}

export interface RoleEditorValidationMessages {
  readonly nameTooShort?: string;
  readonly nameTooLong?: string;
  readonly descriptionTooLong?: string;
  readonly invalidDiscountFormat?: string;
  readonly discountOutOfRange?: string;
}

const DISCOUNT_DECIMAL_REGEX = /^\d+(\.\d{1,2})?$/;

/**
 * Built-in Owner role always retains 100.00% discount ceiling and full permission catalog
 * to prevent accidental tenant administrative lockout.
 */
export function isProtectedOwnerRole(role: {
  readonly isSystem: boolean;
  readonly name: string;
}): boolean {
  return role.isSystem && role.name === "Owner";
}

function buildModuleToGroupMap(): Map<string, PermissionDomainKey> {
  const moduleToGroup = new Map<string, PermissionDomainKey>();
  for (const def of PERMISSION_DOMAIN_GROUPS) {
    for (const mod of def.modules) {
      moduleToGroup.set(mod, def.key);
    }
  }
  return moduleToGroup;
}

const ORDERED_DOMAIN_KEYS: readonly PermissionDomainKey[] = [
  ...PERMISSION_DOMAIN_GROUPS.map((def) => def.key),
  "other",
];

/**
 * Groups backend permissions into ordered retail ERP workflow domains and optionally
 * filters by permission code, description, or module name.
 */
export function groupPermissionsByDomain(
  permissions: readonly PermissionItemDto[],
  searchTerm = "",
): readonly GroupedPermissionDomain[] {
  const normalizedQuery = searchTerm.trim().toLowerCase();
  const filtered = normalizedQuery
    ? permissions.filter(
        (perm) =>
          perm.code.toLowerCase().includes(normalizedQuery) ||
          perm.description.toLowerCase().includes(normalizedQuery) ||
          perm.module.toLowerCase().includes(normalizedQuery),
      )
    : permissions;

  const moduleToGroup = buildModuleToGroupMap();
  const buckets = new Map<PermissionDomainKey, PermissionItemDto[]>(
    ORDERED_DOMAIN_KEYS.map((key) => [key, []]),
  );

  for (const perm of filtered) {
    const groupKey = moduleToGroup.get(perm.module) ?? "other";
    buckets.get(groupKey)?.push(perm);
  }

  const result: GroupedPermissionDomain[] = [];
  for (const key of ORDERED_DOMAIN_KEYS) {
    const items = buckets.get(key) ?? [];
    if (items.length > 0) {
      result.push({ key, permissions: items });
    }
  }
  return result;
}

/**
 * Groups dotted `<module>.<action>` permission codes into workflow domains for effective-access previews.
 */
export function groupPermissionCodesByDomain(
  codes: readonly string[],
): readonly GroupedPermissionCodeDomain[] {
  const moduleToGroup = buildModuleToGroupMap();
  const buckets = new Map<PermissionDomainKey, string[]>(
    ORDERED_DOMAIN_KEYS.map((key) => [key, []]),
  );

  for (const code of codes) {
    const moduleName = code.split(".")[0] ?? "";
    const groupKey = moduleToGroup.get(moduleName) ?? "other";
    buckets.get(groupKey)?.push(code);
  }

  const result: GroupedPermissionCodeDomain[] = [];
  for (const key of ORDERED_DOMAIN_KEYS) {
    const domainCodes = buckets.get(key) ?? [];
    if (domainCodes.length > 0) {
      result.push({ key, codes: domainCodes });
    }
  }
  return result;
}

/**
 * Mirrors server `resolveStaffAuthorization` semantics so admins can preview effective
 * permissions, branch restrictions, and POS discount ceiling before saving assignments.
 */
export function computeEffectiveStaffAccess(
  assignments: ReadonlyArray<{
    readonly roleId: string;
    readonly branchId?: string | null;
  }>,
  roles: readonly RoleItemDto[],
): EffectiveStaffAccessSummary {
  const roleById = new Map(roles.map((role) => [role.id, role]));
  const permissionSet = new Set<string>();
  const branchIdSet = new Set<string>();
  let hasTenantWideAssignment = false;
  let maxDiscountPercent = "0.00";

  for (const assignment of assignments) {
    if (!assignment.roleId) {
      continue;
    }

    if (
      assignment.branchId === null ||
      assignment.branchId === undefined ||
      assignment.branchId === ""
    ) {
      hasTenantWideAssignment = true;
    } else {
      branchIdSet.add(assignment.branchId);
    }

    const role = roleById.get(assignment.roleId);
    if (!role) {
      continue;
    }

    if (compareDecimal(role.maxDiscountPercent, maxDiscountPercent) > 0) {
      maxDiscountPercent = roundMoney(role.maxDiscountPercent, 2);
    }

    for (const code of role.permissionCodes) {
      permissionSet.add(code);
    }
  }

  return {
    permissionCodes: [...permissionSet].sort(),
    maxDiscountPercent,
    isTenantWide: hasTenantWideAssignment || assignments.length === 0,
    branchIds: hasTenantWideAssignment ? [] : [...branchIdSet],
  };
}

/**
 * Client-side field validation matching backend `CreateRoleDto` / `UpdateRoleDto` / `RolesService`.
 */
export function validateRoleEditorForm(
  input: {
    readonly name: string;
    readonly description: string;
    readonly maxDiscountPercent: string;
    readonly isSystem: boolean;
  },
  messages?: RoleEditorValidationMessages,
): RoleEditorFieldErrors {
  const errors: {
    name?: string;
    description?: string;
    maxDiscountPercent?: string;
  } = {};

  if (!input.isSystem) {
    const trimmedName = input.name.trim();
    if (trimmedName.length < 2) {
      errors.name = messages?.nameTooShort ?? "Role name must be at least 2 characters.";
    } else if (trimmedName.length > 80) {
      errors.name = messages?.nameTooLong ?? "Role name must be 80 characters or fewer.";
    }
  }

  const trimmedDescription = input.description.trim();
  if (trimmedDescription.length > 255) {
    errors.description =
      messages?.descriptionTooLong ?? "Description must be 255 characters or fewer.";
  }

  const trimmedDiscount = input.maxDiscountPercent.trim();
  if (!DISCOUNT_DECIMAL_REGEX.test(trimmedDiscount)) {
    errors.maxDiscountPercent =
      messages?.invalidDiscountFormat ??
      "Enter a non-negative percentage with up to 2 decimal places (e.g. 12.50).";
  } else {
    try {
      const parsed = toDecimal(trimmedDiscount);
      if (parsed.isNegative() || parsed.greaterThan(toDecimal("100"))) {
        errors.maxDiscountPercent =
          messages?.discountOutOfRange ?? "Max POS discount must be between 0.00 and 100.00.";
      }
    } catch {
      errors.maxDiscountPercent =
        messages?.discountOutOfRange ?? "Max POS discount must be between 0.00 and 100.00.";
    }
  }

  return errors;
}
