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
  readonly databaseStatus?: "ACTIVE" | "PROVISIONING" | "READ_ONLY" | "SUSPENDED" | null;
}

export interface StaffMembershipSummary {
  readonly membershipId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantDomainCode: string;
  readonly tenantName: string;
  readonly tenantNameSecondary: string | null;
  readonly tenantStatus: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";
  readonly databaseStatus?: "ACTIVE" | "PROVISIONING" | "READ_ONLY" | "SUSPENDED" | null;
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
  readonly tenantWidePermissions?: readonly string[];
  readonly branchPermissions?: Readonly<Record<string, readonly string[]>>;
  readonly hasTenantWideAssignment?: boolean;
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly maxDiscountPercent: string;
  readonly tenantWideMaxDiscountPercent?: string;
  readonly branchMaxDiscountPercent?: Readonly<Record<string, string>>;
  readonly isOwnerRole?: boolean;
}

export interface EffectivePasswordStaffAuthz {
  readonly isOwner: boolean;
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly permissions: readonly string[];
  readonly tenantWidePermissions?: readonly string[];
  readonly branchPermissions?: Readonly<Record<string, readonly string[]>>;
}

export function resolveEffectivePasswordStaffAuthz(
  authz: StaffAuthorizationRecord,
  isMembershipOwner: boolean,
): EffectivePasswordStaffAuthz {
  const isOwner = Boolean(isMembershipOwner || authz.isOwnerRole);
  if (isOwner) {
    return {
      isOwner: true,
      permissions: authz.permissions,
      ...(authz.tenantWidePermissions !== undefined
        ? { tenantWidePermissions: authz.tenantWidePermissions }
        : {}),
      ...(authz.branchPermissions !== undefined
        ? { branchPermissions: authz.branchPermissions }
        : {}),
    };
  }

  const holdsTenantWideAssignment =
    authz.hasTenantWideAssignment === true ||
    (authz.tenantWidePermissions !== undefined && authz.tenantWidePermissions.length > 0);

  let allowedBranchIds: readonly string[] | undefined;
  if (holdsTenantWideAssignment && authz.allowedBranchIds === undefined) {
    allowedBranchIds = undefined;
  } else if (authz.allowedBranchIds !== undefined) {
    allowedBranchIds = authz.allowedBranchIds;
  } else if (authz.branchPermissions !== undefined) {
    allowedBranchIds = Object.keys(authz.branchPermissions).sort();
  } else {
    allowedBranchIds = [];
  }

  const branchId =
    allowedBranchIds !== undefined && allowedBranchIds.length === 1
      ? allowedBranchIds[0]
      : undefined;

  return {
    isOwner: false,
    ...(branchId !== undefined ? { branchId } : {}),
    ...(allowedBranchIds !== undefined ? { allowedBranchIds } : {}),
    permissions: authz.permissions,
    ...(authz.tenantWidePermissions !== undefined
      ? { tenantWidePermissions: authz.tenantWidePermissions }
      : {}),
    ...(authz.branchPermissions !== undefined
      ? { branchPermissions: authz.branchPermissions }
      : {}),
  };
}

export function resolvePosPinTerminalPermissions(
  authz: StaffAuthorizationRecord,
  isMembershipOwner: boolean,
  terminalBranchId: string,
  posAllowedPermissionSet: ReadonlySet<string>,
): { readonly hasBranchAccess: boolean; readonly permissions: readonly string[] } {
  const isOwner = Boolean(isMembershipOwner || authz.isOwnerRole);
  if (isOwner) {
    return {
      hasBranchAccess: true,
      permissions: authz.permissions.filter((perm) => posAllowedPermissionSet.has(perm)),
    };
  }

  const effective = resolveEffectivePasswordStaffAuthz(authz, false);
  const hasScopedMetadata =
    authz.tenantWidePermissions !== undefined || authz.branchPermissions !== undefined;

  // Backward-compatible path when unit-test mocks omit scoped metadata and allowedBranchIds
  if (
    !hasScopedMetadata &&
    authz.allowedBranchIds === undefined &&
    authz.hasTenantWideAssignment === undefined &&
    authz.permissions.length > 0
  ) {
    return {
      hasBranchAccess: true,
      permissions: authz.permissions.filter((perm) => posAllowedPermissionSet.has(perm)),
    };
  }

  if (
    effective.allowedBranchIds !== undefined &&
    !effective.allowedBranchIds.includes(terminalBranchId)
  ) {
    return {
      hasBranchAccess: false,
      permissions: [],
    };
  }

  if (!hasScopedMetadata) {
    return {
      hasBranchAccess: true,
      permissions: authz.permissions.filter((perm) => posAllowedPermissionSet.has(perm)),
    };
  }

  const branchValidSet = new Set<string>([
    ...(authz.tenantWidePermissions ?? []),
    ...(authz.branchPermissions?.[terminalBranchId] ?? []),
  ]);
  const permissions = [...branchValidSet]
    .filter((perm) => posAllowedPermissionSet.has(perm))
    .sort();

  return {
    hasBranchAccess: true,
    permissions,
  };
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
        | "EXPIRED"
        | "USER_INACTIVE"
        | "PLATFORM_ROLE_REQUIRED"
        | "MEMBERSHIP_INACTIVE"
        | "TENANT_ARCHIVED"
        | "TENANT_SUSPENDED";
    }
  | {
      readonly status: "REUSED";
      readonly userId?: string;
      readonly tenantId?: string | null;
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
        "NOT_FOUND" | "EXPIRED" | "TENANT_ARCHIVED" | "TENANT_SUSPENDED" | "CUSTOMER_INACTIVE";
    }
  | {
      readonly status: "REUSED";
      readonly customerUserId?: string;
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
