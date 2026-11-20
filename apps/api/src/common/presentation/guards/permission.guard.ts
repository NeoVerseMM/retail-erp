import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ForbiddenDomainError } from "../../domain/domain-error.js";
import { REQUIRED_PERMISSIONS_KEY } from "../decorators/auth.decorators.js";
import type { RequestWithContext } from "../http-request.types.js";

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<readonly string[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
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
    const missing = requiredPermissions.filter((perm) => !granted.has(perm));

    if (missing.length > 0) {
      throw new ForbiddenDomainError(
        `Missing required permission(s): ${missing.join(", ")}`,
        "INSUFFICIENT_PERMISSIONS",
      );
    }

    return true;
  }
}
