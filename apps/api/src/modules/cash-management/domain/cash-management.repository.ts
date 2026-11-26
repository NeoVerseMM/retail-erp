import type { CashCountType, CashMovementTypeValue } from "./cash-calculator.js";
import type { ApprovalActionType } from "./approval-binding.js";

export type CashierSessionStatusValue = "OPEN" | "CLOSED" | "REVIEWED";
export type CashierCloseReasonValue = "HANDOVER" | "END_OF_DAY";

export interface CashDenominationRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly currencyCode: string;
  readonly value: string;
  readonly isActive: boolean;
  readonly sortOrder: number;
}

export interface CashDrawerRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PosTerminalRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly cashDrawerId: string;
  readonly cashDrawerCode: string;
  readonly cashDrawerName: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly registeredById: string;
  readonly revokedAt: Date | null;
  readonly revokedById: string | null;
  readonly lastSeenAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PosTerminalAuthRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly cashDrawerId: string;
  readonly name: string;
  readonly deviceTokenHash: string;
  readonly isActive: boolean;
  readonly branchActive: boolean;
  readonly drawerActive: boolean;
}

export interface StaffPosCredentialRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly membershipId: string;
  readonly userId: string;
  readonly pinHash: string;
  readonly pinSetAt: Date;
  readonly failedAttempts: number;
  readonly lockedUntil: Date | null;
  readonly isActive: boolean;
}

export interface PinRosterMember {
  readonly membershipId: string;
  readonly userId: string;
  readonly displayName: string;
}

export interface CashierSessionRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly cashDrawerId: string;
  readonly cashDrawerCode: string;
  readonly cashDrawerName: string;
  readonly posTerminalId: string | null;
  readonly sessionNumber: string;
  readonly businessDate: string;
  readonly status: CashierSessionStatusValue;
  readonly cashierUserId: string;
  readonly cashierMembershipId: string;
  readonly cashierName: string;
  readonly openedAt: Date;
  readonly openingCountId: string | null;
  readonly openingFloat: string;
  readonly handoverFromSessionId: string | null;
  readonly handoverDifference: string | null;
  readonly handoverNote: string | null;
  readonly closeReason: CashierCloseReasonValue | null;
  readonly closedAt: Date | null;
  readonly closedById: string | null;
  readonly closingCountId: string | null;
  readonly expectedClosingCash: string | null;
  readonly actualClosingCash: string | null;
  readonly cashVariance: string | null;
  readonly varianceReason: string | null;
  readonly reviewedAt: Date | null;
  readonly reviewedById: string | null;
  readonly reviewNotes: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CashCountLineRecord {
  readonly id: string;
  readonly denominationValue: string;
  readonly quantity: number;
  readonly lineTotal: string;
}

export interface CashCountRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly cashierSessionId: string;
  readonly countType: CashCountType;
  readonly currencyCode: string;
  readonly totalAmount: string;
  readonly countedById: string;
  readonly countedAt: Date;
  readonly notes: string | null;
  readonly lines: readonly CashCountLineRecord[];
}

export interface CashMovementRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly cashierSessionId: string;
  readonly movementType: CashMovementTypeValue;
  readonly direction: "IN" | "OUT";
  readonly amount: string;
  readonly sourceType: string;
  readonly sourceId: string;
  readonly reason: string | null;
  readonly actorId: string;
  readonly approvedById: string | null;
  readonly occurredAt: Date;
}

export interface PaymentMethodSummaryRow {
  readonly paymentMethod: string;
  readonly count: number;
  readonly totalAmount: string;
}

export interface CashierSessionSummaryData {
  readonly session: CashierSessionRecord;
  readonly counts: readonly CashCountRecord[];
  readonly movements: readonly CashMovementRecord[];
  readonly paymentsByMethod: readonly PaymentMethodSummaryRow[];
  readonly salesCount: number;
  readonly salesTotal: string;
}

export interface ManagerApprovalRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly action: string;
  readonly bindingHash: string;
  readonly tokenHash: string;
  readonly reason: string;
  readonly requestedById: string;
  readonly approvedById: string;
  readonly expiresAt: Date;
  readonly consumedAt: Date | null;
  readonly consumedEntityType: string | null;
  readonly consumedEntityId: string | null;
}

export interface StaffBranchAuthzSnapshot {
  readonly hasBranchAccess: boolean;
  readonly permissions: readonly string[];
  readonly maxDiscountPercent: string;
}

export interface PlatformUserSnapshot {
  readonly userId: string;
  readonly email: string;
  readonly fullName: string;
  readonly passwordHash: string;
  readonly isUserActive: boolean;
  readonly membershipId: string | null;
  readonly membershipStatus: string | null;
}

export interface ListCashierSessionsFilter {
  readonly tenantId: string;
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly cashierUserId?: string;
  readonly status?: CashierSessionStatusValue;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly page: number;
  readonly limit: number;
}

export interface CashManagementRepositoryPort {
  // Denominations
  listDenominations(
    tenantId: string,
    currencyCode: string,
  ): Promise<readonly CashDenominationRecord[]>;
  ensureDefaultDenominations(
    tenantId: string,
    currencyCode: string,
    values: readonly number[],
  ): Promise<readonly CashDenominationRecord[]>;
  replaceDenominations(
    tenantId: string,
    currencyCode: string,
    items: ReadonlyArray<{
      readonly value: string;
      readonly isActive: boolean;
      readonly sortOrder: number;
    }>,
  ): Promise<readonly CashDenominationRecord[]>;

  // Drawers
  listDrawers(
    tenantId: string,
    filter: {
      readonly branchId?: string;
      readonly allowedBranchIds?: readonly string[];
      readonly includeInactive?: boolean;
    },
  ): Promise<readonly CashDrawerRecord[]>;
  findDrawerById(tenantId: string, drawerId: string): Promise<CashDrawerRecord | null>;
  createDrawer(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly code: string;
    readonly name: string;
    readonly isActive: boolean;
  }): Promise<CashDrawerRecord>;
  updateDrawer(
    tenantId: string,
    drawerId: string,
    patch: { readonly name?: string; readonly isActive?: boolean },
  ): Promise<CashDrawerRecord>;

  // Terminals
  listTerminals(
    tenantId: string,
    filter: {
      readonly branchId?: string;
      readonly allowedBranchIds?: readonly string[];
      readonly includeRevoked?: boolean;
    },
  ): Promise<readonly PosTerminalRecord[]>;
  findTerminalById(tenantId: string, terminalId: string): Promise<PosTerminalRecord | null>;
  findTerminalForAuth(tenantId: string, terminalId: string): Promise<PosTerminalAuthRecord | null>;
  createTerminal(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly cashDrawerId: string;
    readonly name: string;
    readonly deviceTokenHash: string;
    readonly registeredById: string;
  }): Promise<PosTerminalRecord>;
  revokeTerminal(
    tenantId: string,
    terminalId: string,
    revokedById: string,
    now: Date,
  ): Promise<PosTerminalRecord>;
  touchTerminalLastSeen(tenantId: string, terminalId: string, now: Date): Promise<void>;

  // PIN Credentials
  findCredentialByMembershipId(
    tenantId: string,
    membershipId: string,
  ): Promise<StaffPosCredentialRecord | null>;
  lockCredentialByMembershipId(
    tenantId: string,
    membershipId: string,
  ): Promise<StaffPosCredentialRecord | null>;
  upsertCredential(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly membershipId: string;
    readonly userId: string;
    readonly pinHash: string;
    readonly now: Date;
  }): Promise<StaffPosCredentialRecord>;
  deactivateCredential(tenantId: string, membershipId: string): Promise<boolean>;
  recordPinFailedAttempt(
    tenantId: string,
    membershipId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<void>;
  resetPinFailedAttempts(tenantId: string, membershipId: string): Promise<void>;
  listActiveCredentialMemberships(
    tenantId: string,
  ): Promise<ReadonlyArray<{ readonly membershipId: string; readonly userId: string }>>;

  // Platform lookups
  findPlatformMembershipSnapshot(
    tenantId: string,
    membershipId: string,
  ): Promise<PlatformUserSnapshot | null>;
  findPlatformUserById(userId: string): Promise<{
    readonly id: string;
    readonly passwordHash: string;
    readonly isActive: boolean;
  } | null>;
  findPlatformMembershipsByIds(
    tenantId: string,
    membershipIds: readonly string[],
  ): Promise<
    ReadonlyMap<
      string,
      {
        readonly userId: string;
        readonly fullName: string;
        readonly isActive: boolean;
        readonly status: string;
      }
    >
  >;
  findPlatformUserNamesByIds(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  findTenantDomainCode(tenantId: string): Promise<string | null>;
  getStaffBranchAuthz(
    tenantId: string,
    membershipId: string,
    branchId: string,
  ): Promise<StaffBranchAuthzSnapshot>;
  assertActiveBranchExists(tenantId: string, branchId: string): Promise<void>;

  // Cashier Sessions & Movements
  findOpenSessionForUserInBranch(
    tenantId: string,
    branchId: string,
    userId: string,
    lockShare?: boolean,
  ): Promise<CashierSessionRecord | null>;
  findOpenSessionForDrawer(
    tenantId: string,
    drawerId: string,
  ): Promise<CashierSessionRecord | null>;
  findLatestHandoverPendingSession(
    tenantId: string,
    drawerId: string,
  ): Promise<CashierSessionRecord | null>;
  lockSessionById(
    tenantId: string,
    sessionId: string,
    shareOnly?: boolean,
  ): Promise<CashierSessionRecord | null>;
  findSessionById(tenantId: string, sessionId: string): Promise<CashierSessionRecord | null>;
  listSessions(
    filter: ListCashierSessionsFilter,
  ): Promise<{ readonly items: readonly CashierSessionRecord[]; readonly totalItems: number }>;
  createSessionWithOpeningCount(input: {
    readonly sessionId: string;
    readonly countId: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly cashDrawerId: string;
    readonly posTerminalId: string | null;
    readonly sessionNumber: string;
    readonly businessDate: Date;
    readonly cashierUserId: string;
    readonly cashierMembershipId: string;
    readonly openedAt: Date;
    readonly openingFloat: string;
    readonly currencyCode: string;
    readonly handoverFromSessionId: string | null;
    readonly handoverDifference: string | null;
    readonly handoverNote: string | null;
    readonly countLines: ReadonlyArray<{
      readonly id: string;
      readonly denominationValue: string;
      readonly quantity: number;
      readonly lineTotal: string;
    }>;
  }): Promise<CashierSessionRecord>;
  listMovementsForSession(
    tenantId: string,
    sessionId: string,
  ): Promise<readonly CashMovementRecord[]>;
  createCashMovement(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly cashierSessionId: string;
    readonly movementType: CashMovementTypeValue;
    readonly direction: "IN" | "OUT";
    readonly amount: string;
    readonly sourceType: string;
    readonly sourceId: string;
    readonly reason: string | null;
    readonly actorId: string;
    readonly approvedById: string | null;
    readonly occurredAt: Date;
  }): Promise<CashMovementRecord>;
  closeSessionWithCount(input: {
    readonly tenantId: string;
    readonly sessionId: string;
    readonly countId: string;
    readonly closeReason: CashierCloseReasonValue;
    readonly closedAt: Date;
    readonly closedById: string;
    readonly currencyCode: string;
    readonly expectedClosingCash: string;
    readonly actualClosingCash: string;
    readonly cashVariance: string;
    readonly varianceReason: string | null;
    readonly countLines: ReadonlyArray<{
      readonly id: string;
      readonly denominationValue: string;
      readonly quantity: number;
      readonly lineTotal: string;
    }>;
  }): Promise<CashierSessionRecord>;
  reviewSession(input: {
    readonly tenantId: string;
    readonly sessionId: string;
    readonly reviewedById: string;
    readonly reviewedAt: Date;
    readonly reviewNotes: string | null;
  }): Promise<CashierSessionRecord>;
  applyClosingCorrection(input: {
    readonly tenantId: string;
    readonly sessionId: string;
    readonly countId: string;
    readonly countedById: string;
    readonly countedAt: Date;
    readonly currencyCode: string;
    readonly actualClosingCash: string;
    readonly cashVariance: string;
    readonly reason: string;
    readonly countLines: ReadonlyArray<{
      readonly id: string;
      readonly denominationValue: string;
      readonly quantity: number;
      readonly lineTotal: string;
    }>;
  }): Promise<CashierSessionRecord>;
  getSessionSummaryData(
    tenantId: string,
    sessionId: string,
  ): Promise<CashierSessionSummaryData | null>;

  // Manager Approvals
  createApproval(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly action: ApprovalActionType;
    readonly bindingHash: string;
    readonly tokenHash: string;
    readonly reason: string;
    readonly requestedById: string;
    readonly approvedById: string;
    readonly expiresAt: Date;
  }): Promise<void>;
  lockApprovalByTokenHash(
    tenantId: string,
    tokenHash: string,
  ): Promise<ManagerApprovalRecord | null>;
  consumeApproval(
    tenantId: string,
    approvalId: string,
    consumedAt: Date,
    entityType: string,
    entityId: string,
  ): Promise<void>;
}

export const CASH_MANAGEMENT_REPOSITORY_PORT = Symbol("CASH_MANAGEMENT_REPOSITORY_PORT");
