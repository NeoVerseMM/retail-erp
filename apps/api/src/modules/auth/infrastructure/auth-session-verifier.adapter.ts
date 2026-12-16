import { Inject, Injectable, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { compareDecimal } from "@retail-erp/shared-utils";
import {
  computePasscodeFingerprint,
  type AuthSessionVerifierPort,
  type JwtClaimsPayload,
} from "../../../common/application/auth-session-verifier.port.js";
import {
  ForbiddenDomainError,
  UnauthorizedDomainError,
} from "../../../common/domain/domain-error.js";
import { POS_PIN_ALLOWED_PERMISSION_SET } from "../../../common/domain/rbac-catalog.js";
import type { AuthenticatedPrincipal } from "../../../common/domain/tenant-context.js";
import { RedisRateLimitStore } from "../../../common/infrastructure/security/redis-rate-limit.store.js";
import { PosAccessFacade } from "../../cash-management/application/pos-access.facade.js";
import {
  AUTH_REPOSITORY_PORT,
  resolveEffectivePasswordStaffAuthz,
  resolvePosPinTerminalPermissions,
  type AuthRepositoryPort,
} from "../domain/auth.repository.js";

const CACHE_TTL_MS = 15_000;
const MAX_CACHE_ENTRIES = 2000;
const REVOCATION_EPOCH_TTL_SECONDS = 120;

export type VersionedJwtClaimsPayload = JwtClaimsPayload & { readonly tv?: number };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type CachedPrincipalSnapshot = DistributiveOmit<AuthenticatedPrincipal, "requestId">;

interface CacheEntry {
  readonly userId: string;
  readonly tenantId: string | null;
  readonly customerId?: string;
  readonly tenantEpoch: string | null;
  readonly userEpoch: string | null;
  readonly expiresAt: number;
  readonly principal: CachedPrincipalSnapshot;
}

@Injectable()
export class AuthSessionVerifierAdapter implements AuthSessionVerifierPort {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly envPrefix: string;

  constructor(
    @Inject(AUTH_REPOSITORY_PORT) private readonly authRepo: AuthRepositoryPort,
    @Optional() private readonly posAccessFacade?: PosAccessFacade,
    @Optional() private readonly redisStore?: RedisRateLimitStore,
    @Optional() @Inject(ConfigService) configService?: ConfigService,
  ) {
    const rawEnv =
      configService && typeof configService.get === "function"
        ? (configService.get<string>("NODE_ENV") ?? "development")
        : "development";
    this.envPrefix = rawEnv.trim().toLowerCase() || "development";
  }

  private tenantEpochKey(tenantId: string): string {
    return `erp:v1:${this.envPrefix}:sec-epoch:t:${tenantId}`;
  }

  private userEpochKey(userId: string): string {
    return `erp:v1:${this.envPrefix}:sec-epoch:u:${userId}`;
  }

  private bumpDistributedEpoch(key: string): void {
    if (!this.redisStore?.isConfigured()) {
      return;
    }
    const epoch = `${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    void this.redisStore.setEx(key, REVOCATION_EPOCH_TTL_SECONDS, epoch).catch(() => undefined);
  }

  private async readDistributedEpoch(key: string | null): Promise<string | null> {
    if (!key || !this.redisStore?.isConfigured()) {
      return null;
    }
    try {
      return await this.redisStore.get(key);
    } catch {
      return null;
    }
  }

  invalidateUser(userId: string): void {
    for (const [key, entry] of this.cache.entries()) {
      if (entry.userId === userId) {
        this.cache.delete(key);
      }
    }
    this.bumpDistributedEpoch(this.userEpochKey(userId));
  }

  invalidateTenant(tenantId: string): void {
    for (const [key, entry] of this.cache.entries()) {
      if (entry.tenantId === tenantId) {
        this.cache.delete(key);
      }
    }
    this.bumpDistributedEpoch(this.tenantEpochKey(tenantId));
  }

  invalidateCustomer(tenantId: string, customerId?: string): void {
    for (const [key, entry] of this.cache.entries()) {
      if (
        entry.tenantId === tenantId &&
        entry.principal.actorType === "CUSTOMER" &&
        (customerId === undefined || entry.customerId === customerId)
      ) {
        this.cache.delete(key);
      }
    }
    this.bumpDistributedEpoch(this.tenantEpochKey(tenantId));
  }

  invalidateAll(): void {
    this.cache.clear();
  }

  private buildCacheKey(claims: VersionedJwtClaimsPayload): string {
    const tv = claims.tv ?? "";
    if (claims.actorType === "CUSTOMER") {
      return `C:${claims.tenantId ?? ""}:${claims.sub}:${claims.customerId ?? ""}:${claims.ph ?? ""}`;
    }
    if (claims.actorType === "PLATFORM") {
      return `P:${claims.sub}:${tv}`;
    }
    if (claims.sessionKind === "POS_PIN") {
      return `K:${claims.tenantId ?? ""}:${claims.sub}:${claims.membershipId ?? ""}:${claims.terminalId ?? ""}:${tv}`;
    }
    return `S:${claims.tenantId ?? ""}:${claims.sub}:${claims.membershipId ?? ""}:${tv}`;
  }

  private async getCached(key: string): Promise<CachedPrincipalSnapshot | undefined> {
    const entry = this.cache.get(key);
    if (!entry) {
      return undefined;
    }
    if (Date.now() >= entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    if (this.redisStore?.isConfigured()) {
      const [liveTenantEpoch, liveUserEpoch] = await Promise.all([
        this.readDistributedEpoch(entry.tenantId ? this.tenantEpochKey(entry.tenantId) : null),
        this.readDistributedEpoch(this.userEpochKey(entry.userId)),
      ]);
      if (liveTenantEpoch !== entry.tenantEpoch || liveUserEpoch !== entry.userEpoch) {
        this.cache.delete(key);
        return undefined;
      }
    }
    // Refresh insertion order for LRU eviction.
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.principal;
  }

  private setCached(key: string, entry: Omit<CacheEntry, "expiresAt">): void {
    const now = Date.now();
    for (const [existingKey, existing] of this.cache.entries()) {
      if (now >= existing.expiresAt) {
        this.cache.delete(existingKey);
      }
    }
    while (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) {
        break;
      }
      this.cache.delete(oldestKey);
    }
    this.cache.set(key, {
      ...entry,
      expiresAt: now + CACHE_TTL_MS,
    });
  }

  async resolveLivePrincipal(
    claims: VersionedJwtClaimsPayload,
    requestId: string,
  ): Promise<AuthenticatedPrincipal> {
    const cacheKey = this.buildCacheKey(claims);
    const cached = await this.getCached(cacheKey);
    if (cached) {
      return { ...cached, requestId } as AuthenticatedPrincipal;
    }

    const [tenantEpoch, userEpoch] = this.redisStore?.isConfigured()
      ? await Promise.all([
          this.readDistributedEpoch(claims.tenantId ? this.tenantEpochKey(claims.tenantId) : null),
          this.readDistributedEpoch(this.userEpochKey(claims.sub)),
        ])
      : [null, null];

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
      if (tenant.databaseStatus !== undefined && tenant.databaseStatus !== "ACTIVE") {
        throw new ForbiddenDomainError(
          "Tenant business database is unavailable.",
          "TENANT_DATABASE_UNAVAILABLE",
        );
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
      if (claims.ph && claims.ph !== computePasscodeFingerprint(identity.passcodeHash)) {
        throw new UnauthorizedDomainError(
          "Customer portal passcode has been changed.",
          "SESSION_REVOKED",
        );
      }

      const customerSnapshot: CachedPrincipalSnapshot = {
        actorType: "CUSTOMER",
        audience: "retail-erp:portal",
        tenantId: claims.tenantId,
        actorId: claims.sub,
        customerId: claims.customerId,
      };
      this.setCached(cacheKey, {
        userId: claims.sub,
        tenantId: claims.tenantId,
        customerId: claims.customerId,
        tenantEpoch,
        userEpoch,
        principal: customerSnapshot,
      });

      return { ...customerSnapshot, requestId } as AuthenticatedPrincipal;
    }

    const user = await this.authRepo.findStaffUserById(claims.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedDomainError("User account is inactive.", "INVALID_SESSION");
    }

    if (claims.tv !== user.tokenVersion) {
      throw new UnauthorizedDomainError("Session has been revoked.", "SESSION_REVOKED");
    }

    if (claims.actorType === "PLATFORM") {
      if (user.platformRole !== "SUPER_ADMIN") {
        throw new ForbiddenDomainError(
          "Platform Super-Admin role required.",
          "PLATFORM_ROLE_REQUIRED",
        );
      }
      const principalSnapshot: CachedPrincipalSnapshot = {
        actorType: "PLATFORM",
        audience: "retail-erp:platform",
        actorId: user.id,
      };
      this.setCached(cacheKey, {
        userId: user.id,
        tenantId: null,
        tenantEpoch: null,
        userEpoch,
        principal: principalSnapshot,
      });
      return { ...principalSnapshot, requestId } as AuthenticatedPrincipal;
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

    if (membership.databaseStatus !== undefined && membership.databaseStatus !== "ACTIVE") {
      throw new ForbiddenDomainError(
        "Tenant business database is unavailable.",
        "TENANT_DATABASE_UNAVAILABLE",
      );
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
      const posAuthz = resolvePosPinTerminalPermissions(
        authz,
        membership.isOwner,
        terminal.branchId,
        POS_PIN_ALLOWED_PERMISSION_SET,
      );
      if (!posAuthz.hasBranchAccess) {
        throw new ForbiddenDomainError(
          "Staff member does not have access to this POS terminal's branch.",
          "TERMINAL_BRANCH_ACCESS_DENIED",
        );
      }
      const terminalBranchMaxDiscount =
        authz.tenantWideMaxDiscountPercent !== undefined &&
        authz.branchMaxDiscountPercent !== undefined
          ? compareDecimal(
              authz.branchMaxDiscountPercent[terminal.branchId] ?? "0.00",
              authz.tenantWideMaxDiscountPercent,
            ) > 0
            ? (authz.branchMaxDiscountPercent[terminal.branchId] ?? "0.00")
            : authz.tenantWideMaxDiscountPercent
          : authz.maxDiscountPercent;
      const principalSnapshot: CachedPrincipalSnapshot = {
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
        permissions: posAuthz.permissions,
        tenantWidePermissions: [],
        branchPermissions: { [terminal.branchId]: posAuthz.permissions },
        maxDiscountPercent: terminalBranchMaxDiscount,
        ...(authz.tenantWideMaxDiscountPercent !== undefined
          ? {
              tenantWideMaxDiscountPercent: "0.00",
              branchMaxDiscountPercent: { [terminal.branchId]: terminalBranchMaxDiscount },
            }
          : {}),
      };
      this.setCached(cacheKey, {
        userId: user.id,
        tenantId: claims.tenantId,
        tenantEpoch,
        userEpoch,
        principal: principalSnapshot,
      });
      return { ...principalSnapshot, requestId } as AuthenticatedPrincipal;
    }

    const effective = resolveEffectivePasswordStaffAuthz(authz, membership.isOwner);
    const principalSnapshot: CachedPrincipalSnapshot = {
      actorType: "STAFF",
      audience: "retail-erp:staff",
      tenantId: claims.tenantId,
      actorId: user.id,
      membershipId: membership.membershipId,
      isOwner: effective.isOwner,
      sessionKind: "PASSWORD",
      branchId: effective.branchId,
      allowedBranchIds: effective.allowedBranchIds,
      permissions: effective.permissions,
      ...(effective.tenantWidePermissions !== undefined
        ? { tenantWidePermissions: effective.tenantWidePermissions }
        : {}),
      ...(effective.branchPermissions !== undefined
        ? { branchPermissions: effective.branchPermissions }
        : {}),
      maxDiscountPercent: authz.maxDiscountPercent,
      ...(authz.tenantWideMaxDiscountPercent !== undefined
        ? { tenantWideMaxDiscountPercent: authz.tenantWideMaxDiscountPercent }
        : {}),
      ...(authz.branchMaxDiscountPercent !== undefined
        ? { branchMaxDiscountPercent: authz.branchMaxDiscountPercent }
        : {}),
    };
    this.setCached(cacheKey, {
      userId: user.id,
      tenantId: claims.tenantId,
      tenantEpoch,
      userEpoch,
      principal: principalSnapshot,
    });
    return { ...principalSnapshot, requestId } as AuthenticatedPrincipal;
  }
}
