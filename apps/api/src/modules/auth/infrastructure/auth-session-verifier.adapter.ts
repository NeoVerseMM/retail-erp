import { Inject, Injectable } from "@nestjs/common";
import type {
  AuthSessionVerifierPort,
  JwtClaimsPayload,
} from "../../../common/application/auth-session-verifier.port.js";
import {
  ForbiddenDomainError,
  UnauthorizedDomainError,
} from "../../../common/domain/domain-error.js";
import type { AuthenticatedPrincipal } from "../../../common/domain/tenant-context.js";
import { AUTH_REPOSITORY_PORT, type AuthRepositoryPort } from "../domain/auth.repository.js";

@Injectable()
export class AuthSessionVerifierAdapter implements AuthSessionVerifierPort {
  constructor(@Inject(AUTH_REPOSITORY_PORT) private readonly authRepo: AuthRepositoryPort) {}

  async resolveLivePrincipal(
    claims: JwtClaimsPayload,
    requestId: string,
  ): Promise<AuthenticatedPrincipal> {
    if (claims.actorType === "CUSTOMER") {
      if (!claims.tenantId || !claims.customerId) {
        throw new UnauthorizedDomainError("Malformed portal access token.", "INVALID_ACCESS_TOKEN");
      }
      const tenant = await this.authRepo.findTenantById(claims.tenantId);
      if (!tenant) {
        throw new UnauthorizedDomainError("Portal tenant not found.", "INVALID_SESSION");
      }
      if (tenant.isArchivedWorkspace) {
        throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
      }
      if (tenant.status === "SUSPENDED") {
        throw new ForbiddenDomainError("Tenant account is suspended.", "TENANT_SUSPENDED");
      }
      const identity = await this.authRepo.findCustomerPortalIdentityById(
        claims.tenantId,
        claims.sub,
        claims.customerId,
        requestId,
      );
      if (
        !identity ||
        !identity.isUserActive ||
        !identity.isCustomerActive ||
        identity.isCustomerArchived
      ) {
        throw new UnauthorizedDomainError(
          "Customer portal account is disabled or archived.",
          "PORTAL_ACCOUNT_INACTIVE",
        );
      }

      return {
        actorType: "CUSTOMER",
        audience: "retail-erp:portal",
        tenantId: claims.tenantId,
        actorId: claims.sub,
        customerId: claims.customerId,
        requestId,
      };
    }

    const user = await this.authRepo.findStaffUserById(claims.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedDomainError("User account is inactive.", "INVALID_SESSION");
    }

    if (claims.actorType === "PLATFORM") {
      if (user.platformRole !== "SUPER_ADMIN") {
        throw new ForbiddenDomainError(
          "Platform Super-Admin role required.",
          "PLATFORM_ROLE_REQUIRED",
        );
      }
      return {
        actorType: "PLATFORM",
        audience: "retail-erp:platform",
        actorId: user.id,
        requestId,
      };
    }

    if (claims.actorType === "PRE_TENANT_STAFF") {
      return {
        actorType: "PRE_TENANT_STAFF",
        audience: "retail-erp:staff",
        actorId: user.id,
        requestId,
      };
    }

    if (!claims.tenantId || !claims.membershipId) {
      throw new UnauthorizedDomainError("Malformed staff tenant token.", "INVALID_ACCESS_TOKEN");
    }

    const membership = user.memberships.find((m) => m.tenantId === claims.tenantId);
    if (
      !membership ||
      membership.membershipId !== claims.membershipId ||
      membership.status !== "ACTIVE"
    ) {
      throw new ForbiddenDomainError(
        "Active membership in target tenant is required.",
        "MEMBERSHIP_INACTIVE",
      );
    }

    if (membership.isArchivedWorkspace) {
      throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
    }

    if (membership.tenantStatus === "SUSPENDED") {
      throw new ForbiddenDomainError("Tenant account is suspended.", "TENANT_SUSPENDED");
    }

    const authz = await this.authRepo.resolveStaffAuthorization(
      claims.tenantId,
      user.id,
      membership.membershipId,
      requestId,
    );

    return {
      actorType: "STAFF",
      audience: "retail-erp:staff",
      tenantId: claims.tenantId,
      actorId: user.id,
      membershipId: membership.membershipId,
      branchId: authz.branchId,
      allowedBranchIds: authz.allowedBranchIds,
      permissions: authz.permissions,
      maxDiscountPercent: authz.maxDiscountPercent,
      requestId,
    };
  }
}
