export interface StaffRoleAssignmentRecord {
  readonly roleId: string;
  readonly roleName: string;
  readonly branchId: string | null;
  readonly branchCode: string | null;
}

export interface TenantStaffMemberRecord {
  readonly membershipId: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly email: string;
  readonly fullName: string;
  readonly phone: string | null;
  readonly isUserActive: boolean;
  readonly isOwner: boolean;
  readonly status: "INVITED" | "ACTIVE" | "SUSPENDED";
  readonly roleAssignments: readonly StaffRoleAssignmentRecord[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface RoleAssignmentInput {
  readonly roleId: string;
  readonly branchId?: string | null;
}

export interface CallerAuthorityRecord {
  readonly isOwner: boolean;
  readonly permissionCodes: readonly string[];
  readonly maxDiscountPercent: string;
}

export interface ValidatedRoleDescriptor {
  readonly id: string;
  readonly name: string;
  readonly isSystem?: boolean;
  readonly permissionCodes: readonly string[];
  readonly maxDiscountPercent: string;
}

export interface StaffInvitationSummaryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly email: string;
  readonly isOwner: boolean;
  readonly roleAssignments: readonly RoleAssignmentInput[];
  readonly invitedById: string;
  readonly expiresAt: Date;
  readonly acceptedAt: Date | null;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
}

export interface AcceptedInvitationResult {
  readonly membershipId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantName: string;
  readonly status: "ACTIVE";
}

export type NavigationLayoutValue = "DRAWER" | "TOP_MENU";
export type ThemePreferenceValue = "LIGHT" | "DARK" | "SYSTEM";
export type AppLocaleValue = "EN" | "MY";
export type TableDensityValue = "COMFORTABLE" | "COMPACT";

export interface UserPreferencesRecord {
  readonly navigationLayout: NavigationLayoutValue;
  readonly themeMode: ThemePreferenceValue;
  readonly locale: AppLocaleValue;
  readonly tableDensity: TableDensityValue;
  readonly sidebarCollapsed: boolean;
  readonly updatedAt: Date;
}

export interface UpdateUserPreferencesInput {
  readonly navigationLayout?: NavigationLayoutValue;
  readonly themeMode?: ThemePreferenceValue;
  readonly locale?: AppLocaleValue;
  readonly tableDensity?: TableDensityValue;
  readonly sidebarCollapsed?: boolean;
}

export interface UserProfileRecord {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly phone: string | null;
  readonly platformRole: "NONE" | "SUPER_ADMIN";
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface UserSecurityCredentialRecord {
  readonly id: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly mfaSecretEnc: string | null;
  readonly platformRole: "NONE" | "SUPER_ADMIN";
  readonly isActive: boolean;
  readonly failedLoginAttempts: number;
  readonly lockedUntil: Date | null;
}

export interface UsersRepositoryPort {
  listPaginated(
    tenantId: string,
    filter: {
      readonly status?: "INVITED" | "ACTIVE" | "SUSPENDED";
      readonly search?: string;
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
    },
  ): Promise<{
    readonly items: readonly TenantStaffMemberRecord[];
    readonly totalItems: number;
  }>;
  findByMembershipId(
    tenantId: string,
    membershipId: string,
  ): Promise<TenantStaffMemberRecord | null>;
  findByTenantAndEmail(tenantId: string, email: string): Promise<TenantStaffMemberRecord | null>;
  findGlobalUserByEmail(email: string): Promise<{
    readonly id: string;
    readonly email: string;
    readonly platformRole: "NONE" | "SUPER_ADMIN";
    readonly isActive: boolean;
  } | null>;
  getCallerAuthority(tenantId: string, membershipId: string): Promise<CallerAuthorityRecord | null>;
  getTenantName(tenantId: string): Promise<string>;
  countActiveOrInvitedMembers(tenantId: string): Promise<number>;
  countPendingActiveInvitations(tenantId: string): Promise<number>;
  countOtherActiveTenantMemberships(userId: string, excludeTenantId: string): Promise<number>;
  countActiveOwners(tenantId: string, excludeMembershipId?: string): Promise<number>;
  getSubscriptionMaxUsers(tenantId: string): Promise<number | null>;
  validateRolesAndBranches(
    roleIds: readonly string[],
    branchIds: readonly string[],
  ): Promise<{
    readonly validRoles: boolean;
    readonly validBranches: boolean;
    readonly roles: readonly ValidatedRoleDescriptor[];
  }>;
  createMember(input: {
    readonly tenantId: string;
    readonly newUser: {
      readonly id: string;
      readonly email: string;
      readonly passwordHash: string;
      readonly fullName: string;
      readonly phone: string | null;
    };
    readonly membershipId: string;
    readonly isOwner: boolean;
    readonly status: "ACTIVE";
    readonly roleAssignments: readonly RoleAssignmentInput[];
  }): Promise<TenantStaffMemberRecord>;
  updateMember(
    tenantId: string,
    membershipId: string,
    userId: string,
    patch: {
      readonly isOwner?: boolean;
      readonly status?: "ACTIVE" | "SUSPENDED";
      readonly roleAssignments?: readonly RoleAssignmentInput[];
    },
  ): Promise<TenantStaffMemberRecord>;
  compensateMemberPlatformUpdate?(input: {
    readonly tenantId: string;
    readonly membershipId: string;
    readonly isOwner: boolean;
    readonly status: "INVITED" | "ACTIVE" | "SUSPENDED";
  }): Promise<void>;
  createStaffInvitation(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly email: string;
    readonly isOwner: boolean;
    readonly roleAssignments: readonly RoleAssignmentInput[];
    readonly tokenHash: string;
    readonly invitedById: string;
    readonly expiresAt: Date;
  }): Promise<StaffInvitationSummaryRecord>;
  listStaffInvitations(tenantId: string): Promise<readonly StaffInvitationSummaryRecord[]>;
  findInvitationTargetByTokenHash(tokenHash: string): Promise<{
    readonly tenantId: string;
    readonly tenantSlug: string;
    readonly tenantName: string;
  } | null>;
  lockAndAcceptInvitationInTenantTx(input: {
    readonly tokenHash: string;
    readonly tenantId: string;
    readonly tenantSlug: string;
    readonly tenantName: string;
    readonly actorUserId: string;
  }): Promise<{
    readonly accepted: AcceptedInvitationResult;
    readonly invitedById: string;
    readonly email: string;
  }>;
  getOrCreateUserPreferences(userId: string): Promise<UserPreferencesRecord>;
  updateUserPreferences(
    userId: string,
    patch: UpdateUserPreferencesInput,
  ): Promise<UserPreferencesRecord>;
  findUserProfile(userId: string): Promise<UserProfileRecord | null>;
  updateUserProfile(
    userId: string,
    patch: {
      readonly fullName?: string;
      readonly phone?: string | null;
    },
    auditContext?: {
      readonly actorType: "STAFF" | "PLATFORM";
      readonly targetTenantId: string | null;
      readonly requestId: string;
    },
  ): Promise<{
    readonly previous: UserProfileRecord;
    readonly current: UserProfileRecord;
  } | null>;
  findUserSecurityCredential(userId: string): Promise<UserSecurityCredentialRecord | null>;
  recordFailedPasswordVerification(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<boolean>;
  updatePasswordAndRevokeOtherSessions(input: {
    readonly userId: string;
    readonly newPasswordHash: string;
    readonly currentRefreshTokenHash?: string;
    readonly actorType?: "STAFF" | "PLATFORM";
    readonly targetTenantId?: string | null;
    readonly requestId?: string;
  }): Promise<number>;
  adminResetUserPasswordAndRevokeAllSessions(input: {
    readonly actorUserId: string;
    readonly targetUserId: string;
    readonly newPasswordHash: string;
    readonly targetTenantId: string;
    readonly requestId: string;
  }): Promise<number>;
  revokeAllUserSessions(input: {
    readonly userId: string;
    readonly actorType?: "STAFF" | "PLATFORM";
    readonly targetTenantId?: string | null;
    readonly requestId?: string;
  }): Promise<number>;
  confirmUserMfaEnrollment(input: {
    readonly userId: string;
    readonly mfaSecretEnc: string;
    readonly initialTotpCounter: number;
    readonly actorType?: "STAFF" | "PLATFORM";
    readonly targetTenantId?: string | null;
    readonly requestId?: string;
  }): Promise<boolean>;
  disableUserMfa(input: {
    readonly userId: string;
    readonly totpCounter: number;
    readonly actorType?: "STAFF" | "PLATFORM";
    readonly targetTenantId?: string | null;
    readonly requestId?: string;
  }): Promise<boolean>;
}

export const USERS_REPOSITORY_PORT = Symbol("USERS_REPOSITORY_PORT");
