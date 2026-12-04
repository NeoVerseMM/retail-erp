export type WorkspaceModeValue = "LIVE" | "UAT" | "DEMO";

export interface AuthUserPreferencesRecord {
  readonly navigationLayout: "DRAWER" | "TOP_MENU";
  readonly themeMode: "LIGHT" | "DARK" | "SYSTEM";
  readonly locale: "EN" | "MY";
  readonly tableDensity: "COMFORTABLE" | "COMPACT";
  readonly sidebarCollapsed: boolean;
  readonly updatedAt: Date;
}

export interface AuthPortalPreferencesRecord {
  readonly themeMode: "LIGHT" | "DARK" | "SYSTEM";
  readonly locale: "EN" | "MY";
  readonly updatedAt: Date;
}

export interface TenantSummaryRecord {
  readonly id: string;
  readonly slug: string;
  readonly domainCode: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";
  readonly workspaceMode: WorkspaceModeValue;
  readonly organizationGroupSlug: string | null;
  readonly isArchivedWorkspace: boolean;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly timezone: string;
}

export interface StaffMembershipSummary {
  readonly membershipId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantDomainCode: string;
  readonly tenantName: string;
  readonly tenantNameSecondary: string | null;
  readonly tenantStatus: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";
  readonly workspaceMode: WorkspaceModeValue;
  readonly organizationGroupSlug: string | null;
  readonly isArchivedWorkspace: boolean;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly timezone: string;
  readonly isOwner: boolean;
  readonly status: "INVITED" | "ACTIVE" | "SUSPENDED";
}

export interface StaffUserRecord {
  readonly id: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly fullName: string;
  readonly platformRole: "NONE" | "SUPER_ADMIN";
  readonly mfaSecretEnc: string | null;
  readonly tokenVersion: number;
  readonly isActive: boolean;
  readonly failedLoginAttempts: number;
  readonly lockedUntil: Date | null;
  readonly preference: AuthUserPreferencesRecord | null;
  readonly memberships: readonly StaffMembershipSummary[];
}

export interface StaffAuthorizationRecord {
  readonly permissions: readonly string[];
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly maxDiscountPercent: string;
  readonly isOwnerRole?: boolean;
}

export interface StaffRefreshTokenRecord {
  readonly id: string;
  readonly userId: string;
  readonly tenantId: string | null;
  readonly actorAudience: "STAFF" | "PLATFORM";
  readonly sessionKind: "PASSWORD" | "POS_PIN";
  readonly posTerminalId: string | null;
  readonly tokenFamilyId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly familyExpiresAt: Date;
  readonly revokedAt: Date | null;
  readonly replacedById: string | null;
}

export type ConsumeStaffRefreshResult =
  | {
      readonly status:
        | "NOT_FOUND"
        | "REUSED"
        | "EXPIRED"
        | "USER_INACTIVE"
        | "PLATFORM_ROLE_REQUIRED"
        | "MEMBERSHIP_INACTIVE"
        | "TENANT_ARCHIVED"
        | "TENANT_SUSPENDED";
    }
  | {
      readonly status: "ROTATED";
      readonly actorAudience: "STAFF" | "PLATFORM";
      readonly sessionKind: "PASSWORD" | "POS_PIN";
      readonly posTerminalId: string | null;
      readonly tenantId: string | null;
      readonly user: StaffUserRecord;
      readonly membership: StaffMembershipSummary | null;
    };

export interface CustomerPortalLookupRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly customerId: string;
  readonly phone: string;
  readonly email: string | null;
  readonly customerName: string;
  readonly customerCode: string;
  readonly passcodeHash: string;
  readonly isUserActive: boolean;
  readonly isCustomerActive: boolean;
  readonly isCustomerArchived: boolean;
  readonly failedLoginAttempts: number;
  readonly lockedUntil: Date | null;
}

export interface CustomerRefreshTokenRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly customerUserId: string;
  readonly customerId: string;
  readonly tokenFamilyId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly familyExpiresAt: Date;
  readonly revokedAt: Date | null;
  readonly replacedById: string | null;
}

export type ConsumeCustomerRefreshResult =
  | {
      readonly status:
        | "NOT_FOUND"
        | "REUSED"
        | "EXPIRED"
        | "TENANT_ARCHIVED"
        | "TENANT_SUSPENDED"
        | "CUSTOMER_INACTIVE";
    }
  | {
      readonly status: "ROTATED";
      readonly tenant: TenantSummaryRecord;
      readonly identity: CustomerPortalLookupRecord;
    };

export interface AuthRepositoryPort {
  findStaffUserByEmail(email: string): Promise<StaffUserRecord | null>;
  findStaffUserById(userId: string): Promise<StaffUserRecord | null>;
  recordStaffFailedLogin(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<boolean>;
  resetStaffFailedLogin(userId: string): Promise<void>;
  claimTotpCounter(userId: string, counter: number): Promise<boolean>;
  recordPlatformLoginAudit(
    actorUserId: string,
    requestId: string,
    ipAddress: string | null,
  ): Promise<void>;
  findTenantByDomainCode(domainCode: string): Promise<TenantSummaryRecord | null>;
  findTenantById(tenantId: string): Promise<TenantSummaryRecord | null>;
  resolveStaffAuthorization(
    tenantId: string,
    userId: string,
    membershipId: string,
    requestId: string,
  ): Promise<StaffAuthorizationRecord>;
  createStaffRefreshToken(input: {
    readonly id: string;
    readonly userId: string;
    readonly tenantId: string | null;
    readonly actorAudience: "STAFF" | "PLATFORM";
    readonly sessionKind?: "PASSWORD" | "POS_PIN";
    readonly posTerminalId?: string | null;
    readonly tokenFamilyId: string;
    readonly tokenHash: string;
    readonly expiresAt: Date;
    readonly familyExpiresAt: Date;
  }): Promise<void>;
  consumeAndRotateStaffRefreshToken(input: {
    readonly tokenHash: string;
    readonly nextId: string;
    readonly nextTokenHash: string;
    readonly expiresAt: Date;
    readonly posExpiresAt?: Date;
  }): Promise<ConsumeStaffRefreshResult>;
  findStaffRefreshTokenByHash(tokenHash: string): Promise<StaffRefreshTokenRecord | null>;
  revokeStaffTokenFamily(tokenFamilyId: string): Promise<void>;

  findCustomerPortalCandidate(
    tenantId: string,
    normalizedPhone: string,
    requestId: string,
  ): Promise<CustomerPortalLookupRecord | null>;
  recordCustomerPortalFailedLogin(
    tenantId: string,
    customerUserId: string,
    maxAttempts: number,
    lockMinutes: number,
    requestId: string,
  ): Promise<boolean>;
  completeCustomerPortalLogin(input: {
    readonly tenantId: string;
    readonly customerUserId: string;
    readonly tokenId: string;
    readonly tokenFamilyId: string;
    readonly tokenHash: string;
    readonly expiresAt: Date;
    readonly familyExpiresAt: Date;
    readonly requestId: string;
  }): Promise<void>;
  consumeAndRotateCustomerRefreshToken(input: {
    readonly tenantId: string;
    readonly tokenHash: string;
    readonly nextId: string;
    readonly nextTokenHash: string;
    readonly expiresAt: Date;
    readonly requestId: string;
  }): Promise<ConsumeCustomerRefreshResult>;
  findCustomerRefreshTokenByHash(
    tenantId: string,
    tokenHash: string,
    requestId: string,
  ): Promise<CustomerRefreshTokenRecord | null>;
  findCustomerPortalIdentityById(
    tenantId: string,
    customerUserId: string,
    customerId: string,
    requestId: string,
  ): Promise<CustomerPortalLookupRecord | null>;
  revokeCustomerTokenFamily(
    tenantId: string,
    tokenFamilyId: string,
    requestId: string,
  ): Promise<void>;
  ensureStaffUserPreferences(userId: string): Promise<AuthUserPreferencesRecord>;
  ensureCustomerPortalPreferences(
    tenantId: string,
    customerId: string,
    customerUserId: string,
    requestId: string,
  ): Promise<AuthPortalPreferencesRecord>;
}

export const AUTH_REPOSITORY_PORT = Symbol("AUTH_REPOSITORY_PORT");
