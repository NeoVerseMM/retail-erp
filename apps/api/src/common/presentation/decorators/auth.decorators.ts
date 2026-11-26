import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import type { AuthenticatedPrincipal } from "../../domain/tenant-context.js";
import type { RequestWithContext } from "../http-request.types.js";

export type RequiredAudience = AuthenticatedPrincipal["actorType"];

export const IS_PUBLIC_KEY = "auth:isPublic";
export const REQUIRED_AUDIENCE_KEY = "auth:requiredAudience";
export const REQUIRED_PERMISSIONS_KEY = "auth:requiredPermissions";
export const REQUIRED_PERMISSION_OR_APPROVAL_KEY = "auth:requiredPermissionOrApproval";
export const REQUIRE_CSRF_COOKIE_CHECK_KEY = "auth:requireCsrfCookieCheck";

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const RequireAudience = (...audiences: readonly RequiredAudience[]) =>
  SetMetadata(REQUIRED_AUDIENCE_KEY, audiences);

export const RequirePermissions = (...permissions: readonly string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

/**
 * Allows the request through `PermissionGuard` if the caller holds `permission` OR
 * supplies an `x-approval-token` header. The service layer MUST still verify and
 * consume the bound approval token inside `UnitOfWork` (fail-closed defense-in-depth).
 */
export const RequirePermissionOrApproval = (permission: string) =>
  SetMetadata(REQUIRED_PERMISSION_OR_APPROVAL_KEY, permission);

/**
 * Marks state-changing cookie-supported auth endpoints (`/auth/refresh`, `/auth/logout`)
 * so requests using cookies are verified against Origin/Referer and Double-Submit CSRF header.
 */
export const RequireCsrfWhenCookie = () => SetMetadata(REQUIRE_CSRF_COOKIE_CHECK_KEY, true);

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedPrincipal => {
    const request = ctx.switchToHttp().getRequest<RequestWithContext>();
    if (!request.principal) {
      throw new UnauthorizedException({
        code: "UNAUTHORIZED",
        message: "Authentication context is required.",
      });
    }
    return request.principal;
  },
);
