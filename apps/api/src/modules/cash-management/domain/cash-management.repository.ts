import type {
  CashCountType,
  CashMovementTypeValue,
  OpeningFloatSuggestionSource,
  ReviewDecisionValue,
} from "./cash-calculator.js";
import type { ApprovalActionType } from "./approval-binding.js";
import type {
  DailyClosingCashierSummary,
  DailyClosingManagerReviewStatusValue,
  DailyClosingPaymentMethodTotal,
  DailyClosingSessionInput,
  DailyClosingStatusValue,
} from "./daily-closing-calculator.js";

export type CashierSessionStatusValue = "OPEN" | "CLOSED" | "REVIEWED" | "REJECTED";
export type CashierCloseReasonValue = "HANDOVER" | "END_OF_DAY";
export type { OpeningFloatSuggestionSource, ReviewDecisionValue };

export interface CashDrawerRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly code: string;
  readonly name: string;
  readonly defaultOpeningFloat: string;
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

export interface ActiveDrawerSessionSummary {
  readonly sessionId: string;
  readonly sessionNumber: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly cashDrawerId: string;
  readonly cashDrawerCode: string;
  readonly cashDrawerName: string;
  readonly cashierUserId: string;
  readonly cashierName: string;
  readonly businessDate: string;
  readonly openedAt: Date;
  readonly isCurrentUser: boolean;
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
  readonly openingNote: string | null;
  readonly designatedNextFloat: string | null;
  readonly floatOverrideReason: string | null;
  readonly handoverFromSessionId: string | null;
  readonly handoverExpectedAmount: string | null;
  readonly handoverDifference: string | null;
  readonly handoverNote: string | null;
  readonly handoverAcknowledgedByOutgoingAt: Date | null;
  readonly handoverAcknowledgedByIncomingAt: Date | null;
  readonly closeReason: CashierCloseReasonValue | null;
  readonly closedAt: Date | null;
  readonly closedById: string | null;
  readonly closingCountId: string | null;
  readonly expectedClosingCash: string | null;
  readonly actualClosingCash: string | null;
  readonly cashVariance: string | null;
  readonly varianceReason: string | null;
  readonly closingNote: string | null;
  readonly reviewedAt: Date | null;
  readonly reviewedById: string | null;
  readonly reviewedByName: string | null;
  readonly reviewDecision: ReviewDecisionValue | null;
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

export interface StaffAuthoritySnapshot {
  readonly isOwner: boolean;
  readonly hasOwnerSystemRole: boolean;
  readonly permissionCodes: readonly string[];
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
    readonly defaultOpeningFloat: string;
    readonly isActive: boolean;
  }): Promise<CashDrawerRecord>;
  updateDrawer(
    tenantId: string,
    drawerId: string,
    patch: {
      readonly name?: string;
      readonly defaultOpeningFloat?: string;
      readonly isActive?: boolean;
    },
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
    readonly lockedUntil: Date | null;
  } | null>;
  recordPlatformUserFailedAttempt(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<boolean>;
  resetPlatformUserFailedAttempts(userId: string): Promise<void>;
  revokeUserPosPinRefreshTokens?(tenantId: string, userId: string): Promise<void>;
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
  getBatchStaffBranchAuthz?(
    tenantId: string,
    membershipIds: readonly string[],
    branchId: string,
  ): Promise<ReadonlyMap<string, StaffBranchAuthzSnapshot>>;
  getStaffAuthority(tenantId: string, membershipId: string): Promise<StaffAuthoritySnapshot | null>;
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
  listOpenSessionsInBranch(
    tenantId: string,
    branchId: string,
  ): Promise<readonly CashierSessionRecord[]>;
  findLatestHandoverPendingSession(
    tenantId: string,
    drawerId: string,
  ): Promise<CashierSessionRecord | null>;
  findLatestDesignatedFloatSession(
    tenantId: string,
    drawerId: string,
  ): Promise<{
    readonly id: string;
    readonly sessionNumber: string;
    readonly designatedNextFloat: string;
    readonly closedAt: Date | null;
  } | null>;
  lockSessionById(
    tenantId: string,
    sessionId: string,
    shareOnly?: boolean,
  ): Promise<CashierSessionRecord | null>;
  findSessionById(tenantId: string, sessionId: string): Promise<CashierSessionRecord | null>;
  listSessions(
    filter: ListCashierSessionsFilter,
  ): Promise<{ readonly items: readonly CashierSessionRecord[]; readonly totalItems: number }>;
  countPendingReviewSessions(filter: {
    readonly tenantId: string;
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
  }): Promise<number>;
  hasIncomingHandoverSession(tenantId: string, sessionId: string): Promise<boolean>;
  convertHandoverToEndOfDay(tenantId: string, sessionId: string): Promise<CashierSessionRecord>;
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
    readonly openingNote: string | null;
    readonly floatOverrideReason: string | null;
    readonly currencyCode: string;
    readonly handoverFromSessionId: string | null;
    readonly handoverExpectedAmount: string | null;
    readonly handoverDifference: string | null;
    readonly handoverNote: string | null;
    readonly handoverAcknowledgedByIncomingAt: Date | null;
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
    readonly closingNote: string | null;
    readonly designatedNextFloat: string | null;
    readonly handoverAcknowledgedByOutgoingAt: Date | null;
    readonly autoApprove?: boolean;
  }): Promise<CashierSessionRecord>;
  reviewSession(input: {
    readonly tenantId: string;
    readonly sessionId: string;
    readonly decision: ReviewDecisionValue;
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

  // Daily Closings & Period Lock
  findDailyClosingForShareLock(
    tenantId: string,
    branchId: string,
    businessDateStr: string,
  ): Promise<{
    readonly id: string;
    readonly status: DailyClosingStatusValue;
    readonly closingNumber: string;
  } | null>;
  lockDailyClosingByBranchDate(
    tenantId: string,
    branchId: string,
    businessDateStr: string,
  ): Promise<DailyClosingRecord | null>;
  lockDailyClosingById(tenantId: string, id: string): Promise<DailyClosingRecord | null>;
  findDailyClosingByBranchDate(
    tenantId: string,
    branchId: string,
    businessDateStr: string,
  ): Promise<DailyClosingRecord | null>;
  findDailyClosingDetailById(
    tenantId: string,
    id: string,
  ): Promise<DailyClosingDetailRecord | null>;
  listDailyClosings(filter: ListDailyClosingsFilter): Promise<{
    readonly items: readonly DailyClosingRecord[];
    readonly totalItems: number;
  }>;
  collectDailyClosingRawData(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly businessDateStr: string;
    readonly startUtc: Date;
    readonly endUtc: Date;
    readonly lockSessionsShare?: boolean;
  }): Promise<DailyClosingRawData>;
  createDailyClosingWithSnapshot(input: {
    readonly id: string;
    readonly snapshotId: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly closingNumber: string;
    readonly businessDate: Date;
    readonly currencyCode: string;
    readonly totals: DailyClosingMonetaryTotals;
    readonly sessionCount: number;
    readonly confirmedById: string;
    readonly confirmedAt: Date;
    readonly notes: string | null;
    readonly snapshotData: DailyClosingSnapshotPayload;
  }): Promise<DailyClosingDetailRecord>;
  reconfirmDailyClosingWithSnapshot(input: {
    readonly tenantId: string;
    readonly dailyClosingId: string;
    readonly snapshotId: string;
    readonly snapshotVersion: number;
    readonly totals: DailyClosingMonetaryTotals;
    readonly sessionCount: number;
    readonly confirmedById: string;
    readonly confirmedAt: Date;
    readonly notes: string | null;
    readonly snapshotData: DailyClosingSnapshotPayload;
  }): Promise<DailyClosingDetailRecord>;
  reopenDailyClosingWithSnapshot(input: {
    readonly tenantId: string;
    readonly dailyClosingId: string;
    readonly snapshotId: string;
    readonly snapshotVersion: number;
    readonly reopenCount: number;
    readonly reopenedById: string;
    readonly reopenedAt: Date;
    readonly reason: string;
    readonly snapshotData: DailyClosingSnapshotPayload;
  }): Promise<DailyClosingDetailRecord>;
}

export interface DailyClosingMonetaryTotals {
  readonly totalSales: string;
  readonly cashSales: string;
  readonly mmqrSales: string;
  readonly kpaySales: string;
  readonly bankCardSales: string;
  readonly otherSales: string;
  readonly creditSales: string;
  readonly customerCollections: string;
  readonly customerCashCollections: string;
  readonly refundsTotal: string;
  readonly discountsTotal: string;
  readonly expensesTotal: string;
  readonly supplierPaymentsTotal: string;
  readonly openingCashTotal: string;
  readonly expectedClosingCash: string;
  readonly actualClosingCash: string;
  readonly cashVariance: string;
}

export interface DailyClosingSessionSummaryItem {
  readonly id: string;
  readonly sessionNumber: string;
  readonly cashDrawerId: string;
  readonly cashDrawerCode: string;
  readonly cashDrawerName: string;
  readonly cashierUserId: string;
  readonly cashierName: string;
  readonly status: CashierSessionStatusValue;
  readonly reviewDecision: ReviewDecisionValue | null;
  readonly reviewedById: string | null;
  readonly reviewedByName: string | null;
  readonly reviewedAt: Date | null;
  readonly reviewNotes: string | null;
  readonly closeReason: CashierCloseReasonValue | null;
  readonly openedAt: Date;
  readonly closedAt: Date | null;
  readonly openingFloat: string;
  readonly openingNote: string | null;
  readonly closingNote: string | null;
  readonly designatedNextFloat: string | null;
  readonly floatOverrideReason: string | null;
  readonly handoverFromSessionId: string | null;
  readonly handoverExpectedAmount: string | null;
  readonly handoverDifference: string | null;
  readonly handoverNote: string | null;
  readonly handoverAcknowledgedByOutgoingAt: Date | null;
  readonly handoverAcknowledgedByIncomingAt: Date | null;
  readonly expectedClosingCash: string | null;
  readonly actualClosingCash: string | null;
  readonly cashVariance: string | null;
  readonly varianceReason: string | null;
}

export interface DailyClosingMetricsSnapshot {
  readonly salesCount: number;
  readonly totalSales: string;
  readonly cashSales: string;
  readonly mmqrSales: string;
  readonly kpaySales: string;
  readonly bankCardSales: string;
  readonly otherSales: string;
  readonly creditSales: string;
  readonly customerCollections: string;
  readonly customerCashCollections: string;
  readonly customerMmqrCollections: string;
  readonly customerKpayCollections: string;
  readonly refundsCount: number;
  readonly refundsTotal: string;
  readonly cashRefundsTotal: string;
  readonly nonCashRefundsTotal: string;
  readonly creditNoteRefundsTotal: string;
  readonly discountsTotal: string;
  readonly expensesCount: number;
  readonly expensesTotal: string;
  readonly cashExpensesDrawer: string;
  readonly cashExpensesOffDrawer: string;
  readonly expensesByMethod: readonly DailyClosingPaymentMethodTotal[];
  readonly supplierPaymentsCount: number;
  readonly supplierPaymentsTotal: string;
  readonly cashSupplierPaymentsDrawer: string;
  readonly cashSupplierPaymentsOffDrawer: string;
  readonly supplierPaymentsByMethod: readonly DailyClosingPaymentMethodTotal[];
  readonly nonCashReconciliation: readonly DailyClosingPaymentMethodTotal[];
  readonly openingCashTotal: string;
  readonly drawerCashInTotal: string;
  readonly drawerCashOutTotal: string;
  readonly cashDropsTotal: string;
  readonly otherCashInTotal: string;
  readonly expectedClosingCash: string;
  readonly actualClosingCash: string | null;
  readonly cashVariance: string | null;
  readonly sessionCount: number;
  readonly openSessionCount: number;
  readonly rejectedSessionCount: number;
  readonly unapprovedVarianceSessionCount: number;
  readonly unreviewedSessionCount: number;
  readonly managerReviewStatus: DailyClosingManagerReviewStatusValue;
}

export interface DailyClosingSnapshotPayload {
  readonly metrics: DailyClosingMetricsSnapshot;
  readonly cashierSummaries: readonly DailyClosingCashierSummary[];
  readonly sessions: ReadonlyArray<
    Omit<
      DailyClosingSessionSummaryItem,
      | "openedAt"
      | "closedAt"
      | "reviewedAt"
      | "handoverAcknowledgedByOutgoingAt"
      | "handoverAcknowledgedByIncomingAt"
    > & {
      readonly openedAt: string;
      readonly closedAt: string | null;
      readonly reviewedAt: string | null;
      readonly handoverAcknowledgedByOutgoingAt: string | null;
      readonly handoverAcknowledgedByIncomingAt: string | null;
    }
  >;
}

export interface DailyClosingSnapshotRecord {
  readonly id: string;
  readonly dailyClosingId: string;
  readonly snapshotVersion: number;
  readonly action: "CONFIRMED" | "REOPENED";
  readonly reason: string | null;
  readonly actorId: string;
  readonly actorName: string;
  readonly createdAt: Date;
  readonly snapshotData: DailyClosingSnapshotPayload;
}

export interface DailyClosingRecord extends DailyClosingMonetaryTotals {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly closingNumber: string;
  readonly businessDate: string;
  readonly status: DailyClosingStatusValue;
  readonly currencyCode: string;
  readonly sessionCount: number;
  readonly confirmedById: string;
  readonly confirmedByName: string;
  readonly confirmedAt: Date;
  readonly notes: string | null;
  readonly reopenCount: number;
  readonly lastReopenedAt: Date | null;
  readonly lastReopenedById: string | null;
  readonly lastReopenedByName: string | null;
  readonly lastReopenReason: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface DailyClosingDetailRecord extends DailyClosingRecord {
  readonly snapshots: readonly DailyClosingSnapshotRecord[];
}

export interface ListDailyClosingsFilter {
  readonly tenantId: string;
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly status?: DailyClosingStatusValue;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly page: number;
  readonly limit: number;
}

export interface DailyClosingRawData {
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly salesCount: number;
  readonly totalSales: string;
  readonly discountsTotal: string;
  readonly creditSales: string;
  readonly checkoutPayments: readonly DailyClosingPaymentMethodTotal[];
  readonly collectionPayments: readonly DailyClosingPaymentMethodTotal[];
  readonly refundsCount: number;
  readonly refundsTotal: string;
  readonly cashRefundsTotal: string;
  readonly nonCashRefundsTotal: string;
  readonly creditNoteRefundsTotal: string;
  readonly expensesCount: number;
  readonly expensesTotal: string;
  readonly cashExpensesDrawer: string;
  readonly cashExpensesOffDrawer: string;
  readonly expensesByMethod: readonly DailyClosingPaymentMethodTotal[];
  readonly supplierPaymentsCount: number;
  readonly supplierPaymentsTotal: string;
  readonly cashSupplierPaymentsDrawer: string;
  readonly cashSupplierPaymentsOffDrawer: string;
  readonly supplierPaymentsByMethod: readonly DailyClosingPaymentMethodTotal[];
  readonly sessions: readonly DailyClosingSessionInput[];
}

export const CASH_MANAGEMENT_REPOSITORY_PORT = Symbol("CASH_MANAGEMENT_REPOSITORY_PORT");
