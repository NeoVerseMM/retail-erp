import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModuleRef } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { v7 as uuidv7 } from "uuid";
import {
  AUTH_SESSION_VERIFIER_PORT,
  computePasscodeFingerprint,
  type AuthSessionVerifierPort,
  type JwtClaimsPayload,
} from "../../../common/application/auth-session-verifier.port.js";
import { requestCorrelationStorage } from "../../../common/application/request-context.store.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  AccountLockedDomainError,
  ForbiddenDomainError,
  UnauthorizedDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { normalizePhone } from "../../../common/domain/phone.util.js";
import { POS_PIN_ALLOWED_PERMISSION_SET } from "../../../common/domain/rbac-catalog.js";
import type { AuthenticatedPrincipal } from "../../../common/domain/tenant-context.js";
import { MetricsRegistryService } from "../../../common/infrastructure/observability/metrics-registry.service.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { TotpMfaService } from "../../../common/infrastructure/security/totp-mfa.service.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  InvalidPosPinDomainError,
  PosAccessFacade,
} from "../../cash-management/application/pos-access.facade.js";
import type { PinRosterMember } from "../../cash-management/domain/cash-management.repository.js";
import {
  AUTH_REPOSITORY_PORT,
  resolveEffectivePasswordStaffAuthz,
  resolvePosPinTerminalPermissions,
  type AuthPortalPreferencesRecord,
  type AuthRepositoryPort,
  type AuthUserPreferencesRecord,
  type StaffAuthorizationRecord,
  type StaffMembershipSummary,
  type StaffUserRecord,
  type TenantSummaryRecord,
} from "../domain/auth.repository.js";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const DEFAULT_ACCESS_TTL_SECONDS = 900;
const DEFAULT_REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_POS_REFRESH_TTL_SECONDS = 12 * 60 * 60;
const DEFAULT_REFRESH_MAX_LIFETIME_SECONDS = 30 * 24 * 60 * 60;
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$QGYGLqZqYAtYT4b79p61Cg$PQJ5dsc5k8VTzA16w/ZIbqrUBsGapocbUrSqBxZgK1o";
const PORTAL_TOKEN_PREFIX = "pt_";
const PORTAL_TOKEN_PATTERN =
  /^pt_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_([A-Za-z0-9_-]{20,})$/i;

export function parseDurationToSeconds(raw: string | undefined, fallbackSeconds: number): number {
  if (!raw) {
    return fallbackSeconds;
  }
  const trimmed = raw.trim().toLowerCase();
  if (/^\d+$/.test(trimmed)) {
    return Math.max(60, Number(trimmed));
  }
  const match = /^(\d+)([smhd])$/.exec(trimmed);
  if (!match || !match[1] || !match[2]) {
    return fallbackSeconds;
  }
  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = unit === "s" ? 1 : unit === "m" ? 60 : unit === "h" ? 3600 : 86_400;
  return Math.max(60, amount * multiplier);
}

export { normalizePhone };

export interface SerializedUserPreferences {
  readonly navigationLayout: "DRAWER" | "TOP_MENU";
  readonly themeMode: "LIGHT" | "DARK" | "SYSTEM";
  readonly locale: "EN" | "MY";
  readonly tableDensity: "COMFORTABLE" | "COMPACT";
  readonly sidebarCollapsed: boolean;
  readonly updatedAt: string;
}

export interface SerializedPortalPreferences {
  readonly themeMode: "LIGHT" | "DARK" | "SYSTEM";
  readonly locale: "EN" | "MY";
  readonly updatedAt: string;
}

export type AuthTenantSummary = Omit<TenantSummaryRecord, "isArchivedWorkspace">;

export interface AuthSessionResult {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly csrfToken?: string;
  readonly refreshCookieMaxAgeMs: number;
  readonly expiresInSeconds: number;
  readonly audience: "retail-erp:staff" | "retail-erp:portal" | "retail-erp:platform";
  readonly actorType: "STAFF" | "CUSTOMER" | "PLATFORM";
  readonly user: {
    readonly id: string;
    readonly email: string | null;
    readonly fullName: string;
    readonly phone?: string | null;
    readonly platformRole?: "NONE" | "SUPER_ADMIN";
  };
  readonly tenant: AuthTenantSummary | null;
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string;
  } | null;
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly maxDiscountPercent?: string;
  readonly sessionKind?: "PASSWORD" | "POS_PIN";
  readonly terminalId?: string | null;
  readonly cashDrawerId?: string | null;
  readonly memberships: readonly StaffMembershipSummary[];
  readonly permissions: readonly string[];
  readonly preferences?: SerializedUserPreferences | null;
  readonly portalPreferences?: SerializedPortalPreferences | null;
}

export interface MeResponseResult {
  readonly actorType: AuthenticatedPrincipal["actorType"];
  readonly audience: AuthenticatedPrincipal["audience"];
  readonly user: {
    readonly id: string;
    readonly email: string | null;
    readonly fullName: string;
    readonly platformRole?: "NONE" | "SUPER_ADMIN";
  };
  readonly tenant: AuthTenantSummary | null;
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string;
  } | null;
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly maxDiscountPercent?: string;
  readonly sessionKind?: "PASSWORD" | "POS_PIN";
  readonly terminalId?: string | null;
  readonly cashDrawerId?: string | null;
  readonly memberships: readonly StaffMembershipSummary[];
  readonly permissions: readonly string[];
  readonly preferences?: SerializedUserPreferences | null;
  readonly portalPreferences?: SerializedPortalPreferences | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlMs: number;
  private readonly posRefreshTtlMs: number;
  private readonly refreshMaxLifetimeMs: number;

  constructor(
    @Inject(AUTH_REPOSITORY_PORT) private readonly authRepo: AuthRepositoryPort,
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    private readonly passwordHasher: PasswordHasherService,
    private readonly totpMfa: TotpMfaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditLogsFacade: AuditLogsFacade,
    @Optional() private readonly posAccessFacade?: PosAccessFacade,
    @Optional() private readonly metricsRegistry?: MetricsRegistryService,
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {
    this.accessTtlSeconds = parseDurationToSeconds(
      this.configService.get<string>("JWT_ACCESS_TTL"),
      DEFAULT_ACCESS_TTL_SECONDS,
    );
    this.refreshTtlMs =
      parseDurationToSeconds(
        this.configService.get<string>("JWT_REFRESH_TTL"),
        DEFAULT_REFRESH_TTL_SECONDS,
      ) * 1000;
    this.posRefreshTtlMs =
      parseDurationToSeconds(
        this.configService.get<string>("JWT_POS_REFRESH_TTL"),
        DEFAULT_POS_REFRESH_TTL_SECONDS,
      ) * 1000;
    this.refreshMaxLifetimeMs =
      parseDurationToSeconds(
        this.configService.get<string>("JWT_REFRESH_MAX_LIFETIME"),
        DEFAULT_REFRESH_MAX_LIFETIME_SECONDS,
      ) * 1000;
  }

  async staffLogin(input: {
    readonly domainCode?: string;
    readonly email: string;
    readonly password: string;
    readonly surface: "staff" | "platform";
    readonly mfaCode?: string;
  }): Promise<AuthSessionResult> {
    const email = input.email.trim().toLowerCase();
    const normalizedDomainCode = input.domainCode?.trim().toUpperCase() ?? "";
    const requestId = this.getRequestId();
    const correlation = requestCorrelationStorage.getStore();

    if (input.surface !== "platform" && normalizedDomainCode.length === 0) {
      throw new ValidationDomainError(
        "Domain code is required for staff sign-in.",
        "DOMAIN_CODE_REQUIRED",
      );
    }

    if (input.surface === "platform") {
      const user = await this.authRepo.findStaffUserByEmail(email);
      if (!user || user.platformRole !== "SUPER_ADMIN") {
        await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.password);
        throw new UnauthorizedDomainError("Invalid email or password.", "INVALID_CREDENTIALS");
      }

      if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
        await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.password);
        throw new AccountLockedDomainError(
          "Account is temporarily locked due to repeated failed login attempts.",
        );
      }

      const passwordMatches = await this.passwordHasher.verifySecret(
        user.passwordHash,
        input.password,
      );
      if (!passwordMatches || !user.isActive) {
        if (user.isActive) {
          const lockedNow = await this.authRepo.recordStaffFailedLogin(
            user.id,
            MAX_FAILED_ATTEMPTS,
            LOCKOUT_MINUTES,
          );
          if (lockedNow) {
            throw new AccountLockedDomainError(
              "Account has been locked for 15 minutes due to repeated failed attempts.",
            );
          }
        }
        throw new UnauthorizedDomainError("Invalid email or password.", "INVALID_CREDENTIALS");
      }

      if (!user.mfaSecretEnc) {
        throw new ForbiddenDomainError(
          "Platform Super-Admin TOTP MFA enrollment is required.",
          "MFA_ENROLLMENT_REQUIRED",
        );
      }

      if (!input.mfaCode) {
        throw new UnauthorizedDomainError(
          "TOTP authenticator code is required for Platform control plane login.",
          "MFA_CODE_REQUIRED",
        );
      }

      await this.verifyAndClaimTotpOrThrow(user.id, user.mfaSecretEnc, input.mfaCode);

      await this.authRepo.resetStaffFailedLogin(user.id);
      await this.authRepo.recordPlatformLoginAudit(
        user.id,
        requestId,
        correlation?.ipAddress ?? null,
      );

      const rawRefresh = this.passwordHasher.generateOpaqueToken(48);
      const tokenFamilyId = uuidv7();
      const nowMs = Date.now();
      await this.authRepo.createStaffRefreshToken({
        id: uuidv7(),
        userId: user.id,
        tenantId: null,
        actorAudience: "PLATFORM",
        tokenFamilyId,
        tokenHash: this.passwordHasher.sha256Hex(rawRefresh),
        expiresAt: new Date(nowMs + this.refreshTtlMs),
        familyExpiresAt: new Date(nowMs + this.refreshMaxLifetimeMs),
      });

      const accessToken = await this.signAccessToken({
        sub: user.id,
        aud: "retail-erp:platform",
        actorType: "PLATFORM",
        tv: user.tokenVersion,
        jti: uuidv7(),
      });
      const preferences = await this.resolveStaffPreferences(user);

      return {
        accessToken,
        refreshToken: rawRefresh,
        csrfToken: this.passwordHasher.generateOpaqueToken(32),
        refreshCookieMaxAgeMs: this.refreshTtlMs,
        expiresInSeconds: this.accessTtlSeconds,
        audience: "retail-erp:platform",
        actorType: "PLATFORM",
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          platformRole: user.platformRole,
        },
        tenant: null,
        customer: null,
        memberships: [],
        permissions: [],
        preferences,
      };
    }

    const [user, tenant] = await Promise.all([
      this.authRepo.findStaffUserByEmail(email),
      this.authRepo.findTenantByDomainCode(normalizedDomainCode),
    ]);
    const selectedMembership =
      user && tenant
        ? user.memberships.find((m) => m.tenantId === tenant.id && m.status === "ACTIVE")
        : undefined;

    if (!user || !tenant || !selectedMembership) {
      await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.password);
      throw new UnauthorizedDomainError(
        "Invalid domain code, email, or password.",
        "INVALID_CREDENTIALS",
      );
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.password);
      throw new AccountLockedDomainError(
        "Account is temporarily locked due to repeated failed login attempts.",
      );
    }

    const passwordMatches = await this.passwordHasher.verifySecret(
      user.passwordHash,
      input.password,
    );
    if (!passwordMatches || !user.isActive) {
      if (user.isActive) {
        const lockedNow = await this.authRepo.recordStaffFailedLogin(
          user.id,
          MAX_FAILED_ATTEMPTS,
          LOCKOUT_MINUTES,
        );
        if (lockedNow) {
          throw new AccountLockedDomainError(
            "Account has been locked for 15 minutes due to repeated failed attempts.",
          );
        }
      }
      throw new UnauthorizedDomainError(
        "Invalid domain code, email, or password.",
        "INVALID_CREDENTIALS",
      );
    }

    if (tenant.isArchivedWorkspace || selectedMembership.isArchivedWorkspace) {
      throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
    }

    if (tenant.status === "SUSPENDED" || selectedMembership.tenantStatus === "SUSPENDED") {
      throw new ForbiddenDomainError(
        "This tenant account is currently suspended.",
        "TENANT_SUSPENDED",
      );
    }

    if (user.mfaSecretEnc) {
      if (!input.mfaCode) {
        throw new UnauthorizedDomainError(
          "TOTP authenticator code is required.",
          "MFA_CODE_REQUIRED",
        );
      }
      await this.verifyAndClaimTotpOrThrow(user.id, user.mfaSecretEnc, input.mfaCode);
    }

    await this.authRepo.resetStaffFailedLogin(user.id);

    const preferences = await this.resolveStaffPreferences(user);

    return this.buildStaffTenantSession({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        platformRole: user.platformRole,
        tokenVersion: user.tokenVersion,
      },
      membership: selectedMembership,
      memberships: [selectedMembership],
      preferences,
      requestId,
      auditAction: "STAFF_LOGIN_SUCCEEDED",
    });
  }

  async getPinRoster(input: {
    readonly domainCode: string;
    readonly terminalId: string;
    readonly deviceToken: string;
  }): Promise<readonly PinRosterMember[]> {
    if (!this.posAccessFacade) {
      throw new Error("PosAccessFacade is required for PIN roster.");
    }
    const requestId = this.getRequestId();
    const tenant = await this.resolveActiveTenantForPosAuth(input.domainCode);
    return this.posAccessFacade.getPinRoster(
      tenant.id,
      input.terminalId,
      input.deviceToken,
      requestId,
    );
  }

  async staffPinLogin(input: {
    readonly domainCode: string;
    readonly terminalId: string;
    readonly deviceToken: string;
    readonly membershipId: string;
    readonly pin: string;
  }): Promise<AuthSessionResult> {
    if (!this.posAccessFacade) {
      throw new Error("PosAccessFacade is required for PIN login.");
    }
    const requestId = this.getRequestId();
    const tenant = await this.resolveActiveTenantForPosAuth(input.domainCode);

    let terminalAndVerified: {
      readonly terminal: Awaited<ReturnType<PosAccessFacade["verifyTerminalInCurrentTx"]>>;
      readonly verified: Awaited<ReturnType<PosAccessFacade["verifyPinForMembershipInCurrentTx"]>>;
    };
    try {
      const preloaded = await this.unitOfWork.runInTenantTransaction(
        {
          actorType: "SYSTEM",
          tenantId: tenant.id,
          actorId: input.membershipId,
          requestId,
        },
        async () => {
          const terminal = await this.posAccessFacade!.verifyTerminalWithoutTouchInCurrentTx(
            tenant.id,
            input.terminalId,
            input.deviceToken,
          );
          const credential = await this.posAccessFacade!.readActiveCredentialForPinCheckInCurrentTx(
            tenant.id,
            input.membershipId,
          );
          return { terminal, credential };
        },
      );

      // Run argon2id verification and Platform membership snapshot outside Business DB transaction
      const verified = await this.posAccessFacade.verifyLoadedCredentialAndResolveMember(
        tenant.id,
        preloaded.credential,
        input.pin,
      );

      await this.unitOfWork.runInTenantTransaction(
        {
          actorType: "SYSTEM",
          tenantId: tenant.id,
          actorId: input.membershipId,
          requestId,
        },
        () =>
          this.posAccessFacade!.touchTerminalAndResetPinInCurrentTx(
            tenant.id,
            preloaded.terminal.id,
            input.membershipId,
          ),
      );

      terminalAndVerified = { terminal: preloaded.terminal, verified };
    } catch (error) {
      if (error instanceof InvalidPosPinDomainError) {
        await this.posAccessFacade.recordPinFailedAttempt(error.tenantId, error.membershipId);
      }
      if (
        (error instanceof UnauthorizedDomainError || error instanceof AccountLockedDomainError) &&
        error.code !== "POS_TERMINAL_REVOKED" &&
        error.code !== "INVALID_TERMINAL_TOKEN"
      ) {
        await this.unitOfWork.runInTenantTransaction(
          {
            actorType: "SYSTEM",
            tenantId: tenant.id,
            actorId: input.membershipId,
            requestId,
          },
          () =>
            this.auditLogsFacade.recordInCurrentTx({
              tenantId: tenant.id,
              actorId: input.membershipId,
              actorType: "SYSTEM",
              action: "STAFF_PIN_LOGIN_FAILED",
              entityType: "STAFF_POS_CREDENTIAL",
              entityId: input.membershipId,
              newValues: {
                terminalId: input.terminalId,
                reason: error.code,
              },
              requestId,
            }),
        );
      }
      throw error;
    }

    const user = await this.authRepo.findStaffUserById(terminalAndVerified.verified.userId);
    const selectedMembership = user
      ? user.memberships.find(
          (m) =>
            m.tenantId === tenant.id &&
            m.membershipId === input.membershipId &&
            m.status === "ACTIVE",
        )
      : undefined;

    if (!user || !user.isActive || !selectedMembership) {
      throw new ForbiddenDomainError("Active staff membership is required.", "MEMBERSHIP_INACTIVE");
    }

    const preferences = await this.resolveStaffPreferences(user);

    return this.buildStaffTenantSession({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        platformRole: user.platformRole,
        tokenVersion: user.tokenVersion,
      },
      membership: selectedMembership,
      memberships: [selectedMembership],
      preferences,
      requestId,
      auditAction: "STAFF_PIN_LOGIN_SUCCEEDED",
      sessionKind: "POS_PIN",
      posTerminalId: terminalAndVerified.terminal.id,
      terminalBranchId: terminalAndVerified.terminal.branchId,
      cashDrawerId: terminalAndVerified.terminal.cashDrawerId,
    });
  }

  private async resolveActiveTenantForPosAuth(domainCode: string): Promise<TenantSummaryRecord> {
    const normalized = domainCode.trim().toUpperCase();
    const tenant = await this.authRepo.findTenantByDomainCode(normalized);
    if (!tenant) {
      throw new UnauthorizedDomainError(
        "Invalid domain code or terminal.",
        "INVALID_TERMINAL_TOKEN",
      );
    }
    if (tenant.isArchivedWorkspace) {
      throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
    }
    if (tenant.status === "SUSPENDED") {
      throw new ForbiddenDomainError(
        "This tenant account is currently suspended.",
        "TENANT_SUSPENDED",
      );
    }
    return tenant;
  }

  async listStaffMemberships(
    userId: string,
    tenantId?: string,
  ): Promise<readonly StaffMembershipSummary[]> {
    const user = await this.authRepo.findStaffUserById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedDomainError("User account is not active.", "INVALID_SESSION");
    }
    return user.memberships.filter(
      (m) =>
        m.status === "ACTIVE" && !m.isArchivedWorkspace && (!tenantId || m.tenantId === tenantId),
    );
  }

  async portalLogin(input: {
    readonly tenantCode: string;
    readonly phone: string;
    readonly passcode: string;
  }): Promise<AuthSessionResult> {
    const requestId = this.getRequestId();
    const tenant = await this.authRepo.findTenantByDomainCode(
      input.tenantCode.trim().toUpperCase(),
    );
    if (!tenant) {
      await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.passcode);
      throw new UnauthorizedDomainError(
        "Invalid store, phone, or passcode.",
        "INVALID_CREDENTIALS",
      );
    }

    const normalizedPhone = normalizePhone(input.phone);
    const candidate = await this.authRepo.findCustomerPortalCandidate(
      tenant.id,
      normalizedPhone,
      requestId,
    );

    if (!candidate) {
      await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.passcode);
      throw new UnauthorizedDomainError(
        "Invalid store, phone, or passcode.",
        "INVALID_CREDENTIALS",
      );
    }

    if (candidate.lockedUntil && candidate.lockedUntil.getTime() > Date.now()) {
      await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.passcode);
      throw new AccountLockedDomainError(
        "Customer portal access is temporarily locked due to repeated failed passcodes.",
      );
    }

    const passcodeValid = await this.passwordHasher.verifySecret(
      candidate.passcodeHash,
      input.passcode,
    );

    if (
      !passcodeValid ||
      !candidate.isUserActive ||
      !candidate.isCustomerActive ||
      candidate.isCustomerArchived
    ) {
      if (candidate.isUserActive && candidate.isCustomerActive && !candidate.isCustomerArchived) {
        const lockedNow = await this.authRepo.recordCustomerPortalFailedLogin(
          tenant.id,
          candidate.id,
          MAX_FAILED_ATTEMPTS,
          LOCKOUT_MINUTES,
          requestId,
        );
        if (lockedNow) {
          throw new AccountLockedDomainError(
            "Customer portal access locked for 15 minutes after repeated failed attempts.",
          );
        }
      }
      throw new UnauthorizedDomainError(
        "Invalid store, phone, or passcode.",
        "INVALID_CREDENTIALS",
      );
    }

    if (tenant.isArchivedWorkspace) {
      throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
    }

    if (tenant.status === "SUSPENDED") {
      throw new ForbiddenDomainError(
        "This store account is currently suspended.",
        "TENANT_SUSPENDED",
      );
    }

    const rawRefresh = `${PORTAL_TOKEN_PREFIX}${tenant.id}_${this.passwordHasher.generateOpaqueToken(40)}`;
    const tokenFamilyId = uuidv7();
    const nowMs = Date.now();
    await this.authRepo.completeCustomerPortalLogin({
      tenantId: tenant.id,
      customerUserId: candidate.id,
      tokenId: uuidv7(),
      tokenFamilyId,
      tokenHash: this.passwordHasher.sha256Hex(rawRefresh),
      expiresAt: new Date(nowMs + this.refreshTtlMs),
      familyExpiresAt: new Date(nowMs + this.refreshMaxLifetimeMs),
      requestId,
    });

    const portalPreferences = await this.resolvePortalPreferences(
      tenant.id,
      candidate.customerId,
      candidate.id,
      requestId,
    );

    await this.recordSystemTenantAudit({
      tenantId: tenant.id,
      actorId: candidate.id,
      action: "CUSTOMER_PORTAL_LOGIN_SUCCEEDED",
      entityType: "CUSTOMER_USER",
      entityId: candidate.id,
      newValues: { customerId: candidate.customerId, phone: candidate.phone },
      requestId,
    });

    const accessToken = await this.signAccessToken({
      sub: candidate.id,
      aud: "retail-erp:portal",
      actorType: "CUSTOMER",
      tenantId: tenant.id,
      customerId: candidate.customerId,
      ph: computePasscodeFingerprint(candidate.passcodeHash),
      jti: uuidv7(),
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      refreshCookieMaxAgeMs: this.refreshTtlMs,
      expiresInSeconds: this.accessTtlSeconds,
      audience: "retail-erp:portal",
      actorType: "CUSTOMER",
      user: {
        id: candidate.id,
        email: candidate.email,
        fullName: candidate.customerName,
        phone: candidate.phone,
      },
      tenant: toAuthTenantSummary(tenant),
      customer: {
        id: candidate.customerId,
        code: candidate.customerCode,
        name: candidate.customerName,
        phone: candidate.phone,
      },
      memberships: [],
      permissions: [],
      portalPreferences,
    };
  }

  async refreshSession(rawRefreshToken: string | undefined): Promise<AuthSessionResult> {
    if (!rawRefreshToken || rawRefreshToken.trim().length === 0) {
      throw new UnauthorizedDomainError("Missing refresh token.", "MISSING_REFRESH_TOKEN");
    }

    const trimmed = rawRefreshToken.trim();
    const requestId = this.getRequestId();
    const portalMatch = PORTAL_TOKEN_PATTERN.exec(trimmed);

    if (portalMatch && portalMatch[1]) {
      return this.refreshPortalSession(portalMatch[1], trimmed, requestId);
    }

    return this.refreshStaffOrPlatformSession(trimmed, requestId);
  }

  async logoutSession(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken || rawRefreshToken.trim().length === 0) {
      return;
    }

    const trimmed = rawRefreshToken.trim();
    const requestId = this.getRequestId();
    const tokenHash = this.passwordHasher.sha256Hex(trimmed);
    const portalMatch = PORTAL_TOKEN_PATTERN.exec(trimmed);

    if (portalMatch && portalMatch[1]) {
      const tenantId = portalMatch[1];
      try {
        const tokenRow = await this.authRepo.findCustomerRefreshTokenByHash(
          tenantId,
          tokenHash,
          requestId,
        );
        if (tokenRow) {
          await this.authRepo.revokeCustomerTokenFamily(
            tenantId,
            tokenRow.tokenFamilyId,
            requestId,
          );
        }
      } catch (error) {
        // Logout must remain idempotent (204) and never act as a pre-auth tenant UUID/status oracle.
        if (
          error instanceof ForbiddenDomainError &&
          (error.code === "TENANT_INACTIVE" ||
            error.code === "TENANT_SUSPENDED" ||
            error.code === "TENANT_ARCHIVED" ||
            error.code === "TENANT_DATABASE_UNAVAILABLE")
        ) {
          return;
        }
        throw error;
      }
      return;
    }

    const staffTokenRow = await this.authRepo.findStaffRefreshTokenByHash(tokenHash);
    if (staffTokenRow) {
      await this.authRepo.revokeStaffTokenFamily(staffTokenRow.tokenFamilyId);
    }
  }

  async getMe(principal: AuthenticatedPrincipal): Promise<MeResponseResult> {
    if (principal.actorType === "CUSTOMER") {
      const tenant = await this.authRepo.findTenantById(principal.tenantId);
      const identity = await this.authRepo.findCustomerPortalIdentityById(
        principal.tenantId,
        principal.actorId,
        principal.customerId,
        principal.requestId,
      );
      if (!tenant || !identity) {
        throw new UnauthorizedDomainError("Customer portal session is invalid.", "INVALID_SESSION");
      }
      if (tenant.isArchivedWorkspace) {
        throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
      }
      if (tenant.status === "SUSPENDED") {
        throw new ForbiddenDomainError("Tenant account is suspended.", "TENANT_SUSPENDED");
      }

      const portalPreferences = await this.resolvePortalPreferences(
        tenant.id,
        identity.customerId,
        identity.id,
        principal.requestId,
      );

      return {
        actorType: "CUSTOMER",
        audience: "retail-erp:portal",
        user: {
          id: identity.id,
          email: identity.email,
          fullName: identity.customerName,
        },
        tenant: toAuthTenantSummary(tenant),
        customer: {
          id: identity.customerId,
          code: identity.customerCode,
          name: identity.customerName,
          phone: identity.phone,
        },
        memberships: [],
        permissions: [],
        portalPreferences,
      };
    }

    const user = await this.authRepo.findStaffUserById(principal.actorId);
    if (!user || !user.isActive) {
      throw new UnauthorizedDomainError("User session is invalid.", "INVALID_SESSION");
    }

    const preferences = await this.resolveStaffPreferences(user);

    if (principal.actorType === "PLATFORM") {
      return {
        actorType: "PLATFORM",
        audience: "retail-erp:platform",
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          platformRole: user.platformRole,
        },
        tenant: null,
        customer: null,
        memberships: [],
        permissions: [],
        preferences,
      };
    }

    const activeTenant = user.memberships.find(
      (m) => m.tenantId === principal.tenantId && m.status === "ACTIVE" && !m.isArchivedWorkspace,
    );
    return {
      actorType: "STAFF",
      audience: "retail-erp:staff",
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        platformRole: user.platformRole,
      },
      tenant: activeTenant ? toTenantSummary(activeTenant) : null,
      customer: null,
      branchId: principal.branchId,
      allowedBranchIds: principal.allowedBranchIds,
      maxDiscountPercent: principal.maxDiscountPercent,
      sessionKind: principal.sessionKind ?? "PASSWORD",
      terminalId: principal.posTerminalId ?? null,
      cashDrawerId: principal.cashDrawerId ?? null,
      memberships: activeTenant ? [activeTenant] : [],
      permissions: principal.permissions,
      preferences,
    };
  }

  private async refreshStaffOrPlatformSession(
    rawToken: string,
    requestId: string,
  ): Promise<AuthSessionResult> {
    const nextRawRefresh = this.passwordHasher.generateOpaqueToken(48);
    const result = await this.authRepo.consumeAndRotateStaffRefreshToken({
      tokenHash: this.passwordHasher.sha256Hex(rawToken),
      nextId: uuidv7(),
      nextTokenHash: this.passwordHasher.sha256Hex(nextRawRefresh),
      expiresAt: new Date(Date.now() + this.refreshTtlMs),
      posExpiresAt: new Date(Date.now() + this.posRefreshTtlMs),
    });

    switch (result.status) {
      case "NOT_FOUND":
        throw new UnauthorizedDomainError("Invalid refresh token.", "INVALID_REFRESH_TOKEN");
      case "REUSED": {
        this.metricsRegistry?.recordRefreshTokenReuse();
        if (result.userId) {
          this.moduleRef
            ?.get<AuthSessionVerifierPort>(AUTH_SESSION_VERIFIER_PORT, { strict: false })
            ?.invalidateUser?.(result.userId);
        }
        this.logger.warn(
          JSON.stringify({
            event: "SECURITY_REFRESH_TOKEN_REUSE",
            surface: "staff",
            userId: result.userId ?? null,
            tenantId: result.tenantId ?? null,
            requestId,
          }),
        );
        throw new UnauthorizedDomainError(
          "Refresh token reuse detected. Session family revoked.",
          "REFRESH_TOKEN_REUSED",
        );
      }
      case "EXPIRED":
        throw new UnauthorizedDomainError("Refresh token expired.", "REFRESH_TOKEN_EXPIRED");
      case "USER_INACTIVE":
        throw new UnauthorizedDomainError("User account is inactive.", "INVALID_SESSION");
      case "PLATFORM_ROLE_REQUIRED":
        throw new ForbiddenDomainError(
          "Platform Super-Admin role required.",
          "PLATFORM_ROLE_REQUIRED",
        );
      case "MEMBERSHIP_INACTIVE":
        throw new ForbiddenDomainError(
          "Tenant membership is no longer active.",
          "MEMBERSHIP_INACTIVE",
        );
      case "TENANT_ARCHIVED":
        throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
      case "TENANT_SUSPENDED":
        throw new ForbiddenDomainError("Tenant account is suspended.", "TENANT_SUSPENDED");
      case "ROTATED":
        break;
    }

    const { user, actorAudience, membership } = result;
    const preferences = await this.resolveStaffPreferences(user);

    if (actorAudience === "PLATFORM") {
      const accessToken = await this.signAccessToken({
        sub: user.id,
        aud: "retail-erp:platform",
        actorType: "PLATFORM",
        tv: user.tokenVersion,
        jti: uuidv7(),
      });

      return {
        accessToken,
        refreshToken: nextRawRefresh,
        csrfToken: this.passwordHasher.generateOpaqueToken(32),
        refreshCookieMaxAgeMs: this.refreshTtlMs,
        expiresInSeconds: this.accessTtlSeconds,
        audience: "retail-erp:platform",
        actorType: "PLATFORM",
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          platformRole: user.platformRole,
        },
        tenant: null,
        customer: null,
        memberships: [],
        permissions: [],
        preferences,
      };
    }

    if (!membership) {
      throw new UnauthorizedDomainError(
        "Tenant-scoped staff session is invalid or expired.",
        "INVALID_REFRESH_TOKEN",
      );
    }

    const authz = await this.authRepo.resolveStaffAuthorization(
      membership.tenantId,
      user.id,
      membership.membershipId,
      requestId,
    );

    if (result.sessionKind === "POS_PIN") {
      if (!result.posTerminalId || !this.posAccessFacade) {
        throw new UnauthorizedDomainError(
          "Invalid POS PIN refresh session.",
          "INVALID_REFRESH_TOKEN",
        );
      }
      const terminal = await this.posAccessFacade.findActiveTerminalForSession(
        membership.tenantId,
        result.posTerminalId,
        requestId,
      );
      await this.posAccessFacade.assertActiveCredentialForSession(
        membership.tenantId,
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
      const intersectedPermissions = posAuthz.permissions;

      const accessToken = await this.signAccessToken({
        sub: user.id,
        aud: "retail-erp:staff",
        actorType: "STAFF",
        tenantId: membership.tenantId,
        membershipId: membership.membershipId,
        sessionKind: "POS_PIN",
        terminalId: terminal.id,
        tv: user.tokenVersion,
        jti: uuidv7(),
      });

      return {
        accessToken,
        refreshToken: nextRawRefresh,
        csrfToken: this.passwordHasher.generateOpaqueToken(32),
        refreshCookieMaxAgeMs: this.posRefreshTtlMs,
        expiresInSeconds: this.accessTtlSeconds,
        audience: "retail-erp:staff",
        actorType: "STAFF",
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          platformRole: user.platformRole,
        },
        tenant: toTenantSummary(membership),
        customer: null,
        branchId: terminal.branchId,
        allowedBranchIds: [terminal.branchId],
        maxDiscountPercent: authz.maxDiscountPercent,
        sessionKind: "POS_PIN",
        terminalId: terminal.id,
        cashDrawerId: terminal.cashDrawerId,
        memberships: [membership],
        permissions: intersectedPermissions,
        preferences,
      };
    }

    const effective = resolveEffectivePasswordStaffAuthz(authz, membership.isOwner);
    const accessToken = await this.signAccessToken({
      sub: user.id,
      aud: "retail-erp:staff",
      actorType: "STAFF",
      tenantId: membership.tenantId,
      membershipId: membership.membershipId,
      sessionKind: "PASSWORD",
      tv: user.tokenVersion,
      jti: uuidv7(),
    });

    return {
      accessToken,
      refreshToken: nextRawRefresh,
      csrfToken: this.passwordHasher.generateOpaqueToken(32),
      refreshCookieMaxAgeMs: this.refreshTtlMs,
      expiresInSeconds: this.accessTtlSeconds,
      audience: "retail-erp:staff",
      actorType: "STAFF",
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        platformRole: user.platformRole,
      },
      tenant: toTenantSummary(membership),
      customer: null,
      branchId: effective.branchId,
      allowedBranchIds: effective.allowedBranchIds,
      maxDiscountPercent: authz.maxDiscountPercent,
      sessionKind: "PASSWORD",
      terminalId: null,
      cashDrawerId: null,
      memberships: [membership],
      permissions: effective.permissions,
      preferences,
    };
  }

  private async refreshPortalSession(
    tenantId: string,
    rawToken: string,
    requestId: string,
  ): Promise<AuthSessionResult> {
    const nextRawRefresh = `${PORTAL_TOKEN_PREFIX}${tenantId}_${this.passwordHasher.generateOpaqueToken(40)}`;
    let result: Awaited<ReturnType<AuthRepositoryPort["consumeAndRotateCustomerRefreshToken"]>>;
    try {
      result = await this.authRepo.consumeAndRotateCustomerRefreshToken({
        tenantId,
        tokenHash: this.passwordHasher.sha256Hex(rawToken),
        nextId: uuidv7(),
        nextTokenHash: this.passwordHasher.sha256Hex(nextRawRefresh),
        expiresAt: new Date(Date.now() + this.refreshTtlMs),
        requestId,
      });
    } catch (error) {
      // Do not allow probing arbitrary tenant UUIDs via crafted `pt_<uuid>_...` refresh strings.
      if (error instanceof ForbiddenDomainError && error.code === "TENANT_INACTIVE") {
        throw new UnauthorizedDomainError("Invalid refresh token.", "INVALID_REFRESH_TOKEN");
      }
      throw error;
    }

    switch (result.status) {
      case "NOT_FOUND":
        throw new UnauthorizedDomainError("Invalid refresh token.", "INVALID_REFRESH_TOKEN");
      case "REUSED": {
        this.metricsRegistry?.recordRefreshTokenReuse();
        const verifier = this.moduleRef?.get<AuthSessionVerifierPort>(AUTH_SESSION_VERIFIER_PORT, {
          strict: false,
        });
        if (result.customerUserId) {
          verifier?.invalidateUser?.(result.customerUserId);
        } else {
          verifier?.invalidateCustomer?.(tenantId);
        }
        this.logger.warn(
          JSON.stringify({
            event: "SECURITY_REFRESH_TOKEN_REUSE",
            surface: "portal",
            customerUserId: result.customerUserId ?? null,
            tenantId,
            requestId,
          }),
        );
        throw new UnauthorizedDomainError(
          "Refresh token reuse detected. Session family revoked.",
          "REFRESH_TOKEN_REUSED",
        );
      }
      case "EXPIRED":
        throw new UnauthorizedDomainError("Refresh token expired.", "REFRESH_TOKEN_EXPIRED");
      case "TENANT_ARCHIVED":
        throw new ForbiddenDomainError("This workspace has been archived.", "TENANT_ARCHIVED");
      case "TENANT_SUSPENDED":
        throw new ForbiddenDomainError("Tenant account is suspended.", "TENANT_SUSPENDED");
      case "CUSTOMER_INACTIVE":
        throw new UnauthorizedDomainError(
          "Customer portal account is inactive.",
          "INVALID_SESSION",
        );
      case "ROTATED":
        break;
    }

    const { tenant, identity } = result;
    const portalPreferences = await this.resolvePortalPreferences(
      tenant.id,
      identity.customerId,
      identity.id,
      requestId,
    );
    const accessToken = await this.signAccessToken({
      sub: identity.id,
      aud: "retail-erp:portal",
      actorType: "CUSTOMER",
      tenantId: tenant.id,
      customerId: identity.customerId,
      ph: computePasscodeFingerprint(identity.passcodeHash),
      jti: uuidv7(),
    });

    return {
      accessToken,
      refreshToken: nextRawRefresh,
      refreshCookieMaxAgeMs: this.refreshTtlMs,
      expiresInSeconds: this.accessTtlSeconds,
      audience: "retail-erp:portal",
      actorType: "CUSTOMER",
      user: {
        id: identity.id,
        email: identity.email,
        fullName: identity.customerName,
        phone: identity.phone,
      },
      tenant: toAuthTenantSummary(tenant),
      customer: {
        id: identity.customerId,
        code: identity.customerCode,
        name: identity.customerName,
        phone: identity.phone,
      },
      memberships: [],
      permissions: [],
      portalPreferences,
    };
  }

  private async buildStaffTenantSession(input: {
    readonly user: {
      readonly id: string;
      readonly email: string;
      readonly fullName: string;
      readonly platformRole: "NONE" | "SUPER_ADMIN";
      readonly tokenVersion: number;
    };
    readonly membership: StaffMembershipSummary;
    readonly memberships: readonly StaffMembershipSummary[];
    readonly preferences: SerializedUserPreferences;
    readonly requestId: string;
    readonly auditAction: string;
    readonly sessionKind?: "PASSWORD" | "POS_PIN";
    readonly posTerminalId?: string;
    readonly terminalBranchId?: string;
    readonly cashDrawerId?: string;
  }): Promise<AuthSessionResult> {
    const authz: StaffAuthorizationRecord = await this.authRepo.resolveStaffAuthorization(
      input.membership.tenantId,
      input.user.id,
      input.membership.membershipId,
      input.requestId,
    );

    const isPinSession = input.sessionKind === "POS_PIN";
    let effectivePermissions: readonly string[];
    let effectiveBranchId: string | undefined;
    let effectiveAllowedBranches: readonly string[] | undefined;

    if (isPinSession) {
      if (input.terminalBranchId) {
        const posAuthz = resolvePosPinTerminalPermissions(
          authz,
          input.membership.isOwner,
          input.terminalBranchId,
          POS_PIN_ALLOWED_PERMISSION_SET,
        );
        if (!posAuthz.hasBranchAccess) {
          throw new ForbiddenDomainError(
            "Staff member does not have access to this POS terminal's branch.",
            "TERMINAL_BRANCH_ACCESS_DENIED",
          );
        }
        effectivePermissions = posAuthz.permissions;
        effectiveBranchId = input.terminalBranchId;
        effectiveAllowedBranches = [input.terminalBranchId];
      } else {
        effectivePermissions = authz.permissions.filter((p) =>
          POS_PIN_ALLOWED_PERMISSION_SET.has(p),
        );
        effectiveBranchId = undefined;
        effectiveAllowedBranches = [];
      }
    } else {
      const effective = resolveEffectivePasswordStaffAuthz(authz, input.membership.isOwner);
      effectivePermissions = effective.permissions;
      effectiveBranchId = effective.branchId;
      effectiveAllowedBranches = effective.allowedBranchIds;
    }
    const effectiveRefreshTtlMs = isPinSession ? this.posRefreshTtlMs : this.refreshTtlMs;

    const rawRefresh = this.passwordHasher.generateOpaqueToken(48);
    const nowMs = Date.now();
    await this.authRepo.createStaffRefreshToken({
      id: uuidv7(),
      userId: input.user.id,
      tenantId: input.membership.tenantId,
      actorAudience: "STAFF",
      sessionKind: isPinSession ? "POS_PIN" : "PASSWORD",
      posTerminalId: input.posTerminalId ?? null,
      tokenFamilyId: uuidv7(),
      tokenHash: this.passwordHasher.sha256Hex(rawRefresh),
      expiresAt: new Date(nowMs + effectiveRefreshTtlMs),
      familyExpiresAt: new Date(nowMs + this.refreshMaxLifetimeMs),
    });

    await this.recordSystemTenantAudit({
      tenantId: input.membership.tenantId,
      actorId: input.user.id,
      action: input.auditAction,
      entityType: "USER",
      entityId: input.user.id,
      newValues: {
        membershipId: input.membership.membershipId,
        sessionKind: isPinSession ? "POS_PIN" : "PASSWORD",
        ...(input.posTerminalId ? { terminalId: input.posTerminalId } : {}),
      },
      requestId: input.requestId,
    });

    const accessToken = await this.signAccessToken({
      sub: input.user.id,
      aud: "retail-erp:staff",
      actorType: "STAFF",
      tenantId: input.membership.tenantId,
      membershipId: input.membership.membershipId,
      sessionKind: isPinSession ? "POS_PIN" : "PASSWORD",
      ...(input.posTerminalId ? { terminalId: input.posTerminalId } : {}),
      tv: input.user.tokenVersion,
      jti: uuidv7(),
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      csrfToken: this.passwordHasher.generateOpaqueToken(32),
      refreshCookieMaxAgeMs: effectiveRefreshTtlMs,
      expiresInSeconds: this.accessTtlSeconds,
      audience: "retail-erp:staff",
      actorType: "STAFF",
      user: input.user,
      tenant: toTenantSummary(input.membership),
      customer: null,
      branchId: effectiveBranchId,
      allowedBranchIds: effectiveAllowedBranches,
      maxDiscountPercent: authz.maxDiscountPercent,
      sessionKind: isPinSession ? "POS_PIN" : "PASSWORD",
      terminalId: input.posTerminalId ?? null,
      cashDrawerId: input.cashDrawerId ?? null,
      memberships: input.memberships,
      permissions: effectivePermissions,
      preferences: input.preferences,
    };
  }

  private async resolveStaffPreferences(user: StaffUserRecord): Promise<SerializedUserPreferences> {
    if (user.preference) {
      return serializeUserPreferences(user.preference);
    }
    if (typeof this.authRepo.ensureStaffUserPreferences === "function") {
      const created = await this.authRepo.ensureStaffUserPreferences(user.id);
      if (created) {
        return serializeUserPreferences(created);
      }
    }
    return {
      navigationLayout: "DRAWER",
      themeMode: "LIGHT",
      locale: "EN",
      tableDensity: "COMFORTABLE",
      sidebarCollapsed: false,
      updatedAt: new Date(0).toISOString(),
    };
  }

  private async resolvePortalPreferences(
    tenantId: string,
    customerId: string,
    customerUserId: string,
    requestId: string,
  ): Promise<SerializedPortalPreferences> {
    if (typeof this.authRepo.ensureCustomerPortalPreferences === "function") {
      const pref = await this.authRepo.ensureCustomerPortalPreferences(
        tenantId,
        customerId,
        customerUserId,
        requestId,
      );
      if (pref) {
        return serializePortalPreferences(pref);
      }
    }
    return {
      themeMode: "LIGHT",
      locale: "EN",
      updatedAt: new Date(0).toISOString(),
    };
  }

  private async recordSystemTenantAudit(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly action: string;
    readonly entityType: string;
    readonly entityId: string;
    readonly newValues: Record<string, unknown>;
    readonly requestId: string;
  }): Promise<void> {
    await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId: input.tenantId,
        actorId: input.actorId,
        requestId: input.requestId,
      },
      async () => {
        await this.auditLogsFacade.recordInCurrentTx({
          tenantId: input.tenantId,
          actorId: input.actorId,
          actorType: "SYSTEM",
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          newValues: input.newValues,
          requestId: input.requestId,
        });
      },
    );
  }

  private async verifyAndClaimTotpOrThrow(
    userId: string,
    mfaSecretEnc: string,
    mfaCode: string,
  ): Promise<void> {
    const matchedCounter = this.totpMfa.verifyEncryptedTotpWithCounter(mfaSecretEnc, mfaCode);
    const claimed =
      matchedCounter !== null && (await this.authRepo.claimTotpCounter(userId, matchedCounter));
    if (!claimed) {
      const lockedNow = await this.authRepo.recordStaffFailedLogin(
        userId,
        MAX_FAILED_ATTEMPTS,
        LOCKOUT_MINUTES,
      );
      if (lockedNow) {
        throw new AccountLockedDomainError(
          "Account has been locked for 15 minutes due to repeated failed attempts.",
        );
      }
      throw new UnauthorizedDomainError("Invalid TOTP authenticator code.", "INVALID_MFA_CODE");
    }
  }

  private async signAccessToken(
    payload: JwtClaimsPayload & { readonly tv?: number },
  ): Promise<string> {
    const secret = this.configService.get<string>("JWT_ACCESS_SECRET");
    if (!secret) {
      throw new Error("JWT_ACCESS_SECRET must be configured.");
    }
    return this.jwtService.signAsync(payload, {
      secret,
      issuer: "retail-erp-api",
      expiresIn: `${this.accessTtlSeconds}s`,
    });
  }

  private getRequestId(): string {
    return requestCorrelationStorage.getStore()?.requestId ?? uuidv7();
  }
}

function toTenantSummary(m: StaffMembershipSummary): AuthTenantSummary {
  return {
    id: m.tenantId,
    slug: m.tenantSlug,
    domainCode: m.tenantDomainCode,
    name: m.tenantName,
    nameSecondary: m.tenantNameSecondary,
    status: m.tenantStatus,
    workspaceMode: m.workspaceMode,
    organizationGroupSlug: m.organizationGroupSlug,
    defaultCurrency: m.defaultCurrency,
    currencyScale: m.currencyScale,
    timezone: m.timezone,
  };
}

function toAuthTenantSummary(t: TenantSummaryRecord): AuthTenantSummary {
  return {
    id: t.id,
    slug: t.slug,
    domainCode: t.domainCode,
    name: t.name,
    nameSecondary: t.nameSecondary,
    status: t.status,
    workspaceMode: t.workspaceMode,
    organizationGroupSlug: t.organizationGroupSlug,
    defaultCurrency: t.defaultCurrency,
    currencyScale: t.currencyScale,
    timezone: t.timezone,
  };
}

function serializeUserPreferences(pref: AuthUserPreferencesRecord): SerializedUserPreferences {
  return {
    navigationLayout: pref.navigationLayout,
    themeMode: pref.themeMode,
    locale: pref.locale,
    tableDensity: pref.tableDensity,
    sidebarCollapsed: pref.sidebarCollapsed,
    updatedAt: pref.updatedAt.toISOString(),
  };
}

function serializePortalPreferences(
  pref: AuthPortalPreferencesRecord,
): SerializedPortalPreferences {
  return {
    themeMode: pref.themeMode,
    locale: pref.locale,
    updatedAt: pref.updatedAt.toISOString(),
  };
}
