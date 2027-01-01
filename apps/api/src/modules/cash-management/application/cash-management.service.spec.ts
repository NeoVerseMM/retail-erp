import { describe, expect, it, vi } from "vitest";
import type { IdempotencyPort } from "../../../common/application/idempotency.port.js";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import type { TenantCalendarPort } from "../../../common/application/tenant-calendar.port.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import type { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  DEFAULT_CASH_OPERATIONS_CONFIG,
  type CashOperationsConfig,
} from "../../settings/domain/cash-operations-config.js";
import type {
  CashDrawerRecord,
  CashierSessionRecord,
  CashManagementRepositoryPort,
} from "../domain/cash-management.repository.js";
import type { ApprovalsFacade } from "./approvals.facade.js";
import type { CashManagementFacade } from "./cash-management.facade.js";
import { CashManagementService } from "./cash-management.service.js";

function makePrincipal(overrides: Partial<StaffTenantContext> = {}): StaffTenantContext {
  return {
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "tenant-1",
    actorId: "user-cashier",
    membershipId: "mem-cashier",
    isOwner: false,
    sessionKind: "PASSWORD",
    permissions: ["cash.session.operate"],
    requestId: "req-1",
    ...overrides,
  };
}

function makeDrawer(overrides: Partial<CashDrawerRecord> = {}): CashDrawerRecord {
  const now = new Date("2027-01-01T08:00:00Z");
  return {
    id: "drawer-1",
    tenantId: "tenant-1",
    branchId: "branch-1",
    branchCode: "MAIN",
    branchName: "Main Shop",
    code: "MAIN-DRAWER",
    name: "Main Counter Cash Drawer",
    defaultOpeningFloat: "50000.00",
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeSession(overrides: Partial<CashierSessionRecord> = {}): CashierSessionRecord {
  const now = new Date("2027-01-01T08:00:00Z");
  return {
    id: "sess-1",
    tenantId: "tenant-1",
    branchId: "branch-1",
    branchCode: "MAIN",
    branchName: "Main Shop",
    cashDrawerId: "drawer-1",
    cashDrawerCode: "MAIN-DRAWER",
    cashDrawerName: "Main Counter Cash Drawer",
    posTerminalId: null,
    sessionNumber: "CSH-2027-00001",
    businessDate: "2027-01-01",
    status: "OPEN",
    cashierUserId: "user-cashier",
    cashierMembershipId: "mem-cashier",
    cashierName: "Cashier A",
    openedAt: now,
    openingCountId: "cnt-1",
    openingFloat: "50000.00",
    openingNote: null,
    designatedNextFloat: null,
    floatOverrideReason: null,
    handoverFromSessionId: null,
    handoverExpectedAmount: null,
    handoverDifference: null,
    handoverNote: null,
    handoverAcknowledgedByOutgoingAt: null,
    handoverAcknowledgedByIncomingAt: null,
    closeReason: null,
    closedAt: null,
    closedById: null,
    closingCountId: null,
    expectedClosingCash: null,
    actualClosingCash: null,
    cashVariance: null,
    varianceReason: null,
    closingNote: null,
    reviewedAt: null,
    reviewedById: null,
    reviewedByName: null,
    reviewDecision: null,
    reviewNotes: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function buildService(options: {
  readonly policy?: CashOperationsConfig;
  readonly repo?: Partial<CashManagementRepositoryPort>;
}) {
  const unitOfWork: UnitOfWorkPort = {
    runInTenantTransaction: async (_ctx, fn) => fn({} as never),
  } as UnitOfWorkPort;

  const repo = {
    findDrawerById: vi.fn(),
    findOpenSessionForDrawer: vi.fn().mockResolvedValue(null),
    findLatestHandoverPendingSession: vi.fn().mockResolvedValue(null),
    updateDrawer: vi.fn(),
    getSessionSummaryData: vi.fn(),
    hasIncomingHandoverSession: vi.fn().mockResolvedValue(false),
    findSessionById: vi.fn(),
    lockSessionById: vi.fn(),
    listMovementsForSession: vi.fn().mockResolvedValue([]),
    closeSessionWithCount: vi.fn(),
    reviewSession: vi.fn(),
    applyClosingCorrection: vi.fn(),
    convertHandoverToEndOfDay: vi.fn(),
    countPendingReviewSessions: vi.fn().mockResolvedValue(0),
    ...options.repo,
  } as unknown as CashManagementRepositoryPort;

  const idempotency: IdempotencyPort = {
    executeIdempotent: vi.fn(async ({ work, successStatusCode }) => ({
      data: await work(),
      replayed: false,
      statusCode: successStatusCode,
    })),
  } as unknown as IdempotencyPort;

  const calendarPort: TenantCalendarPort = {
    getTenantCalendar: vi.fn().mockResolvedValue({
      defaultCurrency: "MMK",
      currencyScale: 2,
      timezone: "Asia/Yangon",
    }),
  } as unknown as TenantCalendarPort;

  const cashFacade = {
    assertBusinessDateStringOpenInCurrentTx: vi.fn().mockResolvedValue(undefined),
    assertBusinessDateOpenInCurrentTx: vi.fn().mockResolvedValue("2027-01-01"),
    postCashMovementInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as CashManagementFacade;

  const approvalsFacade = {
    assertPermissionOrConsumeApprovalInCurrentTx: vi
      .fn()
      .mockResolvedValue({ approvedById: "user-manager" }),
  } as unknown as ApprovalsFacade;

  const auditLogs = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const settingsFacade = {
    getCashOperationsConfigInCurrentTx: vi
      .fn()
      .mockResolvedValue(options.policy ?? DEFAULT_CASH_OPERATIONS_CONFIG),
  } as unknown as SettingsFacade;

  const accountingFacade = {
    postCashMovementInCurrentTx: vi.fn().mockResolvedValue(null),
    postCashVarianceInCurrentTx: vi.fn().mockResolvedValue(null),
    reverseSourceEntryInCurrentTx: vi.fn().mockResolvedValue(null),
  } as unknown as AccountingFacade;

  const service = new CashManagementService(
    unitOfWork,
    repo,
    {} as NumberSequencePort,
    idempotency,
    calendarPort,
    cashFacade,
    approvalsFacade,
    {} as PasswordHasherService,
    auditLogs,
    settingsFacade,
    accountingFacade,
  );

  return { service, repo, accountingFacade, cashFacade, auditLogs };
}

describe("CashManagementService hardening", () => {
  it("blocks deactivating a cash drawer with an open session or pending handover", async () => {
    const { service, repo } = buildService({
      repo: {
        findDrawerById: vi.fn().mockResolvedValue(makeDrawer()),
        findOpenSessionForDrawer: vi.fn().mockResolvedValue(makeSession()),
      },
    });

    await expect(
      service.updateDrawer(makePrincipal({ isOwner: true }), "drawer-1", { isActive: false }),
    ).rejects.toThrow(/cannot be deactivated while session/);

    vi.mocked(repo.findOpenSessionForDrawer).mockResolvedValue(null);
    vi.mocked(repo.findLatestHandoverPendingSession).mockResolvedValue(
      makeSession({ status: "CLOSED", closeReason: "HANDOVER" }),
    );

    await expect(
      service.updateDrawer(makePrincipal({ isOwner: true }), "drawer-1", { isActive: false }),
    ).rejects.toThrow(/pending handover/);
  });

  it("enforces server-side blind close for cashiers while preserving full visibility for reviewers", async () => {
    const openSession = makeSession();
    const { service } = buildService({
      policy: {
        blindCloseForCashiers: true,
        defaultCloseReason: "END_OF_DAY",
        singleDrawerQuickMode: true,
      },
      repo: {
        getSessionSummaryData: vi.fn().mockResolvedValue({
          session: openSession,
          counts: [],
          movements: [],
          paymentsByMethod: [],
          salesCount: 0,
          salesTotal: "0.00",
        }),
        findSessionById: vi.fn().mockResolvedValue(openSession),
        lockSessionById: vi.fn().mockResolvedValue(openSession),
        closeSessionWithCount: vi.fn().mockResolvedValue(
          makeSession({
            status: "CLOSED",
            closeReason: "END_OF_DAY",
            expectedClosingCash: "50000.00",
            actualClosingCash: "48000.00",
            cashVariance: "-2000.00",
          }),
        ),
      },
    });

    const cashierSummary = await service.getSessionSummary(makePrincipal(), "sess-1");
    expect(cashierSummary.blindCountActive).toBe(true);
    expect(cashierSummary.expectedCash).toBeNull();
    expect(cashierSummary.cashBreakdown).toBeNull();

    // Cashier can close blind with non-zero variance without pre-close varianceReason
    const closed = await service.closeSession(makePrincipal(), "sess-1", "idem-1", {
      actualClosingCash: "48000.00",
      closeReason: "END_OF_DAY",
    });
    expect(closed.data.cashVariance).toBe("-2000.00");

    // Reviewer sees full expected cash even when blind close is enabled
    const managerSummary = await service.getSessionSummary(
      makePrincipal({
        actorId: "user-manager",
        permissions: ["cash.session.view_all", "cash.session.review"],
      }),
      "sess-1",
    );
    expect(managerSummary.blindCountActive).toBe(false);
    expect(managerSummary.expectedCash).toBe("50000.00");
    expect(managerSummary.cashBreakdown).not.toBeNull();
  });

  it("posts GL entries for cash drops, approved variances, and reverses prior variance on closing correction", async () => {
    const openSession = makeSession();
    const closedWithShortage = makeSession({
      status: "CLOSED",
      closeReason: "END_OF_DAY",
      expectedClosingCash: "50000.00",
      actualClosingCash: "45000.00",
      cashVariance: "-5000.00",
      varianceReason: "Missing 5000 note",
    });
    const reviewedWithShortage = {
      ...closedWithShortage,
      status: "REVIEWED" as const,
      reviewDecision: "APPROVED" as const,
    };

    const { service, accountingFacade, repo } = buildService({
      repo: {
        findSessionById: vi.fn().mockResolvedValue(openSession),
        lockSessionById: vi.fn().mockResolvedValue(openSession),
        getSessionSummaryData: vi.fn().mockResolvedValue({
          session: openSession,
          counts: [],
          movements: [],
          paymentsByMethod: [],
          salesCount: 0,
          salesTotal: "0.00",
        }),
        reviewSession: vi.fn().mockResolvedValue(reviewedWithShortage),
        applyClosingCorrection: vi.fn().mockResolvedValue({
          ...closedWithShortage,
          actualClosingCash: "50000.00",
          cashVariance: "0.00",
        }),
      },
    });

    await service.recordManualCashMovement(makePrincipal(), "sess-1", "idem-drop", {
      type: "CASH_DROP",
      amount: "20000.00",
      reason: "Safe deposit",
      approvalToken: "tok-1",
    });
    expect(accountingFacade.postCashMovementInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        movementType: "CASH_DROP",
        amount: "20000.00",
        sessionNumber: "CSH-2027-00001",
      }),
    );

    vi.mocked(repo.findSessionById).mockResolvedValue(closedWithShortage);
    vi.mocked(repo.lockSessionById).mockResolvedValue(closedWithShortage);
    await service.reviewSession(
      makePrincipal({ actorId: "user-manager", permissions: ["cash.session.review"] }),
      "sess-1",
      { decision: "APPROVED" },
    );
    expect(accountingFacade.postCashVarianceInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "sess-1",
        cashVariance: "-5000.00",
      }),
    );

    vi.mocked(repo.findSessionById).mockResolvedValue(reviewedWithShortage);
    vi.mocked(repo.lockSessionById).mockResolvedValue(reviewedWithShortage);
    await service.applyClosingCorrection(
      makePrincipal({ actorId: "user-manager", permissions: ["cash.session.review"] }),
      "sess-1",
      { actualClosingCash: "50000.00", reason: "Found 5000 note under tray" },
    );
    expect(accountingFacade.reverseSourceEntryInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        originalSourceType: "CASH_VARIANCE",
        originalSourceId: "sess-1",
      }),
    );
  });

  it("converts an unacknowledged HANDOVER to END_OF_DAY and blocks already-accepted handovers", async () => {
    const handoverSession = makeSession({
      status: "CLOSED",
      closeReason: "HANDOVER",
      closedAt: new Date("2027-01-01T17:00:00Z"),
      handoverAcknowledgedByOutgoingAt: new Date("2027-01-01T17:00:00Z"),
    });
    const convertedSession = {
      ...handoverSession,
      closeReason: "END_OF_DAY" as const,
      handoverAcknowledgedByOutgoingAt: null,
    };

    const { service, repo } = buildService({
      repo: {
        findSessionById: vi.fn().mockResolvedValue(handoverSession),
        lockSessionById: vi.fn().mockResolvedValue(handoverSession),
        hasIncomingHandoverSession: vi.fn().mockResolvedValue(false),
        convertHandoverToEndOfDay: vi.fn().mockResolvedValue(convertedSession),
      },
    });

    const manager = makePrincipal({
      actorId: "user-manager",
      permissions: ["cash.session.review"],
    });

    const updated = await service.convertHandoverToEndOfDay(manager, "sess-1", "Closed for night");
    expect(updated.closeReason).toBe("END_OF_DAY");
    expect(repo.convertHandoverToEndOfDay).toHaveBeenCalledWith("tenant-1", "sess-1");

    vi.mocked(repo.hasIncomingHandoverSession).mockResolvedValue(true);
    await expect(service.convertHandoverToEndOfDay(manager, "sess-1")).rejects.toThrow(
      /already been accepted/,
    );
  });
});
