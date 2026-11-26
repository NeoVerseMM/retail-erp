import { describe, expect, it } from "vitest";
import {
  computeEffectiveStaffAccess,
  groupPermissionsByDomain,
  isProtectedOwnerRole,
  validateRoleEditorForm,
  type PermissionItemDto,
  type RoleItemDto,
} from "./permission-helpers";

const SAMPLE_PERMISSIONS: readonly PermissionItemDto[] = [
  {
    id: "p1",
    code: "sales.create",
    module: "sales",
    description: "Create POS and backoffice sales",
  },
  { id: "p2", code: "invoices.read", module: "invoices", description: "View finalized invoices" },
  { id: "p3", code: "products.read", module: "products", description: "View catalog products" },
  {
    id: "p4",
    code: "purchases.write",
    module: "purchases",
    description: "Receive purchase orders",
  },
  { id: "p5", code: "customers.read", module: "customers", description: "View customers" },
  { id: "p6", code: "reports.read", module: "reports", description: "Access financial reports" },
  { id: "p7", code: "roles.write", module: "roles", description: "Modify tenant roles" },
  {
    id: "p8",
    code: "cash.session.operate",
    module: "cash",
    description: "Operate cash drawer sessions",
  },
  {
    id: "p9",
    code: "pos.terminals.manage",
    module: "pos",
    description: "Register and revoke POS counter terminals",
  },
  {
    id: "p10",
    code: "suppliers.payments.write",
    module: "suppliers",
    description: "Post supplier payments",
  },
  {
    id: "p11",
    code: "future.feature",
    module: "custom-future",
    description: "Future module permission",
  },
];

const SAMPLE_ROLES: readonly RoleItemDto[] = [
  {
    id: "role-owner",
    tenantId: "t1",
    name: "Owner",
    description: "Owner",
    maxDiscountPercent: "100.00",
    isSystem: true,
    permissionCodes: ["roles.write", "sales.create", "reports.read"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "role-cashier",
    tenantId: "t1",
    name: "Cashier",
    description: "Counter",
    maxDiscountPercent: "5.00",
    isSystem: true,
    permissionCodes: ["sales.create", "invoices.read"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "role-auditor",
    tenantId: "t1",
    name: "Auditor",
    description: "Reports",
    maxDiscountPercent: "12.50",
    isSystem: false,
    permissionCodes: ["reports.read", "invoices.read"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

describe("staff & role permission helpers", () => {
  it("identifies only the built-in Owner system role as protected", () => {
    expect(isProtectedOwnerRole({ isSystem: true, name: "Owner" })).toBe(true);
    expect(isProtectedOwnerRole({ isSystem: true, name: "Manager" })).toBe(false);
    expect(isProtectedOwnerRole({ isSystem: true, name: "Cashier" })).toBe(false);
    expect(isProtectedOwnerRole({ isSystem: false, name: "Owner" })).toBe(false);
  });

  it("groups permissions cleanly into ordered workflow domains and filters by query", () => {
    const allGroups = groupPermissionsByDomain(SAMPLE_PERMISSIONS);
    expect(allGroups.map((g) => g.key)).toEqual([
      "sales",
      "catalog",
      "procurement",
      "customers",
      "finance",
      "admin",
      "other",
    ]);
    expect(allGroups[0]?.permissions.map((p) => p.code)).toEqual([
      "sales.create",
      "invoices.read",
      "cash.session.operate",
      "pos.terminals.manage",
    ]);
    expect(allGroups[2]?.permissions.map((p) => p.code)).toEqual([
      "purchases.write",
      "suppliers.payments.write",
    ]);
    expect(allGroups.at(-1)?.permissions.map((p) => p.code)).toEqual(["future.feature"]);

    const filtered = groupPermissionsByDomain(SAMPLE_PERMISSIONS, "reports");
    expect(filtered).toEqual([
      {
        key: "finance",
        permissions: [SAMPLE_PERMISSIONS[5]],
      },
    ]);
  });

  it("computes effective staff permissions, highest discount ceiling, and branch scope using exact decimals", () => {
    const branchRestricted = computeEffectiveStaffAccess(
      [
        { roleId: "role-cashier", branchId: "b-1" },
        { roleId: "role-auditor", branchId: "b-2" },
      ],
      SAMPLE_ROLES,
    );
    expect(branchRestricted.permissionCodes).toEqual([
      "invoices.read",
      "reports.read",
      "sales.create",
    ]);
    expect(branchRestricted.maxDiscountPercent).toBe("12.50");
    expect(branchRestricted.isTenantWide).toBe(false);
    expect(branchRestricted.branchIds).toEqual(["b-1", "b-2"]);

    const mixedTenantWide = computeEffectiveStaffAccess(
      [
        { roleId: "role-cashier", branchId: "b-1" },
        { roleId: "role-auditor", branchId: null },
      ],
      SAMPLE_ROLES,
    );
    expect(mixedTenantWide.isTenantWide).toBe(true);
    expect(mixedTenantWide.branchIds).toEqual([]);
  });

  it("validates role editor name, description, and maxDiscountPercent consistently with backend DTO rules", () => {
    expect(
      validateRoleEditorForm({
        name: "A",
        description: "desc",
        maxDiscountPercent: "10.00",
        isSystem: false,
      }),
    ).toMatchObject({ name: expect.any(String) });

    expect(
      validateRoleEditorForm({
        name: "Cashier",
        description: "ok",
        maxDiscountPercent: "100.01",
        isSystem: true,
      }),
    ).toMatchObject({ maxDiscountPercent: expect.any(String) });

    expect(
      validateRoleEditorForm({
        name: "Shift Lead",
        description: "ok",
        maxDiscountPercent: "15.255",
        isSystem: false,
      }),
    ).toMatchObject({ maxDiscountPercent: expect.any(String) });

    expect(
      validateRoleEditorForm({
        name: "Shift Lead",
        description: "Lead cashier",
        maxDiscountPercent: "15.25",
        isSystem: false,
      }),
    ).toEqual({});
  });
});
