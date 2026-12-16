import { Inject, Injectable } from "@nestjs/common";
import { compareDecimal, roundMoney, sumMoney } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  IDEMPOTENCY_PORT,
  type IdempotencyPort,
  type IdempotentExecutionResult,
} from "../../../common/application/idempotency.port.js";
import {
  NUMBER_SEQUENCE_PORT,
  type NumberSequencePort,
} from "../../../common/application/number-sequence.port.js";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  TENANT_CALENDAR_PORT,
  type TenantCalendarPort,
} from "../../../common/application/tenant-calendar.port.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  assertBranchAccess,
  assertBranchAnyPermission,
  resolveBranchFilterForAnyPermission,
} from "../../../common/domain/branch-scope.js";
import {
  businessDateBounds,
  parseBusinessDateToUtcDate,
  toBusinessDate,
} from "../../../common/domain/business-date.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  CASH_MANAGEMENT_REPOSITORY_PORT,
  type CashManagementRepositoryPort,
  type DailyClosingDetailRecord,
  type DailyClosingMetricsSnapshot,
  type DailyClosingMonetaryTotals,
  type DailyClosingRawData,
  type DailyClosingRecord,
  type DailyClosingSessionSummaryItem,
  type DailyClosingSnapshotPayload,
} from "../domain/cash-management.repository.js";
import {
  buildNonCashReconciliation,
  calculateDailyCashReconciliation,
  type DailyClosingCashierSummary,
  type DailyClosingPaymentMethodTotal,
  type DailyClosingStatusValue,
} from "../domain/daily-closing-calculator.js";

export interface DailyClosingPreviewResult {
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly businessDate: string;
  readonly currencyCode: string;
  readonly timezone: string;
  readonly closingId: string | null;
  readonly closingNumber: string | null;
  readonly status: DailyClosingStatusValue;
  readonly canConfirm: boolean;
  readonly blockingReasons: readonly string[];
  readonly warnings: readonly string[];
  readonly metrics: DailyClosingMetricsSnapshot;
  readonly cashierSummaries: readonly DailyClosingCashierSummary[];
  readonly sessions: readonly DailyClosingSessionSummaryItem[];
}

export interface SerializedDailyClosingDetail extends DailyClosingDetailRecord {
  readonly snapshot: DailyClosingSnapshotPayload | null;
}

const DAILY_CLOSING_READ_PERMISSIONS = [
  "cash.closing.confirm",
  "cash.closing.reopen",
  "cash.session.view_all",
  "reports.read",
] as const;
const DAILY_CLOSING_READ_ERROR =
  "Permission to view daily closings (cash.closing.confirm, cash.session.view_all, or reports.read) is required.";

function methodAmount(
  list: readonly DailyClosingPaymentMethodTotal[],
  method: string,
  currencyScale: number,
): string {
  const row = list.find((m) => m.paymentMethod === method);
  return roundMoney(row?.totalAmount ?? "0", currencyScale);
}

function sumMethodsTotal(
  list: readonly DailyClosingPaymentMethodTotal[],
  currencyScale: number,
): string {
  return sumMoney(
    list.map((m) => m.totalAmount),
    currencyScale,
  );
}

function buildMetricsAndSummaries(
  raw: DailyClosingRawData,
  currencyScale: number,
): {
  readonly metrics: DailyClosingMetricsSnapshot;
  readonly cashierSummaries: readonly DailyClosingCashierSummary[];
  readonly sessions: readonly DailyClosingSessionSummaryItem[];
} {
  const cashRec = calculateDailyCashReconciliation(raw.sessions, currencyScale);
  const nonCashReconciliation = buildNonCashReconciliation(
    raw.checkoutPayments,
    raw.collectionPayments,
    currencyScale,
  );

  const cashSales = methodAmount(raw.checkoutPayments, "CASH", currencyScale);
  const mmqrSales = methodAmount(raw.checkoutPayments, "MMQR", currencyScale);
  const kpaySales = methodAmount(raw.checkoutPayments, "KPAY", currencyScale);
  const bankCardSales = sumMoney(
    [
      methodAmount(raw.checkoutPayments, "BANK_TRANSFER", currencyScale),
      methodAmount(raw.checkoutPayments, "CARD", currencyScale),
    ],
    currencyScale,
  );
  const otherSales = sumMoney(
    raw.checkoutPayments
      .filter(
        (m) =>
          m.paymentMethod !== "CASH" &&
          m.paymentMethod !== "MMQR" &&
          m.paymentMethod !== "KPAY" &&
          m.paymentMethod !== "BANK_TRANSFER" &&
          m.paymentMethod !== "CARD",
      )
      .map((m) => m.totalAmount),
    currencyScale,
  );

  const customerCollections = sumMethodsTotal(raw.collectionPayments, currencyScale);
  const customerCashCollections = methodAmount(raw.collectionPayments, "CASH", currencyScale);
  const customerMmqrCollections = methodAmount(raw.collectionPayments, "MMQR", currencyScale);
  const customerKpayCollections = methodAmount(raw.collectionPayments, "KPAY", currencyScale);

  const metrics: DailyClosingMetricsSnapshot = {
    salesCount: raw.salesCount,
    totalSales: roundMoney(raw.totalSales, currencyScale),
    cashSales,
    mmqrSales,
    kpaySales,
    bankCardSales,
    otherSales,
    creditSales: roundMoney(raw.creditSales, currencyScale),
    customerCollections,
    customerCashCollections,
    customerMmqrCollections,
    customerKpayCollections,
    refundsCount: raw.refundsCount,
    refundsTotal: roundMoney(raw.refundsTotal, currencyScale),
    cashRefundsTotal: roundMoney(raw.cashRefundsTotal, currencyScale),
    nonCashRefundsTotal: roundMoney(raw.nonCashRefundsTotal, currencyScale),
    creditNoteRefundsTotal: roundMoney(raw.creditNoteRefundsTotal, currencyScale),
    discountsTotal: roundMoney(raw.discountsTotal, currencyScale),
    expensesCount: raw.expensesCount,
    expensesTotal: roundMoney(raw.expensesTotal, currencyScale),
    cashExpensesDrawer: roundMoney(raw.cashExpensesDrawer, currencyScale),
    cashExpensesOffDrawer: roundMoney(raw.cashExpensesOffDrawer, currencyScale),
    expensesByMethod: raw.expensesByMethod.map((e) => ({
      ...e,
      totalAmount: roundMoney(e.totalAmount, currencyScale),
    })),
    supplierPaymentsCount: raw.supplierPaymentsCount,
    supplierPaymentsTotal: roundMoney(raw.supplierPaymentsTotal, currencyScale),
    cashSupplierPaymentsDrawer: roundMoney(raw.cashSupplierPaymentsDrawer, currencyScale),
    cashSupplierPaymentsOffDrawer: roundMoney(raw.cashSupplierPaymentsOffDrawer, currencyScale),
    supplierPaymentsByMethod: raw.supplierPaymentsByMethod.map((p) => ({
      ...p,
      totalAmount: roundMoney(p.totalAmount, currencyScale),
    })),
    nonCashReconciliation,
    openingCashTotal: cashRec.openingCashTotal,
    drawerCashInTotal: cashRec.drawerCashInTotal,
    drawerCashOutTotal: cashRec.drawerCashOutTotal,
    cashDropsTotal: cashRec.cashDropsTotal,
    otherCashInTotal: cashRec.otherCashInTotal,
    expectedClosingCash: cashRec.expectedClosingCash,
    actualClosingCash: cashRec.actualClosingCash,
    cashVariance: cashRec.cashVariance,
    sessionCount: cashRec.sessionCount,
    openSessionCount: cashRec.openSessionCount,
    rejectedSessionCount: cashRec.rejectedSessionCount,
    unapprovedVarianceSessionCount: cashRec.unapprovedVarianceSessionCount,
    unreviewedSessionCount: cashRec.unreviewedSessionCount,
    managerReviewStatus: cashRec.managerReviewStatus,
  };

  const sessions: DailyClosingSessionSummaryItem[] = raw.sessions.map((s) => ({
    id: s.id,
    sessionNumber: s.sessionNumber,
    cashDrawerId: s.cashDrawerId,
    cashDrawerCode: s.cashDrawerCode,
    cashDrawerName: s.cashDrawerName,
    cashierUserId: s.cashierUserId,
    cashierName: s.cashierName,
    status: s.status,
    reviewDecision: s.reviewDecision ?? null,
    reviewedById: s.reviewedById ?? null,
    reviewedByName: s.reviewedByName ?? null,
    reviewedAt: s.reviewedAt ?? null,
    reviewNotes: s.reviewNotes ?? null,
    closeReason: s.closeReason,
    openedAt: s.openedAt,
    closedAt: s.closedAt,
    openingFloat: roundMoney(s.openingFloat, currencyScale),
    openingNote: s.openingNote ?? null,
    closingNote: s.closingNote ?? null,
    designatedNextFloat:
      s.designatedNextFloat !== undefined && s.designatedNextFloat !== null
        ? roundMoney(s.designatedNextFloat, currencyScale)
        : null,
    floatOverrideReason: s.floatOverrideReason ?? null,
    handoverFromSessionId: s.handoverFromSessionId,
    handoverExpectedAmount:
      s.handoverExpectedAmount !== undefined && s.handoverExpectedAmount !== null
        ? roundMoney(s.handoverExpectedAmount, currencyScale)
        : null,
    handoverDifference:
      s.handoverDifference !== null ? roundMoney(s.handoverDifference, currencyScale) : null,
    handoverNote: s.handoverNote ?? null,
    handoverAcknowledgedByOutgoingAt: s.handoverAcknowledgedByOutgoingAt ?? null,
    handoverAcknowledgedByIncomingAt: s.handoverAcknowledgedByIncomingAt ?? null,
    expectedClosingCash:
      s.expectedClosingCash !== null ? roundMoney(s.expectedClosingCash, currencyScale) : null,
    actualClosingCash:
      s.actualClosingCash !== null ? roundMoney(s.actualClosingCash, currencyScale) : null,
    cashVariance: s.cashVariance !== null ? roundMoney(s.cashVariance, currencyScale) : null,
    varianceReason: s.varianceReason,
  }));

  return {
    metrics,
    cashierSummaries: cashRec.cashierSummaries,
    sessions,
  };
}

@Injectable()
export class DailyClosingsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(CASH_MANAGEMENT_REPOSITORY_PORT)
    private readonly repo: CashManagementRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequences: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotency: IdempotencyPort,
    @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort: TenantCalendarPort,
    private readonly auditLogs: AuditLogsFacade,
  ) {}

  async previewDailyClosing(
    principal: StaffTenantContext,
    query: { readonly branchId?: string; readonly businessDate?: string },
  ): Promise<DailyClosingPreviewResult> {
    if (
      !principal.isOwner &&
      !DAILY_CLOSING_READ_PERMISSIONS.some((perm) => principal.permissions.includes(perm))
    ) {
      throw new ForbiddenDomainError(DAILY_CLOSING_READ_ERROR, "INSUFFICIENT_PERMISSIONS");
    }
    const branchId = query.branchId ?? principal.branchId;
    if (!branchId) {
      throw new ValidationDomainError(
        "branchId is required to preview a daily closing.",
        "BRANCH_REQUIRED",
      );
    }
    assertBranchAnyPermission(
      principal,
      branchId,
      DAILY_CLOSING_READ_PERMISSIONS,
      DAILY_CLOSING_READ_ERROR,
    );

    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const businessDate = query.businessDate ?? toBusinessDate(new Date(), calendar.timezone);
    const bounds = businessDateBounds(businessDate, calendar.timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.repo.findDailyClosingByBranchDate(
        principal.tenantId,
        branchId,
        businessDate,
      );
      const raw = await this.repo.collectDailyClosingRawData({
        tenantId: principal.tenantId,
        branchId,
        businessDateStr: businessDate,
        startUtc: bounds.startUtc,
        endUtc: bounds.endUtc,
        lockSessionsShare: false,
      });

      const { metrics, cashierSummaries, sessions } = buildMetricsAndSummaries(
        raw,
        calendar.currencyScale,
      );

      const status: DailyClosingStatusValue = existing ? existing.status : "OPEN";
      const blockingReasons: string[] = [];
      const warnings: string[] = [];

      if (status === "CONFIRMED") {
        blockingReasons.push("ALREADY_CONFIRMED");
      }
      if (metrics.openSessionCount > 0) {
        blockingReasons.push("OPEN_CASHIER_SESSIONS_EXIST");
      }
      if (metrics.rejectedSessionCount > 0) {
        blockingReasons.push("REJECTED_CASHIER_SESSIONS_EXIST");
      }
      if (metrics.unapprovedVarianceSessionCount > 0) {
        blockingReasons.push("UNAPPROVED_VARIANCE_SESSIONS_EXIST");
      }
      if (metrics.unreviewedSessionCount > 0) {
        warnings.push("UNREVIEWED_SESSIONS_EXIST");
      }
      if (metrics.cashVariance !== null && compareDecimal(metrics.cashVariance, "0") !== 0) {
        warnings.push("VARIANCE_REQUIRES_NOTES");
      }

      return {
        branchId: raw.branchId,
        branchCode: raw.branchCode,
        branchName: raw.branchName,
        businessDate,
        currencyCode: calendar.defaultCurrency,
        timezone: calendar.timezone,
        closingId: existing?.id ?? null,
        closingNumber: existing?.closingNumber ?? null,
        status,
        canConfirm: blockingReasons.length === 0,
        blockingReasons,
        warnings,
        metrics,
        cashierSummaries,
        sessions,
      };
    });
  }

  async listDailyClosings(
    principal: StaffTenantContext,
    query: {
      readonly branchId?: string;
      readonly status?: DailyClosingStatusValue;
      readonly fromDate?: string;
      readonly toDate?: string;
      readonly page: number;
      readonly limit: number;
    },
  ): Promise<{
    readonly data: readonly DailyClosingRecord[];
    readonly meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    const scope = resolveBranchFilterForAnyPermission(
      principal,
      query.branchId,
      DAILY_CLOSING_READ_PERMISSIONS,
      DAILY_CLOSING_READ_ERROR,
    );
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const res = await this.repo.listDailyClosings({
        tenantId: principal.tenantId,
        ...scope,
        status: query.status,
        fromDate: query.fromDate,
        toDate: query.toDate,
        page: query.page,
        limit: query.limit,
      });
      return {
        data: res.items,
        meta: buildPaginationMeta(query.page, query.limit, res.totalItems),
      };
    });
  }

  async getDailyClosing(
    principal: StaffTenantContext,
    id: string,
  ): Promise<SerializedDailyClosingDetail> {
    if (
      !principal.isOwner &&
      !DAILY_CLOSING_READ_PERMISSIONS.some((perm) => principal.permissions.includes(perm))
    ) {
      throw new ForbiddenDomainError(DAILY_CLOSING_READ_ERROR, "INSUFFICIENT_PERMISSIONS");
    }
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const detail = await this.repo.findDailyClosingDetailById(principal.tenantId, id);
      if (!detail) {
        throw new NotFoundDomainError(
          `Daily closing "${id}" not found.`,
          "DAILY_CLOSING_NOT_FOUND",
        );
      }
      assertBranchAnyPermission(
        principal,
        detail.branchId,
        DAILY_CLOSING_READ_PERMISSIONS,
        DAILY_CLOSING_READ_ERROR,
      );
      const latestSnapshot = detail.snapshots[0]?.snapshotData ?? null;
      return {
        ...detail,
        snapshot: latestSnapshot,
      };
    });
  }

  async confirmDailyClosing(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly businessDate: string;
      readonly notes?: string;
    },
  ): Promise<IdempotentExecutionResult<SerializedDailyClosingDetail>> {
    if (principal.sessionKind === "POS_PIN") {
      throw new ForbiddenDomainError(
        "Confirming daily closing requires a full password session.",
        "PASSWORD_SESSION_REQUIRED",
      );
    }
    assertBranchAccess(principal, input.branchId);

    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const bounds = businessDateBounds(input.businessDate, calendar.timezone);
    const todayStr = toBusinessDate(new Date(), calendar.timezone);
    if (input.businessDate > todayStr) {
      throw new ValidationDomainError(
        `Cannot confirm daily closing for future business date ${input.businessDate} (today is ${todayStr}).`,
        "FUTURE_BUSINESS_DATE",
      );
    }

    const trimmedNotes = input.notes?.trim() || null;

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.assertActiveBranchExists(principal.tenantId, input.branchId);

      return this.idempotency.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/daily-closings/confirm",
        idempotencyKey,
        payload: {
          branchId: input.branchId,
          businessDate: input.businessDate,
          notes: trimmedNotes,
        },
        successStatusCode: 201,
        work: async () => {
          const existing = await this.repo.lockDailyClosingByBranchDate(
            principal.tenantId,
            input.branchId,
            input.businessDate,
          );
          if (existing && existing.status === "CONFIRMED") {
            throw new ConflictDomainError(
              `Daily closing ${existing.closingNumber} for ${input.businessDate} is already CONFIRMED.`,
              "DAILY_CLOSING_ALREADY_CONFIRMED",
            );
          }

          const raw = await this.repo.collectDailyClosingRawData({
            tenantId: principal.tenantId,
            branchId: input.branchId,
            businessDateStr: input.businessDate,
            startUtc: bounds.startUtc,
            endUtc: bounds.endUtc,
            lockSessionsShare: true,
          });

          const openSessions = raw.sessions.filter((s) => s.status === "OPEN");
          if (openSessions.length > 0) {
            throw new ConflictDomainError(
              `Cannot confirm daily closing while ${openSessions.length} cashier session(s) remain OPEN (${openSessions.map((s) => s.sessionNumber).join(", ")}).`,
              "OPEN_CASHIER_SESSIONS_EXIST",
            );
          }

          const rejectedSessions = raw.sessions.filter((s) => s.status === "REJECTED");
          if (rejectedSessions.length > 0) {
            throw new ConflictDomainError(
              `Cannot confirm daily closing while ${rejectedSessions.length} cashier session(s) have REJECTED closing counts (${rejectedSessions.map((s) => s.sessionNumber).join(", ")}). Correct and re-review them first.`,
              "REJECTED_CASHIER_SESSIONS_EXIST",
            );
          }

          const { metrics, cashierSummaries, sessions } = buildMetricsAndSummaries(
            raw,
            calendar.currencyScale,
          );

          if (metrics.unapprovedVarianceSessionCount > 0) {
            throw new ConflictDomainError(
              `Cannot confirm daily closing while ${metrics.unapprovedVarianceSessionCount} closed cashier session(s) have unreviewed cash variances. Manager review is required first.`,
              "UNAPPROVED_VARIANCE_SESSIONS_EXIST",
            );
          }

          const actualClosingCash =
            metrics.actualClosingCash ?? roundMoney("0", calendar.currencyScale);
          const cashVariance = metrics.cashVariance ?? roundMoney("0", calendar.currencyScale);

          if (
            compareDecimal(cashVariance, "0") !== 0 &&
            (!trimmedNotes || trimmedNotes.length < 3)
          ) {
            throw new ValidationDomainError(
              "Closing notes (at least 3 characters) are required when daily cash variance is non-zero.",
              "CLOSING_VARIANCE_NOTES_REQUIRED",
            );
          }

          const totals: DailyClosingMonetaryTotals = {
            totalSales: metrics.totalSales,
            cashSales: metrics.cashSales,
            mmqrSales: metrics.mmqrSales,
            kpaySales: metrics.kpaySales,
            bankCardSales: metrics.bankCardSales,
            otherSales: metrics.otherSales,
            creditSales: metrics.creditSales,
            customerCollections: metrics.customerCollections,
            customerCashCollections: metrics.customerCashCollections,
            refundsTotal: metrics.refundsTotal,
            discountsTotal: metrics.discountsTotal,
            expensesTotal: metrics.expensesTotal,
            supplierPaymentsTotal: metrics.supplierPaymentsTotal,
            openingCashTotal: metrics.openingCashTotal,
            expectedClosingCash: metrics.expectedClosingCash,
            actualClosingCash,
            cashVariance,
          };

          const snapshotData: DailyClosingSnapshotPayload = {
            metrics: {
              ...metrics,
              actualClosingCash,
              cashVariance,
            },
            cashierSummaries,
            sessions: sessions.map((s) => ({
              ...s,
              openedAt: s.openedAt.toISOString(),
              closedAt: s.closedAt ? s.closedAt.toISOString() : null,
              reviewedAt: s.reviewedAt ? s.reviewedAt.toISOString() : null,
              handoverAcknowledgedByOutgoingAt: s.handoverAcknowledgedByOutgoingAt
                ? s.handoverAcknowledgedByOutgoingAt.toISOString()
                : null,
              handoverAcknowledgedByIncomingAt: s.handoverAcknowledgedByIncomingAt
                ? s.handoverAcknowledgedByIncomingAt.toISOString()
                : null,
            })),
          };

          const now = new Date();
          let detail: DailyClosingDetailRecord;

          if (!existing) {
            const closingNumber = await this.numberSequences.nextSequenceNumber(
              principal.tenantId,
              "DAILY_CLOSING",
              input.branchId,
            );
            detail = await this.repo.createDailyClosingWithSnapshot({
              id: uuidv7(),
              snapshotId: uuidv7(),
              tenantId: principal.tenantId,
              branchId: input.branchId,
              closingNumber,
              businessDate: parseBusinessDateToUtcDate(input.businessDate),
              currencyCode: calendar.defaultCurrency,
              totals,
              sessionCount: metrics.sessionCount,
              confirmedById: principal.actorId,
              confirmedAt: now,
              notes: trimmedNotes,
              snapshotData,
            });
          } else {
            const existingDetail = await this.repo.findDailyClosingDetailById(
              principal.tenantId,
              existing.id,
            );
            const maxVersion =
              existingDetail?.snapshots.reduce(
                (max, snap) => Math.max(max, snap.snapshotVersion),
                0,
              ) ?? 0;
            detail = await this.repo.reconfirmDailyClosingWithSnapshot({
              tenantId: principal.tenantId,
              dailyClosingId: existing.id,
              snapshotId: uuidv7(),
              snapshotVersion: maxVersion + 1,
              totals,
              sessionCount: metrics.sessionCount,
              confirmedById: principal.actorId,
              confirmedAt: now,
              notes: trimmedNotes,
              snapshotData,
            });
          }

          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "DAILY_CLOSING_CONFIRMED",
            entityType: "DAILY_CLOSING",
            entityId: detail.id,
            newValues: {
              closingNumber: detail.closingNumber,
              branchId: detail.branchId,
              businessDate: detail.businessDate,
              status: detail.status,
              totalSales: detail.totalSales,
              expectedClosingCash: detail.expectedClosingCash,
              actualClosingCash: detail.actualClosingCash,
              cashVariance: detail.cashVariance,
              reopenCount: detail.reopenCount,
            },
            requestId: principal.requestId,
          });

          return {
            ...detail,
            snapshot: snapshotData,
          };
        },
      });
    });
  }

  async reopenDailyClosing(
    principal: StaffTenantContext,
    id: string,
    idempotencyKey: string,
    input: { readonly reason: string },
  ): Promise<IdempotentExecutionResult<SerializedDailyClosingDetail>> {
    if (principal.sessionKind === "POS_PIN") {
      throw new ForbiddenDomainError(
        "Reopening a daily closing requires a full password session.",
        "PASSWORD_SESSION_REQUIRED",
      );
    }

    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 5) {
      throw new ValidationDomainError(
        "Reopen reason must be at least 5 characters.",
        "INVALID_REASON",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preCheck = await this.repo.findDailyClosingDetailById(principal.tenantId, id);
      if (!preCheck) {
        throw new NotFoundDomainError(
          `Daily closing "${id}" not found.`,
          "DAILY_CLOSING_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, preCheck.branchId);

      return this.idempotency.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/daily-closings/${id}/reopen`,
        idempotencyKey,
        payload: { id, reason: trimmedReason },
        successStatusCode: 200,
        work: async () => {
          const locked = await this.repo.lockDailyClosingById(principal.tenantId, id);
          if (!locked) {
            throw new NotFoundDomainError(
              `Daily closing "${id}" not found.`,
              "DAILY_CLOSING_NOT_FOUND",
            );
          }
          assertBranchAccess(principal, locked.branchId);
          if (locked.status !== "CONFIRMED") {
            throw new ConflictDomainError(
              `Only CONFIRMED daily closings can be reopened (current status: ${locked.status}).`,
              "DAILY_CLOSING_NOT_CONFIRMED",
            );
          }

          const currentDetail = await this.repo.findDailyClosingDetailById(
            principal.tenantId,
            locked.id,
          );
          const latestSnapshot = currentDetail?.snapshots[0]?.snapshotData;
          if (!latestSnapshot) {
            throw new Error("Confirmed daily closing snapshot is missing.");
          }
          const maxVersion =
            currentDetail.snapshots.reduce((max, snap) => Math.max(max, snap.snapshotVersion), 0) ??
            0;

          const reopened = await this.repo.reopenDailyClosingWithSnapshot({
            tenantId: principal.tenantId,
            dailyClosingId: locked.id,
            snapshotId: uuidv7(),
            snapshotVersion: maxVersion + 1,
            reopenCount: locked.reopenCount + 1,
            reopenedById: principal.actorId,
            reopenedAt: new Date(),
            reason: trimmedReason,
            snapshotData: latestSnapshot,
          });

          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "DAILY_CLOSING_REOPENED",
            entityType: "DAILY_CLOSING",
            entityId: reopened.id,
            oldValues: { status: locked.status, reopenCount: locked.reopenCount },
            newValues: {
              status: reopened.status,
              reopenCount: reopened.reopenCount,
              lastReopenReason: reopened.lastReopenReason,
            },
            requestId: principal.requestId,
          });

          return {
            ...reopened,
            snapshot: reopened.snapshots[0]?.snapshotData ?? null,
          };
        },
      });
    });
  }
}
