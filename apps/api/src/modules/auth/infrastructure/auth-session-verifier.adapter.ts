import { Inject, Injectable, Optional } from "@nestjs/common";
import type {
  AuthSessionVerifierPort,
  JwtClaimsPayload,
} from "../../../common/application/auth-session-verifier.port.js";
import {
  ForbiddenDomainError,
  UnauthorizedDomainError,
} from "../../../common/domain/domain-error.js";
import { POS_PIN_ALLOWED_PERMISSION_SET } from "../../../common/domain/rbac-catalog.js";
import type { AuthenticatedPrincipal } from "../../../common/domain/tenant-context.js";
import { PosAccessFacade } from "../../cash-management/application/pos-access.facade.js";
import { AUTH_REPOSITORY_PORT, type AuthRepositoryPort } from "../domain/auth.repository.js";

@Injectable()
export class AuthSessionVerifierAdapter implements AuthSessionVerifierPort {
  constructor(
    @Inject(AUTH_REPOSITORY_PORT) private readonly authRepo: AuthRepositoryPort,
    @Optional() private readonly posAccessFacade?: PosAccessFacade,
  ) {}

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

    if (claims.sessionKind === "POS_PIN") {
      if (!claims.terminalId || !this.posAccessFacade) {
        throw new UnauthorizedDomainError(
          "Malformed POS PIN access token.",
          "INVALID_ACCESS_TOKEN",
        );
      }
      const terminal = await this.posAccessFacade.findActiveTerminalForSession(
        claims.tenantId,
        claims.terminalId,
        requestId,
      );
      await this.posAccessFacade.assertActiveCredentialForSession(
        claims.tenantId,
        membership.membershipId,
        requestId,
      );
      if (authz.allowedBranchIds && !authz.allowedBranchIds.includes(terminal.branchId)) {
        throw new ForbiddenDomainError(
          "Staff member does not have access to this POS terminal's branch.",
          "TERMINAL_BRANCH_ACCESS_DENIED",
        );
      }
      return {
        actorType: "STAFF",
        audience: "retail-erp:staff",
        tenantId: claims.tenantId,
        actorId: user.id,
        membershipId: membership.membershipId,
        isOwner: false,
        sessionKind: "POS_PIN",
        posTerminalId: terminal.id,
        cashDrawerId: terminal.cashDrawerId,
        branchId: terminal.branchId,
        allowedBranchIds: [terminal.branchId],
        permissions: authz.permissions.filter((p) => POS_PIN_ALLOWED_PERMISSION_SET.has(p)),
        maxDiscountPercent: authz.maxDiscountPercent,
        requestId,
      };
    }

    return {
      actorType: "STAFF",
      audience: "retail-erp:staff",
      tenantId: claims.tenantId,
      actorId: user.id,
      membershipId: membership.membershipId,
      isOwner: Boolean(membership.isOwner || authz.isOwnerRole),
      sessionKind: "PASSWORD",
      branchId: authz.branchId,
      allowedBranchIds: authz.allowedBranchIds,
      permissions: authz.permissions,
      maxDiscountPercent: authz.maxDiscountPercent,
      requestId,
    };
  }
}
