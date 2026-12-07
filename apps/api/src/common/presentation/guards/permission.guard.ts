import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { narrowPrincipalForRoutePermissions } from "../../domain/branch-scope.js";
import { ForbiddenDomainError } from "../../domain/domain-error.js";
import {
  REQUIRED_PERMISSIONS_KEY,
  REQUIRED_PERMISSION_OR_APPROVAL_KEY,
} from "../decorators/auth.decorators.js";
import type { RequestWithContext } from "../http-request.types.js";

export const APPROVAL_TOKEN_HEADER = "x-approval-token";

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<readonly string[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    const permissionOrApproval = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRED_PERMISSION_OR_APPROVAL_KEY,
      [context.getHandler(), context.getClass()],
    );

    if ((!requiredPermissions || requiredPermissions.length === 0) && !permissionOrApproval) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const principal = request.principal;

    if (!principal || principal.actorType !== "STAFF") {
      throw new ForbiddenDomainError(
        "Staff tenant context is required for this permission check.",
        "FORBIDDEN",
      );
    }

    const granted = new Set(principal.permissions);

    if (requiredPermissions && requiredPermissions.length > 0) {
      const missing = requiredPermissions.filter((perm) => !granted.has(perm));
      if (missing.length > 0) {
        throw new ForbiddenDomainError(
          `Missing required permission(s): ${missing.join(", ")}`,
          "INSUFFICIENT_PERMISSIONS",
        );
      }
    }

    if (permissionOrApproval) {
      const rawApprovalHeader = request.headers[APPROVAL_TOKEN_HEADER];
      const approvalToken = typeof rawApprovalHeader === "string" ? rawApprovalHeader.trim() : "";
      if (!granted.has(permissionOrApproval) && approvalToken.length === 0) {
        throw new ForbiddenDomainError(
          `Missing required permission "${permissionOrApproval}" or manager approval token.`,
          "MANAGER_APPROVAL_REQUIRED",
        );
      }
      const activePerms = new Set<string>(requiredPermissions ?? []);
      if (granted.has(permissionOrApproval) && approvalToken.length === 0) {
        activePerms.add(permissionOrApproval);
      }
      request.principal = narrowPrincipalForRoutePermissions(principal, [...activePerms]);
      return true;
    }

    request.principal = narrowPrincipalForRoutePermissions(principal, [
      ...(requiredPermissions ?? []),
    ]);
    return true;
  }
}
