import { type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it } from "vitest";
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
): { guard: PermissionGuard; ctx: ExecutionContext } {
  const reflector = {
    getAllAndOverride: (key: string) => {
      if (key === REQUIRED_PERMISSIONS_KEY) return metadata.permissions;
      if (key === REQUIRED_PERMISSION_OR_APPROVAL_KEY) return metadata.permissionOrApproval;
      return undefined;
    },
  } as unknown as Reflector;

  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ principal, headers }),
    }),
  } as unknown as ExecutionContext;

  return { guard: new PermissionGuard(reflector), ctx };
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

  it("admits request to service-level verification only when x-approval-token is non-empty", () => {
    const { guard, ctx } = createContext(
      staffWithoutPerm,
      { [APPROVAL_TOKEN_HEADER]: "opaque-approval-token" },
      { permissionOrApproval: "payments.reverse" },
    );

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("allows caller with direct permission without needing approval header", () => {
    const { guard, ctx } = createContext(
      { ...staffWithoutPerm, permissions: ["payments.reverse"] },
      {},
      { permissionOrApproval: "payments.reverse" },
    );

    expect(guard.canActivate(ctx)).toBe(true);
  });
});
