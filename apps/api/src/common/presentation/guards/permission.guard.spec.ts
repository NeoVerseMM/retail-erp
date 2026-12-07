import { type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it } from "vitest";
import { hasBranchPermission } from "../../domain/branch-scope.js";
import { ForbiddenDomainError } from "../../domain/domain-error.js";
import type { StaffTenantContext } from "../../domain/tenant-context.js";
import {
  REQUIRED_PERMISSIONS_KEY,
  REQUIRED_PERMISSION_OR_APPROVAL_KEY,
} from "../decorators/auth.decorators.js";
import { APPROVAL_TOKEN_HEADER, PermissionGuard } from "./permission.guard.js";

function createContext(
  principal: StaffTenantContext | undefined,
  headers: Record<string, string | undefined>,
  metadata: { permissions?: readonly string[]; permissionOrApproval?: string },
): {
  guard: PermissionGuard;
  ctx: ExecutionContext;
  request: { principal?: StaffTenantContext; headers: Record<string, string | undefined> };
} {
  const reflector = {
    getAllAndOverride: (key: string) => {
      if (key === REQUIRED_PERMISSIONS_KEY) return metadata.permissions;
      if (key === REQUIRED_PERMISSION_OR_APPROVAL_KEY) return metadata.permissionOrApproval;
      return undefined;
    },
  } as unknown as Reflector;

  const request = { principal, headers };
  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;

  return { guard: new PermissionGuard(reflector), ctx, request };
}

const staffWithoutPerm: StaffTenantContext = {
  actorType: "STAFF",
  audience: "retail-erp:staff",
  tenantId: "tenant-1",
  actorId: "user-1",
  membershipId: "mem-1",
  permissions: ["sales.create"],
  requestId: "req-1",
};

describe("PermissionGuard", () => {
  it("denies access when caller lacks permission and no x-approval-token header is provided", () => {
    const { guard, ctx } = createContext(
      staffWithoutPerm,
      {},
      { permissionOrApproval: "payments.reverse" },
    );

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenDomainError);
  });

  it("denies access when x-approval-token is blank whitespace", () => {
    const { guard, ctx } = createContext(
      staffWithoutPerm,
      { [APPROVAL_TOKEN_HEADER]: "   " },
      { permissionOrApproval: "payments.reverse" },
    );

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenDomainError);
  });

  it("admits request via x-approval-token without adding permissionOrApproval to activeRoutePermissions", () => {
    const { guard, ctx, request } = createContext(
      staffWithoutPerm,
      { [APPROVAL_TOKEN_HEADER]: "opaque-approval-token" },
      { permissions: ["sales.create"], permissionOrApproval: "payments.reverse" },
    );

    expect(guard.canActivate(ctx)).toBe(true);
    expect(request.principal).not.toBe(staffWithoutPerm);
    expect(request.principal?.activeRoutePermissions).toEqual(["sales.create"]);
  });

  it("attaches requiredPermissions and direct permissionOrApproval onto activeRoutePermissions when no approval token is used", () => {
    const caller = { ...staffWithoutPerm, permissions: ["sales.create", "payments.reverse"] };
    const { guard, ctx, request } = createContext(
      caller,
      {},
      { permissions: ["sales.create"], permissionOrApproval: "payments.reverse" },
    );

    expect(guard.canActivate(ctx)).toBe(true);
    expect(request.principal).not.toBe(caller);
    expect(request.principal?.activeRoutePermissions).toEqual(["sales.create", "payments.reverse"]);
  });

  it("narrows allowedBranchIds and branchId when mixed SalesStaff@null + Manager@BranchA hits a branch-scoped permission route (SEC-01-R1)", () => {
    const mixedPrincipal: StaffTenantContext = {
      actorType: "STAFF",
      audience: "retail-erp:staff",
      tenantId: "tenant-1",
      actorId: "user-mixed",
      membershipId: "mem-mixed",
      isOwner: false,
      permissions: ["sales.create", "users.write"],
      tenantWidePermissions: ["sales.create"],
      branchPermissions: {
        "Branch A": ["users.write"],
      },
      // Pre-guard allowedBranchIds is undefined because SalesStaff is assigned tenant-wide (branchId: null)
      allowedBranchIds: undefined,
      requestId: "req-mixed",
    };

    const usersRoute = createContext(mixedPrincipal, {}, { permissions: ["users.write"] });
    expect(usersRoute.guard.canActivate(usersRoute.ctx)).toBe(true);
    expect(usersRoute.request.principal?.allowedBranchIds).toEqual(["Branch A"]);
    expect(usersRoute.request.principal?.branchId).toBe("Branch A");
    expect(usersRoute.request.principal?.membershipAllowedBranchIds).toBeUndefined();
    // Explicit cross-permission check for tenant-wide sales.create still sees unrestricted membership scope
    expect(hasBranchPermission(usersRoute.request.principal!, "Branch B", "sales.create")).toBe(
      true,
    );
    expect(hasBranchPermission(usersRoute.request.principal!, "Branch B", "users.write")).toBe(
      false,
    );

    const salesRoute = createContext(mixedPrincipal, {}, { permissions: ["sales.create"] });
    expect(salesRoute.guard.canActivate(salesRoute.ctx)).toBe(true);
    expect(salesRoute.request.principal?.allowedBranchIds).toBeUndefined();
    expect(salesRoute.request.principal?.branchId).toBeUndefined();
  });

  it("narrows allowedBranchIds from ['Branch A', 'Branch B'] to ['Branch A'] for Manager@BranchA + Cashier@BranchB on branches.write (SEC-01-R1)", () => {
    const multiBranchPrincipal: StaffTenantContext = {
      actorType: "STAFF",
      audience: "retail-erp:staff",
      tenantId: "tenant-1",
      actorId: "user-multi-branch",
      membershipId: "mem-multi-branch",
      isOwner: false,
      permissions: ["branches.write", "sales.create"],
      tenantWidePermissions: [],
      branchPermissions: {
        "Branch A": ["branches.write", "sales.create"],
        "Branch B": ["sales.create"],
      },
      allowedBranchIds: ["Branch A", "Branch B"],
      requestId: "req-multi-branch",
    };

    const { guard, ctx, request } = createContext(
      multiBranchPrincipal,
      {},
      { permissions: ["branches.write"] },
    );
    expect(guard.canActivate(ctx)).toBe(true);
    expect(request.principal?.allowedBranchIds).toEqual(["Branch A"]);
    expect(request.principal?.branchId).toBe("Branch A");
    expect(request.principal?.membershipAllowedBranchIds).toEqual(["Branch A", "Branch B"]);
    expect(hasBranchPermission(request.principal!, "Branch B", "sales.create")).toBe(true);
    expect(hasBranchPermission(request.principal!, "Branch B", "branches.write")).toBe(false);
  });
});
