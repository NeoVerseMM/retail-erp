import { Inject, Injectable } from "@nestjs/common";
import { compareDecimal, roundMoney, subtractMoney, toDecimal } from "@retail-erp/shared-utils";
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
  resolveScopedBranchFilter,
} from "../../../common/domain/branch-scope.js";
import { parseBusinessDateToUtcDate } from "../../../common/domain/business-date.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  assertVarianceExplained,
  calculateCountTotal,
  calculateExpectedCash,
  calculateVariance,
  type CountDenominationInput,
  DEFAULT_MMK_DENOMINATIONS,
} from "../domain/cash-calculator.js";
import {
  CASH_MANAGEMENT_REPOSITORY_PORT,
  type CashDenominationRecord,
  type CashDrawerRecord,
  type CashierCloseReasonValue,
  type CashierSessionRecord,
  type CashierSessionStatusValue,
  type CashierSessionSummaryData,
  type CashManagementRepositoryPort,
  type PosTerminalRecord,
} from "../domain/cash-management.repository.js";
import { ApprovalsFacade } from "./approvals.facade.js";
import { CashManagementFacade } from "./cash-management.facade.js";

export interface SerializedCashierSessionSummary extends CashierSessionSummaryData {
  readonly expectedCash: string;
}

@Injectable()
export class CashManagementService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(CASH_MANAGEMENT_REPOSITORY_PORT)
    private readonly repo: CashManagementRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequences: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotency: IdempotencyPort,
    @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort: TenantCalendarPort,
    private readonly cashFacade: CashManagementFacade,
    private readonly approvalsFacade: ApprovalsFacade,
    private readonly passwordHasher: PasswordHasherService,
    private readonly auditLogs: AuditLogsFacade,
  ) {}

  // ===========================================================================
  // Denominations
  // ===========================================================================

  async listDenominations(
    principal: StaffTenantContext,
  ): Promise<readonly CashDenominationRecord[]> {
    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      if (calendar.defaultCurrency === "MMK") {
        return this.repo.ensureDefaultDenominations(
          principal.tenantId,
          calendar.defaultCurrency,
          DEFAULT_MMK_DENOMINATIONS,
        );
      }
      return this.repo.listDenominations(principal.tenantId, calendar.defaultCurrency);
    });
  }

  async replaceDenominations(
    principal: StaffTenantContext,
    items: ReadonlyArray<{
      readonly value: string;
      readonly isActive: boolean;
      readonly sortOrder?: number;
    }>,
  ): Promise<readonly CashDenominationRecord[]> {
    if (items.length === 0) {
      throw new ValidationDomainError(
        "At least one denomination must be configured.",
        "EMPTY_DENOMINATIONS",
      );
    }

    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const seen = new Set<string>();
    const normalized = items.map((item, idx) => {
      let dec;
      try {
        dec = toDecimal(item.value);
      } catch {
        throw new ValidationDomainError(
          `Invalid denomination value "${item.value}".`,
          "INVALID_DENOMINATION",
        );
      }
      if (!dec.isFinite() || dec.lte(0)) {
        throw new ValidationDomainError(
          `Denomination value "${item.value}" must be greater than zero.`,
          "INVALID_DENOMINATION",
        );
      }
      const key = dec.toFixed(2);
      if (seen.has(key)) {
        throw new ValidationDomainError(
          `Duplicate denomination value "${key}".`,
          "DUPLICATE_DENOMINATION",
        );
      }
      seen.add(key);
      return {
        value: key,
        isActive: item.isActive,
        sortOrder: item.sortOrder ?? idx + 1,
      };
    });

    if (!normalized.some((d) => d.isActive)) {
      throw new ValidationDomainError(
        "At least one denomination must remain active.",
        "NO_ACTIVE_DENOMINATIONS",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const updated = await this.repo.replaceDenominations(
        principal.tenantId,
        calendar.defaultCurrency,
        normalized,
      );
      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CASH_DENOMINATIONS_UPDATED",
        entityType: "CASH_DENOMINATION",
        entityId: principal.tenantId,
        newValues: { currencyCode: calendar.defaultCurrency, items: normalized },
        requestId: principal.requestId,
      });
      return updated;
    });
  }

  // ===========================================================================
  // Drawers
  // ===========================================================================

  async listDrawers(
    principal: StaffTenantContext,
    query: { readonly branchId?: string; readonly includeInactive?: boolean },
  ): Promise<readonly CashDrawerRecord[]> {
    const scope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.repo.listDrawers(principal.tenantId, {
        ...scope,
        includeInactive: query.includeInactive,
      }),
    );
  }

  async createDrawer(
    principal: StaffTenantContext,
    input: { readonly branchId: string; readonly code: string; readonly name: string },
  ): Promise<CashDrawerRecord> {
    assertBranchAccess(principal, input.branchId);
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.assertActiveBranchExists(principal.tenantId, input.branchId);
      const created = await this.repo.createDrawer({
        id: uuidv7(),
        tenantId: principal.tenantId,
        branchId: input.branchId,
        code,
        name,
        isActive: true,
      });
      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CASH_DRAWER_CREATED",
        entityType: "CASH_DRAWER",
        entityId: created.id,
        newValues: { branchId: created.branchId, code: created.code, name: created.name },
        requestId: principal.requestId,
      });
      return created;
    });
  }

  async updateDrawer(
    principal: StaffTenantContext,
    drawerId: string,
    patch: { readonly name?: string; readonly isActive?: boolean },
  ): Promise<CashDrawerRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.repo.findDrawerById(principal.tenantId, drawerId);
      if (!existing) {
        throw new NotFoundDomainError(
          `Cash drawer "${drawerId}" not found.`,
          "CASH_DRAWER_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, existing.branchId);
      const updated = await this.repo.updateDrawer(principal.tenantId, drawerId, {
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      });
      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CASH_DRAWER_UPDATED",
        entityType: "CASH_DRAWER",
        entityId: updated.id,
        oldValues: { name: existing.name, isActive: existing.isActive },
        newValues: { name: updated.name, isActive: updated.isActive },
        requestId: principal.requestId,
      });
      return updated;
    });
  }

  // ===========================================================================
  // POS Terminals
  // ===========================================================================

  async listTerminals(
    principal: StaffTenantContext,
    query: { readonly branchId?: string; readonly includeRevoked?: boolean },
  ): Promise<readonly PosTerminalRecord[]> {
    if (principal.sessionKind === "POS_PIN") {
      throw new ForbiddenDomainError(
        "POS terminal management requires a full password session.",
        "PASSWORD_SESSION_REQUIRED",
      );
    }
    const scope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.repo.listTerminals(principal.tenantId, {
        ...scope,
        includeRevoked: query.includeRevoked,
      }),
    );
  }

  async registerTerminal(
    principal: StaffTenantContext,
    input: { readonly name: string; readonly branchId: string; readonly cashDrawerId: string },
  ): Promise<{
    readonly terminal: PosTerminalRecord;
    readonly deviceToken: string;
    readonly domainCode: string;
  }> {
    if (principal.sessionKind === "POS_PIN") {
      throw new ForbiddenDomainError(
        "POS terminal registration requires a full password session.",
        "PASSWORD_SESSION_REQUIRED",
      );
    }
    assertBranchAccess(principal, input.branchId);
    const deviceToken = this.passwordHasher.generateOpaqueToken(48);
    const deviceTokenHash = this.passwordHasher.sha256Hex(deviceToken);

    const terminal = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.assertActiveBranchExists(principal.tenantId, input.branchId);
      const drawer = await this.repo.findDrawerById(principal.tenantId, input.cashDrawerId);
      if (!drawer || drawer.branchId !== input.branchId || !drawer.isActive) {
        throw new ValidationDomainError(
          "Selected cash drawer does not exist, is inactive, or belongs to another branch.",
          "INVALID_CASH_DRAWER",
        );
      }

      const created = await this.repo.createTerminal({
        id: uuidv7(),
        tenantId: principal.tenantId,
        branchId: input.branchId,
        cashDrawerId: input.cashDrawerId,
        name: input.name.trim(),
        deviceTokenHash,
        registeredById: principal.actorId,
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "POS_TERMINAL_REGISTERED",
        entityType: "POS_TERMINAL",
        entityId: created.id,
        newValues: {
          name: created.name,
          branchId: created.branchId,
          cashDrawerId: created.cashDrawerId,
        },
        requestId: principal.requestId,
      });

      return created;
    });

    const domainCode = await this.resolveTenantDomainCode(principal.tenantId);
    return {
      terminal,
      deviceToken,
      domainCode,
    };
  }

  async revokeTerminal(
    principal: StaffTenantContext,
    terminalId: string,
    reason: string,
  ): Promise<PosTerminalRecord> {
    if (principal.sessionKind === "POS_PIN") {
      throw new ForbiddenDomainError(
        "POS terminal revocation requires a full password session.",
        "PASSWORD_SESSION_REQUIRED",
      );
    }
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.repo.findTerminalById(principal.tenantId, terminalId);
      if (!existing) {
        throw new NotFoundDomainError(
          `POS terminal "${terminalId}" not found.`,
          "POS_TERMINAL_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, existing.branchId);
      if (!existing.isActive) {
        throw new ConflictDomainError(
          "POS terminal has already been revoked.",
          "POS_TERMINAL_ALREADY_REVOKED",
        );
      }

      const revoked = await this.repo.revokeTerminal(
        principal.tenantId,
        terminalId,
        principal.actorId,
        new Date(),
      );

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "POS_TERMINAL_REVOKED",
        entityType: "POS_TERMINAL",
        entityId: revoked.id,
        newValues: {
          name: revoked.name,
          reason: reason.trim(),
          revokedAt: revoked.revokedAt?.toISOString() ?? null,
        },
        requestId: principal.requestId,
      });

      return revoked;
    });
  }

  private async resolveTenantDomainCode(tenantId: string): Promise<string> {
    return (await this.repo.findTenantDomainCode(tenantId)) ?? "";
  }

  // ===========================================================================
  // Cashier Sessions
  // ===========================================================================

  async getCurrentSession(
    principal: StaffTenantContext,
    branchId?: string,
    cashDrawerId?: string,
  ): Promise<{
    readonly session: CashierSessionRecord | null;
    readonly pendingHandover: {
      readonly sessionId: string;
      readonly sessionNumber: string;
      readonly cashDrawerId: string;
      readonly cashDrawerCode: string;
      readonly cashDrawerName: string;
      readonly cashierName: string;
      readonly closedAt: Date;
    } | null;
  }> {
    const targetBranchId = branchId ?? principal.branchId;
    if (!targetBranchId) {
      return { session: null, pendingHandover: null };
    }
    assertBranchAccess(principal, targetBranchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const session = await this.repo.findOpenSessionForUserInBranch(
        principal.tenantId,
        targetBranchId,
        principal.actorId,
      );
      if (session) {
        return { session, pendingHandover: null };
      }

      let targetDrawerId: string | undefined =
        principal.sessionKind === "POS_PIN" && principal.cashDrawerId
          ? principal.cashDrawerId
          : cashDrawerId;

      if (!targetDrawerId) {
        const drawers = await this.repo.listDrawers(principal.tenantId, {
          branchId: targetBranchId,
          includeInactive: false,
        });
        if (drawers.length === 1 && drawers[0]) {
          targetDrawerId = drawers[0].id;
        }
      }

      if (!targetDrawerId) {
        return { session: null, pendingHandover: null };
      }

      const pending = await this.repo.findLatestHandoverPendingSession(
        principal.tenantId,
        targetDrawerId,
      );
      if (!pending || !pending.closedAt) {
        return { session: null, pendingHandover: null };
      }

      return {
        session: null,
        pendingHandover: {
          sessionId: pending.id,
          sessionNumber: pending.sessionNumber,
          cashDrawerId: pending.cashDrawerId,
          cashDrawerCode: pending.cashDrawerCode,
          cashDrawerName: pending.cashDrawerName,
          cashierName: pending.cashierName,
          closedAt: pending.closedAt,
        },
      };
    });
  }

  async listSessions(
    principal: StaffTenantContext,
    query: {
      readonly branchId?: string;
      readonly cashierUserId?: string;
      readonly status?: CashierSessionStatusValue;
      readonly fromDate?: string;
      readonly toDate?: string;
      readonly page: number;
      readonly limit: number;
    },
  ) {
    const scope = resolveScopedBranchFilter(principal, query.branchId);
    const canViewAll = principal.permissions.includes("cash.session.view_all");
    const effectiveCashierUserId = canViewAll ? query.cashierUserId : principal.actorId;

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const res = await this.repo.listSessions({
        tenantId: principal.tenantId,
        ...scope,
        cashierUserId: effectiveCashierUserId,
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

  async openSession(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly cashDrawerId?: string;
      readonly denominations: readonly CountDenominationInput[];
      readonly handoverFromSessionId?: string;
      readonly handoverNote?: string;
    },
  ): Promise<IdempotentExecutionResult<CashierSessionRecord>> {
    assertBranchAccess(principal, input.branchId);
    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.assertActiveBranchExists(principal.tenantId, input.branchId);

      return this.idempotency.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/cashier-sessions/open",
        idempotencyKey,
        payload: input,
        successStatusCode: 201,
        work: async () => {
          const now = new Date();
          const businessDateStr = await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            input.branchId,
            now,
          );

          let targetDrawerId: string | undefined =
            principal.sessionKind === "POS_PIN" && principal.cashDrawerId
              ? principal.cashDrawerId
              : input.cashDrawerId;

          if (!targetDrawerId) {
            const drawers = await this.repo.listDrawers(principal.tenantId, {
              branchId: input.branchId,
              includeInactive: false,
            });
            if (drawers.length === 1 && drawers[0]) {
              targetDrawerId = drawers[0].id;
            } else {
              throw new ValidationDomainError(
                "cashDrawerId is required when multiple or zero drawers exist on the branch.",
                "CASH_DRAWER_REQUIRED",
              );
            }
          }

          const drawer = await this.repo.findDrawerById(principal.tenantId, targetDrawerId);
          if (!drawer || drawer.branchId !== input.branchId || !drawer.isActive) {
            throw new ValidationDomainError(
              "Selected cash drawer does not exist, is inactive, or belongs to another branch.",
              "INVALID_CASH_DRAWER",
            );
          }

          const activeDenominations =
            calendar.defaultCurrency === "MMK"
              ? (
                  await this.repo.ensureDefaultDenominations(
                    principal.tenantId,
                    calendar.defaultCurrency,
                    DEFAULT_MMK_DENOMINATIONS,
                  )
                ).filter((d) => d.isActive)
              : (
                  await this.repo.listDenominations(principal.tenantId, calendar.defaultCurrency)
                ).filter((d) => d.isActive);

          const countResult = calculateCountTotal(
            input.denominations,
            activeDenominations,
            calendar.currencyScale,
          );

          const pendingHandover = await this.repo.findLatestHandoverPendingSession(
            principal.tenantId,
            drawer.id,
          );

          let handoverFromSessionId: string | null = null;
          let handoverDifference: string | null = null;
          const handoverNote: string | null = input.handoverNote?.trim() || null;

          if (pendingHandover) {
            if (!input.handoverFromSessionId) {
              throw new ConflictDomainError(
                `Drawer "${drawer.name}" has a pending handover from session ${pendingHandover.sessionNumber}. Confirm handover to open the next session.`,
                "HANDOVER_PENDING",
                [
                  {
                    field: "handoverFromSessionId",
                    message: pendingHandover.id,
                    code: pendingHandover.sessionNumber,
                  },
                ],
              );
            }
            if (input.handoverFromSessionId !== pendingHandover.id) {
              throw new ValidationDomainError(
                "handoverFromSessionId must match the latest pending handover session on this drawer.",
                "INVALID_HANDOVER_SESSION",
              );
            }
            const prevActual = pendingHandover.actualClosingCash ?? "0";
            const diff = subtractMoney(countResult.totalAmount, prevActual, calendar.currencyScale);
            if (compareDecimal(diff, "0") !== 0 && (!handoverNote || handoverNote.length < 3)) {
              throw new ValidationDomainError(
                "A handover note (at least 3 characters) is required when opening float differs from previous handover closing cash.",
                "HANDOVER_NOTE_REQUIRED",
              );
            }
            handoverFromSessionId = pendingHandover.id;
            handoverDifference = diff;
          } else if (input.handoverFromSessionId) {
            throw new ValidationDomainError(
              "No pending handover session exists on this cash drawer.",
              "INVALID_HANDOVER_SESSION",
            );
          }

          const businessDate = parseBusinessDateToUtcDate(businessDateStr);
          const sessionNumber = await this.numberSequences.nextSequenceNumber(
            principal.tenantId,
            "CASHIER_SESSION",
            input.branchId,
          );

          const created = await this.repo.createSessionWithOpeningCount({
            sessionId: uuidv7(),
            countId: uuidv7(),
            tenantId: principal.tenantId,
            branchId: input.branchId,
            cashDrawerId: drawer.id,
            posTerminalId: principal.posTerminalId ?? null,
            sessionNumber,
            businessDate,
            cashierUserId: principal.actorId,
            cashierMembershipId: principal.membershipId,
            openedAt: now,
            openingFloat: countResult.totalAmount,
            currencyCode: calendar.defaultCurrency,
            handoverFromSessionId,
            handoverDifference,
            handoverNote,
            countLines: countResult.lines.map((l) => ({
              id: uuidv7(),
              denominationValue: l.denominationValue,
              quantity: l.quantity,
              lineTotal: l.lineTotal,
            })),
          });

          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "CASHIER_SESSION_OPENED",
            entityType: "CASHIER_SESSION",
            entityId: created.id,
            newValues: {
              sessionNumber: created.sessionNumber,
              branchId: created.branchId,
              cashDrawerId: created.cashDrawerId,
              businessDate: created.businessDate,
              openingFloat: created.openingFloat,
              handoverFromSessionId: created.handoverFromSessionId,
              handoverDifference: created.handoverDifference,
            },
            requestId: principal.requestId,
          });

          return created;
        },
      });
    });
  }

  async getSessionSummary(
    principal: StaffTenantContext,
    sessionId: string,
  ): Promise<SerializedCashierSessionSummary> {
    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const summary = await this.repo.getSessionSummaryData(principal.tenantId, sessionId);
      if (!summary) {
        throw new NotFoundDomainError(
          `Cashier session "${sessionId}" not found.`,
          "CASHIER_SESSION_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, summary.session.branchId);
      if (
        summary.session.cashierUserId !== principal.actorId &&
        !principal.permissions.includes("cash.session.view_all")
      ) {
        throw new ForbiddenDomainError(
          "You do not have permission to view another cashier's session.",
          "INSUFFICIENT_PERMISSIONS",
        );
      }

      const expectedCash = calculateExpectedCash(
        summary.session.openingFloat,
        summary.movements.map((m) => ({ movementType: m.movementType, amount: m.amount })),
        calendar.currencyScale,
      );

      return {
        ...summary,
        expectedCash,
      };
    });
  }

  async recordManualCashMovement(
    principal: StaffTenantContext,
    sessionId: string,
    idempotencyKey: string,
    input: {
      readonly type: "CASH_DROP" | "OTHER_CASH_IN";
      readonly amount: string;
      readonly reason: string;
      readonly approvalToken?: string;
    },
  ): Promise<IdempotentExecutionResult<SerializedCashierSessionSummary>> {
    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new ValidationDomainError("Reason must be at least 3 characters.", "INVALID_REASON");
    }

    let amountStr: string;
    try {
      const dec = toDecimal(input.amount);
      if (!dec.isFinite() || dec.lte(0) || !dec.equals(roundMoney(dec, calendar.currencyScale))) {
        throw new Error("Invalid amount");
      }
      amountStr = roundMoney(dec, calendar.currencyScale);
    } catch {
      throw new ValidationDomainError(
        `Amount "${input.amount}" must be positive with at most ${calendar.currencyScale} decimal places.`,
        "INVALID_AMOUNT",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preSession = await this.repo.findSessionById(principal.tenantId, sessionId);
      if (!preSession) {
        throw new NotFoundDomainError(
          `Cashier session "${sessionId}" not found.`,
          "CASHIER_SESSION_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, preSession.branchId);

      return this.idempotency.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/cashier-sessions/${sessionId}/cash-movements`,
        idempotencyKey,
        payload: { sessionId, type: input.type, amount: amountStr, reason: trimmedReason },
        successStatusCode: 201,
        work: async () => {
          const now = new Date();
          await this.cashFacade.assertBusinessDateStringOpenInCurrentTx(
            principal.tenantId,
            preSession.branchId,
            preSession.businessDate,
          );
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preSession.branchId,
            now,
          );

          const locked = await this.repo.lockSessionById(principal.tenantId, sessionId);
          if (!locked) {
            throw new NotFoundDomainError(
              `Cashier session "${sessionId}" not found.`,
              "CASHIER_SESSION_NOT_FOUND",
            );
          }
          if (locked.cashierUserId !== principal.actorId) {
            throw new ForbiddenDomainError(
              "Only the active session owner can post cash-in or cash-drop movements.",
              "CASHIER_SESSION_OWNER_REQUIRED",
            );
          }
          if (locked.status !== "OPEN") {
            throw new ConflictDomainError(
              "Cashier session is already closed.",
              "CASHIER_SESSION_NOT_OPEN",
            );
          }

          let approvedById: string | null = null;
          if (input.type === "CASH_DROP") {
            const approval =
              await this.approvalsFacade.assertPermissionOrConsumeApprovalInCurrentTx(principal, {
                permission: "cash.session.review",
                action: "CASH_DROP",
                branchId: locked.branchId,
                binding: {
                  cashierSessionId: locked.id,
                  amount: amountStr,
                },
                approvalToken: input.approvalToken,
                consumedEntityType: "CASHIER_SESSION",
                consumedEntityId: locked.id,
              });
            approvedById = approval.approvedById;
          }

          const movementSourceId = uuidv7();
          await this.cashFacade.postCashMovementInCurrentTx(principal, {
            cashierSessionId: locked.id,
            branchId: locked.branchId,
            movementType: input.type,
            amount: amountStr,
            sourceType: input.type,
            sourceId: movementSourceId,
            occurredAt: new Date(),
            reason: trimmedReason,
            approvedById,
          });

          const summary = await this.repo.getSessionSummaryData(principal.tenantId, locked.id);
          if (!summary) {
            throw new Error("Updated session summary missing.");
          }
          const expectedCash = calculateExpectedCash(
            summary.session.openingFloat,
            summary.movements.map((m) => ({ movementType: m.movementType, amount: m.amount })),
            calendar.currencyScale,
          );
          return { ...summary, expectedCash };
        },
      });
    });
  }

  async closeSession(
    principal: StaffTenantContext,
    sessionId: string,
    idempotencyKey: string,
    input: {
      readonly denominations: readonly CountDenominationInput[];
      readonly closeReason: CashierCloseReasonValue;
      readonly varianceReason?: string;
    },
  ): Promise<IdempotentExecutionResult<CashierSessionRecord>> {
    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preCheck = await this.repo.findSessionById(principal.tenantId, sessionId);
      if (!preCheck) {
        throw new NotFoundDomainError(
          `Cashier session "${sessionId}" not found.`,
          "CASHIER_SESSION_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, preCheck.branchId);
      if (
        preCheck.cashierUserId !== principal.actorId &&
        !principal.permissions.includes("cash.session.review")
      ) {
        throw new ForbiddenDomainError(
          "You do not have permission to close another cashier's session.",
          "INSUFFICIENT_PERMISSIONS",
        );
      }

      return this.idempotency.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/cashier-sessions/${sessionId}/close`,
        idempotencyKey,
        payload: { sessionId, ...input },
        successStatusCode: 200,
        work: async () => {
          await this.cashFacade.assertBusinessDateStringOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            preCheck.businessDate,
          );

          const locked = await this.repo.lockSessionById(principal.tenantId, sessionId);
          if (!locked) {
            throw new NotFoundDomainError(
              `Cashier session "${sessionId}" not found.`,
              "CASHIER_SESSION_NOT_FOUND",
            );
          }
          if (locked.status !== "OPEN") {
            throw new ConflictDomainError(
              "Cashier session is already closed.",
              "CASHIER_SESSION_ALREADY_CLOSED",
            );
          }

          const activeDenominations =
            calendar.defaultCurrency === "MMK"
              ? (
                  await this.repo.ensureDefaultDenominations(
                    principal.tenantId,
                    calendar.defaultCurrency,
                    DEFAULT_MMK_DENOMINATIONS,
                  )
                ).filter((d) => d.isActive)
              : (
                  await this.repo.listDenominations(principal.tenantId, calendar.defaultCurrency)
                ).filter((d) => d.isActive);

          const countResult = calculateCountTotal(
            input.denominations,
            activeDenominations,
            calendar.currencyScale,
          );

          const movements = await this.repo.listMovementsForSession(principal.tenantId, locked.id);
          const expectedClosingCash = calculateExpectedCash(
            locked.openingFloat,
            movements.map((m) => ({ movementType: m.movementType, amount: m.amount })),
            calendar.currencyScale,
          );
          const cashVariance = calculateVariance(
            countResult.totalAmount,
            expectedClosingCash,
            calendar.currencyScale,
          );
          const normalizedReason = assertVarianceExplained(cashVariance, input.varianceReason);

          const closed = await this.repo.closeSessionWithCount({
            tenantId: principal.tenantId,
            sessionId: locked.id,
            countId: uuidv7(),
            closeReason: input.closeReason,
            closedAt: new Date(),
            closedById: principal.actorId,
            currencyCode: calendar.defaultCurrency,
            expectedClosingCash,
            actualClosingCash: countResult.totalAmount,
            cashVariance,
            varianceReason: normalizedReason,
            countLines: countResult.lines.map((l) => ({
              id: uuidv7(),
              denominationValue: l.denominationValue,
              quantity: l.quantity,
              lineTotal: l.lineTotal,
            })),
          });

          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "CASHIER_SESSION_CLOSED",
            entityType: "CASHIER_SESSION",
            entityId: closed.id,
            newValues: {
              sessionNumber: closed.sessionNumber,
              closeReason: closed.closeReason,
              expectedClosingCash: closed.expectedClosingCash,
              actualClosingCash: closed.actualClosingCash,
              cashVariance: closed.cashVariance,
              varianceReason: closed.varianceReason,
            },
            requestId: principal.requestId,
          });

          return closed;
        },
      });
    });
  }

  async reviewSession(
    principal: StaffTenantContext,
    sessionId: string,
    notes?: string,
  ): Promise<CashierSessionRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.repo.findSessionById(principal.tenantId, sessionId);
      if (!existing) {
        throw new NotFoundDomainError(
          `Cashier session "${sessionId}" not found.`,
          "CASHIER_SESSION_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, existing.branchId);
      await this.cashFacade.assertBusinessDateStringOpenInCurrentTx(
        principal.tenantId,
        existing.branchId,
        existing.businessDate,
      );

      const locked = await this.repo.lockSessionById(principal.tenantId, sessionId);
      if (!locked) {
        throw new NotFoundDomainError(
          `Cashier session "${sessionId}" not found.`,
          "CASHIER_SESSION_NOT_FOUND",
        );
      }
      if (locked.status === "OPEN") {
        throw new ConflictDomainError(
          "An open cashier session must be closed before review.",
          "CASHIER_SESSION_STILL_OPEN",
        );
      }
      if (locked.status === "REVIEWED") {
        throw new ConflictDomainError(
          "Cashier session has already been reviewed.",
          "CASHIER_SESSION_ALREADY_REVIEWED",
        );
      }
      if (locked.cashierUserId === principal.actorId || locked.closedById === principal.actorId) {
        throw new ForbiddenDomainError(
          "Self-review of a cashier session you operated or closed is not allowed.",
          "SELF_REVIEW_NOT_ALLOWED",
        );
      }

      const reviewed = await this.repo.reviewSession({
        tenantId: principal.tenantId,
        sessionId: locked.id,
        reviewedById: principal.actorId,
        reviewedAt: new Date(),
        reviewNotes: notes?.trim() || null,
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CASHIER_SESSION_REVIEWED",
        entityType: "CASHIER_SESSION",
        entityId: reviewed.id,
        oldValues: { status: locked.status },
        newValues: { status: reviewed.status, reviewNotes: reviewed.reviewNotes },
        requestId: principal.requestId,
      });

      return reviewed;
    });
  }

  async applyClosingCorrection(
    principal: StaffTenantContext,
    sessionId: string,
    input: { readonly denominations: readonly CountDenominationInput[]; readonly reason: string },
  ): Promise<CashierSessionRecord> {
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new ValidationDomainError(
        "Correction reason must be at least 3 characters.",
        "INVALID_REASON",
      );
    }

    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.repo.findSessionById(principal.tenantId, sessionId);
      if (!existing) {
        throw new NotFoundDomainError(
          `Cashier session "${sessionId}" not found.`,
          "CASHIER_SESSION_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, existing.branchId);
      await this.cashFacade.assertBusinessDateStringOpenInCurrentTx(
        principal.tenantId,
        existing.branchId,
        existing.businessDate,
      );

      const locked = await this.repo.lockSessionById(principal.tenantId, sessionId);
      if (!locked) {
        throw new NotFoundDomainError(
          `Cashier session "${sessionId}" not found.`,
          "CASHIER_SESSION_NOT_FOUND",
        );
      }
      if (locked.status === "OPEN") {
        throw new ConflictDomainError(
          "Closing corrections only apply to closed sessions.",
          "CASHIER_SESSION_STILL_OPEN",
        );
      }

      const activeDenominations =
        calendar.defaultCurrency === "MMK"
          ? (
              await this.repo.ensureDefaultDenominations(
                principal.tenantId,
                calendar.defaultCurrency,
                DEFAULT_MMK_DENOMINATIONS,
              )
            ).filter((d) => d.isActive)
          : (
              await this.repo.listDenominations(principal.tenantId, calendar.defaultCurrency)
            ).filter((d) => d.isActive);

      const countResult = calculateCountTotal(
        input.denominations,
        activeDenominations,
        calendar.currencyScale,
      );

      const expectedClosingCash = locked.expectedClosingCash ?? "0";
      const cashVariance = calculateVariance(
        countResult.totalAmount,
        expectedClosingCash,
        calendar.currencyScale,
      );

      const corrected = await this.repo.applyClosingCorrection({
        tenantId: principal.tenantId,
        sessionId: locked.id,
        countId: uuidv7(),
        countedById: principal.actorId,
        countedAt: new Date(),
        currencyCode: calendar.defaultCurrency,
        actualClosingCash: countResult.totalAmount,
        cashVariance,
        reason: trimmedReason,
        countLines: countResult.lines.map((l) => ({
          id: uuidv7(),
          denominationValue: l.denominationValue,
          quantity: l.quantity,
          lineTotal: l.lineTotal,
        })),
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CASHIER_SESSION_CLOSING_CORRECTED",
        entityType: "CASHIER_SESSION",
        entityId: corrected.id,
        oldValues: {
          status: locked.status,
          actualClosingCash: locked.actualClosingCash,
          cashVariance: locked.cashVariance,
          varianceReason: locked.varianceReason,
        },
        newValues: {
          status: corrected.status,
          actualClosingCash: corrected.actualClosingCash,
          cashVariance: corrected.cashVariance,
          varianceReason: corrected.varianceReason,
        },
        requestId: principal.requestId,
      });

      return corrected;
    });
  }
}
