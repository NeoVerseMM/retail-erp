import { describe, expect, it } from "vitest";
import {
  assertBranchAccess,
  assertBranchAnyPermission,
  hasAnyBranchPermission,
  hasBranchPermission,
  resolveBranchFilterForAnyPermission,
  resolveScopedBranchFilter,
} from "./branch-scope.js";
import { ForbiddenDomainError } from "./domain-error.js";
import type { StaffTenantContext } from "./tenant-context.js";

function makePrincipal(overrides: Partial<StaffTenantContext> = {}): StaffTenantContext {
  return {
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "tenant-1",
    actorId: "user-1",
    membershipId: "mem-1",
    isOwner: false,
    permissions: [],
    requestId: "req-1",
    ...overrides,
  };
}

describe("branch-scope RBAC authorization (AUD-P0-01)", () => {
  it("allows Manager@BranchA + Cashier@BranchB to execute sales.write on Branch B but denies purchases.approve on Branch B", () => {
    const principal = makePrincipal({
      allowedBranchIds: ["branch-a", "branch-b"],
      permissions: ["inventory.adjust", "purchases.approve", "sales.create", "sales.write"],
      tenantWidePermissions: [],
      branchPermissions: {
        "branch-a": ["inventory.adjust", "purchases.approve", "sales.create", "sales.write"],
        "branch-b": ["sales.create", "sales.write"],
      },
    });

    // Allowed on Branch B for Cashier permission
    expect(() => assertBranchAccess(principal, "branch-b", "sales.write")).not.toThrow();
    expect(
      resolveScopedBranchFilter(
        { ...principal, activeRoutePermissions: ["sales.write"] },
        "branch-b",
      ),
    ).toEqual({ branchId: "branch-b" });
    expect(
      resolveScopedBranchFilter({ ...principal, activeRoutePermissions: ["sales.write"] }),
    ).toEqual({ allowedBranchIds: ["branch-a", "branch-b"] });

    // Denied on Branch B for Manager-only permission (403 BRANCH_ACCESS_DENIED)
    expect(() => assertBranchAccess(principal, "branch-b", "purchases.approve")).toThrowError(
      ForbiddenDomainError,
    );
    try {
      assertBranchAccess(
        { ...principal, activeRoutePermissions: ["purchases.approve"] },
        "branch-b",
      );
    } catch (err) {
      expect(err).toMatchObject({ statusCode: 403, code: "BRANCH_ACCESS_DENIED" });
    }

    // List filter for purchases.approve scopes strictly to ["branch-a"]
    expect(
      resolveScopedBranchFilter({ ...principal, activeRoutePermissions: ["purchases.approve"] }),
    ).toEqual({ allowedBranchIds: ["branch-a"] });

    expect(hasBranchPermission(principal, "branch-a", "purchases.approve")).toBe(true);
    expect(hasBranchPermission(principal, "branch-b", "purchases.approve")).toBe(false);
    expect(hasBranchPermission(principal, "branch-b", "sales.write")).toBe(true);
  });

  it("prevents CatalogViewer@AllBranches + Manager@BranchA from escalating inventory.adjust to Branch B", () => {
    const principal = makePrincipal({
      // Holds a branchId=null assignment (CatalogViewer), so allowedBranchIds is undefined
      allowedBranchIds: undefined,
      permissions: ["inventory.adjust", "products.read"],
      tenantWidePermissions: ["products.read"],
      branchPermissions: {
        "branch-a": ["inventory.adjust"],
      },
    });

    // Tenant-wide permission (products.read) works across all branches
    expect(() => assertBranchAccess(principal, "branch-b", "products.read")).not.toThrow();
    expect(
      resolveScopedBranchFilter({ ...principal, activeRoutePermissions: ["products.read"] }),
    ).toEqual({});

    // Branch-scoped permission (inventory.adjust) is denied on Branch B and scoped to ["branch-a"]
    expect(() =>
      assertBranchAccess(
        { ...principal, activeRoutePermissions: ["inventory.adjust"] },
        "branch-b",
      ),
    ).toThrowError(ForbiddenDomainError);
    expect(() => assertBranchAccess(principal, "branch-b", "inventory.adjust")).toThrow(
      expect.objectContaining({ statusCode: 403, code: "BRANCH_ACCESS_DENIED" }),
    );
    expect(() => assertBranchAccess(principal, "branch-a", "inventory.adjust")).not.toThrow();

    expect(
      resolveScopedBranchFilter({ ...principal, activeRoutePermissions: ["inventory.adjust"] }),
    ).toEqual({ allowedBranchIds: ["branch-a"] });
  });

  it("denies all branch access and returns empty allowedBranchIds for non-owner with 0 role assignments", () => {
    const zeroAssignmentPrincipal = makePrincipal({
      isOwner: false,
      allowedBranchIds: [],
      permissions: [],
      tenantWidePermissions: [],
      branchPermissions: {},
    });

    expect(() => assertBranchAccess(zeroAssignmentPrincipal, "branch-a")).toThrow(
      expect.objectContaining({ statusCode: 403, code: "BRANCH_ACCESS_DENIED" }),
    );
    expect(resolveScopedBranchFilter(zeroAssignmentPrincipal)).toEqual({
      allowedBranchIds: [],
    });
    expect(() => resolveScopedBranchFilter(zeroAssignmentPrincipal, "branch-a")).toThrow(
      expect.objectContaining({ statusCode: 403, code: "BRANCH_ACCESS_DENIED" }),
    );
  });

  it("grants Owners unrestricted access across all branches regardless of branch arrays", () => {
    const ownerPrincipal = makePrincipal({
      isOwner: true,
      allowedBranchIds: undefined,
      permissions: ["inventory.adjust"],
      tenantWidePermissions: ["inventory.adjust"],
      branchPermissions: {},
    });

    expect(() =>
      assertBranchAccess(ownerPrincipal, "any-branch", "inventory.adjust"),
    ).not.toThrow();
    expect(resolveScopedBranchFilter(ownerPrincipal)).toEqual({});
    expect(resolveScopedBranchFilter(ownerPrincipal, "branch-z", "inventory.adjust")).toEqual({
      branchId: "branch-z",
    });
  });

  it("preserves backward compatibility when unit test mocks omit tenantWidePermissions and branchPermissions", () => {
    const unrestrictedMock = makePrincipal({
      allowedBranchIds: undefined,
      permissions: ["sales.create"],
    });
    expect(() => assertBranchAccess(unrestrictedMock, "branch-a", "sales.create")).not.toThrow();
    expect(resolveScopedBranchFilter(unrestrictedMock)).toEqual({});

    const scopedMock = makePrincipal({
      allowedBranchIds: ["branch-a"],
      permissions: ["sales.create"],
    });
    expect(() => assertBranchAccess(scopedMock, "branch-a", "sales.create")).not.toThrow();
    expect(() => assertBranchAccess(scopedMock, "branch-b", "sales.create")).toThrow(
      expect.objectContaining({ statusCode: 403, code: "BRANCH_ACCESS_DENIED" }),
    );
    expect(resolveScopedBranchFilter(scopedMock)).toEqual({ allowedBranchIds: ["branch-a"] });
  });

  it("enforces branch-scoped any-permission helpers (Phase 3.4 SEC-3.4-H02 regression)", () => {
    const multiBranch = makePrincipal({
      allowedBranchIds: ["branch-a", "branch-b"],
      permissions: ["inventory.read", "expenses.write", "reports.read", "cash.session.review"],
      tenantWidePermissions: [],
      branchPermissions: {
        "branch-a": ["inventory.read"],
        "branch-b": ["expenses.write", "reports.read", "cash.session.review"],
      },
    });

    expect(
      hasAnyBranchPermission(multiBranch, "branch-b", ["expenses.write", "reports.read"]),
    ).toBe(true);
    expect(
      hasAnyBranchPermission(multiBranch, "branch-a", ["expenses.write", "reports.read"]),
    ).toBe(false);

    expect(() =>
      assertBranchAnyPermission(multiBranch, "branch-a", ["expenses.write", "reports.read"]),
    ).toThrow(expect.objectContaining({ statusCode: 403, code: "BRANCH_ACCESS_DENIED" }));

    expect(() =>
      assertBranchAnyPermission(multiBranch, "branch-b", ["expenses.write", "reports.read"]),
    ).not.toThrow();

    expect(
      resolveBranchFilterForAnyPermission(multiBranch, undefined, [
        "expenses.write",
        "reports.read",
      ]),
    ).toEqual({ allowedBranchIds: ["branch-b"] });

    expect(() =>
      resolveBranchFilterForAnyPermission(multiBranch, "branch-a", [
        "expenses.write",
        "reports.read",
      ]),
    ).toThrow(expect.objectContaining({ statusCode: 403, code: "BRANCH_ACCESS_DENIED" }));
  });
});
