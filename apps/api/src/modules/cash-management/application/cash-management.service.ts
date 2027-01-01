import { Inject, Injectable, Optional } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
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
  assertBranchAnyPermission,
  hasBranchPermission,
  resolveBranchFilterForAnyPermission,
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
import { AUTH_SESSION_VERIFIER_PORT } from "../../../common/application/auth-session-verifier.port.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  DEFAULT_CASH_OPERATIONS_CONFIG,
  type CashOperationsConfig,
} from "../../settings/domain/cash-operations-config.js";
import {
  assertVarianceExplained,
  calculateExpectedCash,
  calculateVariance,
  normalizeSimpleCashAmount,
  type OpeningFloatSuggestion,
  resolveOpeningFloatSuggestion,
  type SessionCashBreakdown,
  summarizeSessionCashMovements,
} from "../domain/cash-calculator.js";
import {
  type ActiveDrawerSessionSummary,
  CASH_MANAGEMENT_REPOSITORY_PORT,
  type CashDrawerRecord,
  type CashierCloseReasonValue,
  type CashierSessionRecord,
  type CashierSessionStatusValue,
  type CashierSessionSummaryData,
  type CashManagementRepositoryPort,
  type PosTerminalRecord,
  type ReviewDecisionValue,
} from "../domain/cash-management.repository.js";
import { ApprovalsFacade } from "./approvals.facade.js";
import { CashManagementFacade } from "./cash-management.facade.js";

export interface SerializedCashierSessionSummary extends CashierSessionSummaryData {
  readonly blindCountActive: boolean;
  readonly canConvertHandoverToEndOfDay: boolean;
  readonly expectedCash: string | null;
  readonly cashBreakdown: SessionCashBreakdown | null;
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
    private readonly settingsFacade: SettingsFacade,
    private readonly accountingFacade: AccountingFacade,
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}

  // ===========================================================================
  // Drawers
  // ===========================================================================

  async listDrawers(
    principal: StaffTenantContext,
    query: { readonly branchId?: string; readonly includeInactive?: boolean },
  ): Promise<readonly CashDrawerRecord[]> {
    const scope = resolveBranchFilterForAnyPermission(
      principal,
      query.branchId,
      [
        "cash.session.operate",
        "cash.session.view_all",
        "cash.session.review",
        "cash.settings.manage",
        "sales.create",
      ],
      "Permission to view cash drawers is required.",
    );
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.repo.listDrawers(principal.tenantId, {
        ...scope,
        includeInactive: query.includeInactive,
      }),
    );
  }

  async createDrawer(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly code: string;
      readonly name: string;
      readonly defaultOpeningFloat?: string;
    },
  ): Promise<CashDrawerRecord> {
    assertBranchAccess(principal, input.branchId);
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const defaultOpeningFloat =
      input.defaultOpeningFloat !== undefined
        ? normalizeSimpleCashAmount(
            input.defaultOpeningFloat,
            calendar.currencyScale,
            "Default opening float",
          )
        : roundMoney("0", calendar.currencyScale);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.assertActiveBranchExists(principal.tenantId, input.branchId);
      const created = await this.repo.createDrawer({
        id: uuidv7(),
        tenantId: principal.tenantId,
        branchId: input.branchId,
        code,
        name,
        defaultOpeningFloat,
        isActive: true,
      });
      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CASH_DRAWER_CREATED",
        entityType: "CASH_DRAWER",
        entityId: created.id,
        newValues: {
          branchId: created.branchId,
          code: created.code,
          name: created.name,
          defaultOpeningFloat: created.defaultOpeningFloat,
        },
        requestId: principal.requestId,
      });
      return created;
    });
  }

  async updateDrawer(
    principal: StaffTenantContext,
    drawerId: string,
    patch: {
      readonly name?: string;
      readonly defaultOpeningFloat?: string;
      readonly isActive?: boolean;
    },
  ): Promise<CashDrawerRecord> {
    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const normalizedDefaultFloat =
      patch.defaultOpeningFloat !== undefined
        ? normalizeSimpleCashAmount(
            patch.defaultOpeningFloat,
            calendar.currencyScale,
            "Default opening float",
          )
        : undefined;

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.repo.findDrawerById(principal.tenantId, drawerId);
      if (!existing) {
        throw new NotFoundDomainError(
          `Cash drawer "${drawerId}" not found.`,
          "CASH_DRAWER_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, existing.branchId);
      if (patch.isActive === false && existing.isActive) {
        const openSession = await this.repo.findOpenSessionForDrawer(principal.tenantId, drawerId);
        if (openSession) {
          throw new ConflictDomainError(
            `Cash drawer "${existing.code}" cannot be deactivated while session ${openSession.sessionNumber} is open. Close that session first.`,
            "CASH_DRAWER_HAS_OPEN_SESSION",
          );
        }
        const pendingHandover = await this.repo.findLatestHandoverPendingSession(
          principal.tenantId,
          drawerId,
        );
        if (pendingHandover) {
          throw new ConflictDomainError(
            `Cash drawer "${existing.code}" has a pending handover from session ${pendingHandover.sessionNumber}. Accept or convert that handover to End of Day first.`,
            "CASH_DRAWER_HAS_PENDING_HANDOVER",
          );
        }
      }
      const updated = await this.repo.updateDrawer(principal.tenantId, drawerId, {
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(normalizedDefaultFloat !== undefined
          ? { defaultOpeningFloat: normalizedDefaultFloat }
          : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      });
      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CASH_DRAWER_UPDATED",
        entityType: "CASH_DRAWER",
        entityId: updated.id,
        oldValues: {
          name: existing.name,
          defaultOpeningFloat: existing.defaultOpeningFloat,
          isActive: existing.isActive,
        },
        newValues: {
          name: updated.name,
          defaultOpeningFloat: updated.defaultOpeningFloat,
          isActive: updated.isActive,
        },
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
    return this.unitOfWork
      .runInTenantTransaction(principal, async () => {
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
      })
      .then((revoked) => {
        this.moduleRef
          ?.get<AuthSessionVerifierAdapter>(AUTH_SESSION_VERIFIER_PORT, { strict: false })
          ?.invalidateTenant(principal.tenantId);
        return revoked;
      });
  }

  private async resolveTenantDomainCode(tenantId: string): Promise<string> {
    return (await this.repo.findTenantDomainCode(tenantId)) ?? "";
  }

  // ===========================================================================
  // Cashier Sessions
  // ===========================================================================

  private isOwnerAdminPrincipal(principal: StaffTenantContext): boolean {
    return principal.isOwner === true && principal.sessionKind !== "POS_PIN";
  }

  private shouldApplyBlindCount(
    principal: StaffTenantContext,
    branchId: string,
    policy: CashOperationsConfig,
  ): boolean {
    if (!policy.blindCloseForCashiers) {
      return false;
    }
    return (
      !this.isOwnerAdminPrincipal(principal) &&
      !hasBranchPermission(principal, branchId, "cash.session.review")
    );
  }

  private toActiveDrawerSummary(
    record: CashierSessionRecord,
    actorId: string,
  ): ActiveDrawerSessionSummary {
    return {
      sessionId: record.id,
      sessionNumber: record.sessionNumber,
      branchId: record.branchId,
      branchCode: record.branchCode,
      branchName: record.branchName,
      cashDrawerId: record.cashDrawerId,
      cashDrawerCode: record.cashDrawerCode,
      cashDrawerName: record.cashDrawerName,
      cashierUserId: record.cashierUserId,
      cashierName: record.cashierName,
      businessDate: record.businessDate,
      openedAt: record.openedAt,
      isCurrentUser: record.cashierUserId === actorId,
    };
  }

  async getCurrentSession(
    principal: StaffTenantContext,
    branchId?: string,
    cashDrawerId?: string,
  ): Promise<{
    readonly session: CashierSessionRecord | null;
    readonly activeDrawerSession: ActiveDrawerSessionSummary | null;
    readonly openDrawerSessions: readonly ActiveDrawerSessionSummary[];
    readonly activeDrawerCount: number;
    readonly pendingHandover: {
      readonly sessionId: string;
      readonly sessionNumber: string;
      readonly cashDrawerId: string;
      readonly cashDrawerCode: string;
      readonly cashDrawerName: string;
      readonly cashierUserId: string;
      readonly cashierName: string;
      readonly closedAt: Date;
      readonly handoverAcknowledgedByOutgoingAt: Date | null;
    } | null;
    readonly openingFloatSuggestion: OpeningFloatSuggestion | null;
    readonly cashPolicy: CashOperationsConfig;
    readonly pendingReviewCount: number;
  }> {
    const targetBranchId = branchId ?? principal.branchId;
    if (!targetBranchId) {
      return {
        session: null,
        activeDrawerSession: null,
        openDrawerSessions: [],
        activeDrawerCount: 0,
        pendingHandover: null,
        openingFloatSuggestion: null,
        cashPolicy: DEFAULT_CASH_OPERATIONS_CONFIG,
        pendingReviewCount: 0,
      };
    }
    assertBranchAnyPermission(
      principal,
      targetBranchId,
      [
        "cash.session.operate",
        "cash.session.view_all",
        "cash.session.review",
        "cash.settings.manage",
        "sales.create",
      ],
      "Permission to view active cashier session is required.",
    );
    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const cashPolicy = await this.settingsFacade.getCashOperationsConfigInCurrentTx();
      const canReviewPending = hasBranchPermission(
        principal,
        targetBranchId,
        "cash.session.review",
      );
      const pendingReviewCount = canReviewPending
        ? await this.repo.countPendingReviewSessions({
            tenantId: principal.tenantId,
            ...(principal.allowedBranchIds ? { allowedBranchIds: principal.allowedBranchIds } : {}),
          })
        : 0;

      const drawers = await this.repo.listDrawers(principal.tenantId, {
        branchId: targetBranchId,
        includeInactive: false,
      });
      const openSessionsInBranch = await this.repo.listOpenSessionsInBranch(
        principal.tenantId,
        targetBranchId,
      );

      const activeDrawerCount = drawers.length;
      const openDrawerSessions = openSessionsInBranch.map((row) =>
        this.toActiveDrawerSummary(row, principal.actorId),
      );
      const session =
        openSessionsInBranch.find((row) => row.cashierUserId === principal.actorId) ?? null;

      const targetDrawerId: string | undefined =
        principal.sessionKind === "POS_PIN" && principal.cashDrawerId
          ? principal.cashDrawerId
          : (cashDrawerId ??
            session?.cashDrawerId ??
            (drawers.length === 1 && drawers[0] ? drawers[0].id : undefined));

      const activeDrawerSession = targetDrawerId
        ? (openDrawerSessions.find((item) => item.cashDrawerId === targetDrawerId) ?? null)
        : null;

      if (session || !targetDrawerId || activeDrawerSession) {
        return {
          session,
          activeDrawerSession,
          openDrawerSessions,
          activeDrawerCount,
          pendingHandover: null,
          openingFloatSuggestion: null,
          cashPolicy,
          pendingReviewCount,
        };
      }

      const pending = await this.repo.findLatestHandoverPendingSession(
        principal.tenantId,
        targetDrawerId,
      );
      if (pending && pending.closedAt) {
        return {
          session: null,
          activeDrawerSession: null,
          openDrawerSessions,
          activeDrawerCount,
          pendingHandover: {
            sessionId: pending.id,
            sessionNumber: pending.sessionNumber,
            cashDrawerId: pending.cashDrawerId,
            cashDrawerCode: pending.cashDrawerCode,
            cashDrawerName: pending.cashDrawerName,
            cashierUserId: pending.cashierUserId,
            cashierName: pending.cashierName,
            closedAt: pending.closedAt,
            handoverAcknowledgedByOutgoingAt: pending.handoverAcknowledgedByOutgoingAt,
          },
          openingFloatSuggestion: null,
          cashPolicy,
          pendingReviewCount,
        };
      }

      const targetDrawer =
        drawers.find((d) => d.id === targetDrawerId) ??
        (await this.repo.findDrawerById(principal.tenantId, targetDrawerId));
      const designatedPrev = await this.repo.findLatestDesignatedFloatSession(
        principal.tenantId,
        targetDrawerId,
      );

      const openingFloatSuggestion = targetDrawer
        ? resolveOpeningFloatSuggestion({
            drawerDefaultOpeningFloat: targetDrawer.defaultOpeningFloat,
            previousDesignatedSession: designatedPrev
              ? {
                  id: designatedPrev.id,
                  sessionNumber: designatedPrev.sessionNumber,
                  designatedNextFloat: designatedPrev.designatedNextFloat,
                }
              : null,
            currencyScale: calendar.currencyScale,
          })
        : null;

      return {
        session: null,
        activeDrawerSession: null,
        openDrawerSessions,
        activeDrawerCount,
        pendingHandover: null,
        openingFloatSuggestion,
        cashPolicy,
        pendingReviewCount,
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
    const requestedAllOrOther =
      query.cashierUserId === undefined || query.cashierUserId !== principal.actorId;
    let scope = resolveScopedBranchFilter(principal, query.branchId);
    let effectiveCashierUserId: string | undefined;

    if (query.branchId) {
      const canViewAllOnBranch = hasBranchPermission(
        principal,
        query.branchId,
        "cash.session.view_all",
      );
      effectiveCashierUserId = canViewAllOnBranch ? query.cashierUserId : principal.actorId;
    } else if (principal.permissions.includes("cash.session.view_all") && requestedAllOrOther) {
      // Narrow unscoped multi-branch queries strictly to branches where cash.session.view_all is granted
      scope = resolveScopedBranchFilter(principal, undefined, "cash.session.view_all");
      effectiveCashierUserId = query.cashierUserId;
    } else {
      effectiveCashierUserId = principal.actorId;
    }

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
      readonly openingFloatAmount: string;
      readonly openingNote?: string;
      readonly floatOverrideReason?: string;
      readonly overrideApprovalToken?: string;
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
          const sessionId = uuidv7();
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

          const existingUserOpen = await this.repo.findOpenSessionForUserInBranch(
            principal.tenantId,
            input.branchId,
            principal.actorId,
          );
          if (existingUserOpen) {
            throw new ConflictDomainError(
              `You already have an open cashier session (${existingUserOpen.sessionNumber}) on drawer "${existingUserOpen.cashDrawerCode} — ${existingUserOpen.cashDrawerName}" in this branch.`,
              "CASHIER_SESSION_ALREADY_OPEN",
            );
          }

          const existingDrawerOpen = await this.repo.findOpenSessionForDrawer(
            principal.tenantId,
            drawer.id,
          );
          if (existingDrawerOpen) {
            throw new ConflictDomainError(
              `Drawer "${drawer.code} — ${drawer.name}" already has an open cashier session (${existingDrawerOpen.sessionNumber}) opened by ${existingDrawerOpen.cashierName}. Close or hand over that session first.`,
              "DRAWER_SESSION_ALREADY_OPEN",
            );
          }

          const openingFloat = normalizeSimpleCashAmount(
            input.openingFloatAmount,
            calendar.currencyScale,
            "openingFloatAmount",
          );

          const pendingHandover = await this.repo.findLatestHandoverPendingSession(
            principal.tenantId,
            drawer.id,
          );

          let handoverFromSessionId: string | null = null;
          let handoverExpectedAmount: string | null = null;
          let handoverDifference: string | null = null;
          let handoverAcknowledgedByIncomingAt: Date | null = null;
          const handoverNote: string | null = input.handoverNote?.trim() || null;
          const openingNote: string | null = input.openingNote?.trim() || null;
          let floatOverrideReason: string | null = input.floatOverrideReason?.trim() || null;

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
            const prevActual = roundMoney(
              pendingHandover.actualClosingCash ?? "0",
              calendar.currencyScale,
            );
            const diff = subtractMoney(openingFloat, prevActual, calendar.currencyScale);
            if (compareDecimal(diff, "0") !== 0 && (!handoverNote || handoverNote.length < 3)) {
              throw new ValidationDomainError(
                "A handover note (at least 3 characters) is required when opening float differs from previous handover closing cash.",
                "HANDOVER_NOTE_REQUIRED",
              );
            }
            handoverFromSessionId = pendingHandover.id;
            handoverExpectedAmount = prevActual;
            handoverDifference = diff;
            handoverAcknowledgedByIncomingAt = now;
            floatOverrideReason = null;
          } else if (input.handoverFromSessionId) {
            throw new ValidationDomainError(
              "No pending handover session exists on this cash drawer.",
              "INVALID_HANDOVER_SESSION",
            );
          } else {
            const designatedPrev = await this.repo.findLatestDesignatedFloatSession(
              principal.tenantId,
              drawer.id,
            );
            const suggestion = resolveOpeningFloatSuggestion({
              drawerDefaultOpeningFloat: drawer.defaultOpeningFloat,
              previousDesignatedSession: designatedPrev
                ? {
                    id: designatedPrev.id,
                    sessionNumber: designatedPrev.sessionNumber,
                    designatedNextFloat: designatedPrev.designatedNextFloat,
                  }
                : null,
              currencyScale: calendar.currencyScale,
            });
            if (
              suggestion.requiresOverrideApproval &&
              compareDecimal(openingFloat, suggestion.suggestedOpeningFloat) !== 0
            ) {
              if (!floatOverrideReason || floatOverrideReason.length < 3) {
                throw new ValidationDomainError(
                  "A float override reason (at least 3 characters) is required when opening float differs from the suggested carry-forward float.",
                  "FLOAT_OVERRIDE_REASON_REQUIRED",
                );
              }
              if (
                !hasBranchPermission(principal, input.branchId, "cash.session.review") &&
                !hasBranchPermission(principal, input.branchId, "cash.settings.manage")
              ) {
                await this.approvalsFacade.assertPermissionOrConsumeApprovalInCurrentTx(principal, {
                  permission: "cash.session.review",
                  action: "OPENING_FLOAT_OVERRIDE",
                  branchId: input.branchId,
                  binding: {
                    branchId: input.branchId,
                    cashDrawerId: drawer.id,
                    suggestedOpeningFloat: suggestion.suggestedOpeningFloat,
                    openingFloat,
                  },
                  approvalToken: input.overrideApprovalToken,
                  consumedEntityType: "CASHIER_SESSION",
                  consumedEntityId: sessionId,
                });
              }
            }
          }

          const businessDate = parseBusinessDateToUtcDate(businessDateStr);
          const sessionNumber = await this.numberSequences.nextSequenceNumber(
            principal.tenantId,
            "CASHIER_SESSION",
            input.branchId,
          );

          const created = await this.repo.createSessionWithOpeningCount({
            sessionId,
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
            openingFloat,
            openingNote,
            floatOverrideReason,
            currencyCode: calendar.defaultCurrency,
            handoverFromSessionId,
            handoverExpectedAmount,
            handoverDifference,
            handoverNote,
            handoverAcknowledgedByIncomingAt,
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
              openingNote: created.openingNote,
              floatOverrideReason: created.floatOverrideReason,
              handoverFromSessionId: created.handoverFromSessionId,
              handoverExpectedAmount: created.handoverExpectedAmount,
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
        !hasBranchPermission(principal, summary.session.branchId, "cash.session.view_all")
      ) {
        throw new ForbiddenDomainError(
          "You do not have permission to view another cashier's session.",
          "INSUFFICIENT_PERMISSIONS",
        );
      }

      const cashPolicy = await this.settingsFacade.getCashOperationsConfigInCurrentTx();
      const blindCountActive =
        summary.session.status === "OPEN" &&
        this.shouldApplyBlindCount(principal, summary.session.branchId, cashPolicy);

      const canConvertHandoverToEndOfDay =
        summary.session.status !== "OPEN" &&
        summary.session.closeReason === "HANDOVER" &&
        hasBranchPermission(principal, summary.session.branchId, "cash.session.review") &&
        !(await this.repo.hasIncomingHandoverSession(principal.tenantId, summary.session.id));

      const cashBreakdown = summarizeSessionCashMovements(
        summary.session.openingFloat,
        summary.movements.map((m) => ({ movementType: m.movementType, amount: m.amount })),
        calendar.currencyScale,
      );

      return {
        ...summary,
        blindCountActive,
        canConvertHandoverToEndOfDay,
        expectedCash: blindCountActive ? null : cashBreakdown.expectedClosingCash,
        cashBreakdown: blindCountActive ? null : cashBreakdown,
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
          const occurredAt = new Date();
          await this.cashFacade.postCashMovementInCurrentTx(principal, {
            cashierSessionId: locked.id,
            branchId: locked.branchId,
            movementType: input.type,
            amount: amountStr,
            sourceType: input.type,
            sourceId: movementSourceId,
            occurredAt,
            reason: trimmedReason,
            approvedById,
          });

          await this.accountingFacade.postCashMovementInCurrentTx({
            tenantId: principal.tenantId,
            branchId: locked.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            movementSourceId,
            sessionNumber: locked.sessionNumber,
            movementType: input.type,
            amount: amountStr,
            reason: trimmedReason,
            entryDate: occurredAt,
          });

          const cashPolicy = await this.settingsFacade.getCashOperationsConfigInCurrentTx();
          const blindCountActive = this.shouldApplyBlindCount(
            principal,
            locked.branchId,
            cashPolicy,
          );

          const summary = await this.repo.getSessionSummaryData(principal.tenantId, locked.id);
          if (!summary) {
            throw new Error("Updated session summary missing.");
          }
          const cashBreakdown = summarizeSessionCashMovements(
            summary.session.openingFloat,
            summary.movements.map((m) => ({ movementType: m.movementType, amount: m.amount })),
            calendar.currencyScale,
          );
          return {
            ...summary,
            blindCountActive,
            canConvertHandoverToEndOfDay: false,
            expectedCash: blindCountActive ? null : cashBreakdown.expectedClosingCash,
            cashBreakdown: blindCountActive ? null : cashBreakdown,
          };
        },
      });
    });
  }

  async closeSession(
    principal: StaffTenantContext,
    sessionId: string,
    idempotencyKey: string,
    input: {
      readonly actualClosingCash: string;
      readonly closeReason: CashierCloseReasonValue;
      readonly varianceReason?: string;
      readonly closingNote?: string;
      readonly designatedNextFloat?: string;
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
        !hasBranchPermission(principal, preCheck.branchId, "cash.session.review")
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

          const actualClosingCash = normalizeSimpleCashAmount(
            input.actualClosingCash,
            calendar.currencyScale,
            "Actual closing cash amount",
          );

          let designatedNextFloat: string | null = null;
          if (input.designatedNextFloat !== undefined && input.designatedNextFloat.trim() !== "") {
            if (input.closeReason !== "END_OF_DAY") {
              throw new ValidationDomainError(
                "Designated next float only applies to end-of-day closings, not shift handovers.",
                "DESIGNATED_FLOAT_END_OF_DAY_ONLY",
              );
            }
            const normalizedNext = normalizeSimpleCashAmount(
              input.designatedNextFloat,
              calendar.currencyScale,
              "designatedNextFloat",
            );
            if (compareDecimal(normalizedNext, actualClosingCash) > 0) {
              throw new ValidationDomainError(
                "Designated next opening float cannot exceed actual closing cash.",
                "INVALID_DESIGNATED_FLOAT",
              );
            }
            designatedNextFloat = normalizedNext;
          }

          const cashPolicy = await this.settingsFacade.getCashOperationsConfigInCurrentTx();
          const isBlindCountCashier = this.shouldApplyBlindCount(
            principal,
            locked.branchId,
            cashPolicy,
          );
          const movements = await this.repo.listMovementsForSession(principal.tenantId, locked.id);
          const expectedClosingCash = calculateExpectedCash(
            locked.openingFloat,
            movements.map((m) => ({ movementType: m.movementType, amount: m.amount })),
            calendar.currencyScale,
          );
          const cashVariance = calculateVariance(
            actualClosingCash,
            expectedClosingCash,
            calendar.currencyScale,
          );
          const normalizedReason = isBlindCountCashier
            ? input.varianceReason?.trim() || null
            : assertVarianceExplained(cashVariance, input.varianceReason);
          const closedAt = new Date();
          const closingNote = input.closingNote?.trim() || null;
          const autoApprove = this.isOwnerAdminPrincipal(principal);

          const closed = await this.repo.closeSessionWithCount({
            tenantId: principal.tenantId,
            sessionId: locked.id,
            countId: uuidv7(),
            closeReason: input.closeReason,
            closedAt,
            closedById: principal.actorId,
            currencyCode: calendar.defaultCurrency,
            expectedClosingCash,
            actualClosingCash,
            cashVariance,
            varianceReason: normalizedReason,
            closingNote,
            designatedNextFloat,
            handoverAcknowledgedByOutgoingAt: input.closeReason === "HANDOVER" ? closedAt : null,
            autoApprove,
          });

          if (autoApprove && compareDecimal(cashVariance, "0") !== 0) {
            await this.accountingFacade.postCashVarianceInCurrentTx({
              tenantId: principal.tenantId,
              branchId: locked.branchId,
              actorId: principal.actorId,
              requestId: principal.requestId,
              sessionId: locked.id,
              sessionNumber: closed.sessionNumber,
              cashVariance,
              reason: normalizedReason ?? closingNote,
              entryDate: closedAt,
            });
          }

          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "CASHIER_SESSION_CLOSED",
            entityType: "CASHIER_SESSION",
            entityId: closed.id,
            newValues: {
              sessionNumber: closed.sessionNumber,
              status: closed.status,
              reviewDecision: closed.reviewDecision,
              autoApprovedByOwner: autoApprove,
              closeReason: closed.closeReason,
              expectedClosingCash: closed.expectedClosingCash,
              actualClosingCash: closed.actualClosingCash,
              cashVariance: closed.cashVariance,
              varianceReason: closed.varianceReason,
              closingNote: closed.closingNote,
              designatedNextFloat: closed.designatedNextFloat,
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
    input: { readonly decision?: ReviewDecisionValue; readonly reviewNotes?: string },
  ): Promise<CashierSessionRecord> {
    const decision: ReviewDecisionValue = input.decision ?? "APPROVED";
    const trimmedNotes = input.reviewNotes?.trim() ?? "";
    if (decision === "REJECTED" && trimmedNotes.length < 3) {
      throw new ValidationDomainError(
        "A review reason (at least 3 characters) is required when rejecting a cashier session.",
        "REVIEW_REASON_REQUIRED",
      );
    }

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
      if (locked.status === "REJECTED") {
        throw new ConflictDomainError(
          "Cashier session has already been rejected. Apply a closing correction before re-reviewing.",
          "CASHIER_SESSION_ALREADY_REJECTED",
        );
      }
      if (
        !this.isOwnerAdminPrincipal(principal) &&
        (locked.cashierUserId === principal.actorId || locked.closedById === principal.actorId)
      ) {
        throw new ForbiddenDomainError(
          "Self-review of a cashier session you operated or closed is not allowed.",
          "SELF_REVIEW_NOT_ALLOWED",
        );
      }

      const reviewedAt = new Date();
      const reviewed = await this.repo.reviewSession({
        tenantId: principal.tenantId,
        sessionId: locked.id,
        decision,
        reviewedById: principal.actorId,
        reviewedAt,
        reviewNotes: trimmedNotes.length > 0 ? trimmedNotes : null,
      });

      if (
        decision === "APPROVED" &&
        reviewed.cashVariance !== null &&
        compareDecimal(reviewed.cashVariance, "0") !== 0
      ) {
        await this.accountingFacade.postCashVarianceInCurrentTx({
          tenantId: principal.tenantId,
          branchId: locked.branchId,
          actorId: principal.actorId,
          requestId: principal.requestId,
          sessionId: locked.id,
          sessionNumber: reviewed.sessionNumber,
          cashVariance: reviewed.cashVariance,
          reason: reviewed.varianceReason ?? reviewed.reviewNotes,
          entryDate: reviewedAt,
        });
      }

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: decision === "REJECTED" ? "CASHIER_SESSION_REJECTED" : "CASHIER_SESSION_REVIEWED",
        entityType: "CASHIER_SESSION",
        entityId: reviewed.id,
        oldValues: { status: locked.status },
        newValues: {
          status: reviewed.status,
          reviewDecision: reviewed.reviewDecision,
          reviewNotes: reviewed.reviewNotes,
        },
        requestId: principal.requestId,
      });

      return reviewed;
    });
  }

  async applyClosingCorrection(
    principal: StaffTenantContext,
    sessionId: string,
    input: { readonly actualClosingCash: string; readonly reason: string },
  ): Promise<CashierSessionRecord> {
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new ValidationDomainError(
        "Correction reason must be at least 3 characters.",
        "INVALID_REASON",
      );
    }

    const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const actualClosingCash = normalizeSimpleCashAmount(
      input.actualClosingCash,
      calendar.currencyScale,
      "Actual closing cash amount",
    );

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

      const expectedClosingCash = locked.expectedClosingCash ?? "0";
      const cashVariance = calculateVariance(
        actualClosingCash,
        expectedClosingCash,
        calendar.currencyScale,
      );

      if (locked.status === "REVIEWED") {
        await this.accountingFacade.reverseSourceEntryInCurrentTx({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          requestId: principal.requestId,
          originalSourceType: "CASH_VARIANCE",
          originalSourceId: locked.id,
          reversalSourceType: "REVERSAL",
          reversalDate: new Date(),
          referenceNo: locked.sessionNumber,
          reason: `Cash closing correction: ${trimmedReason}`,
        });
      }

      const corrected = await this.repo.applyClosingCorrection({
        tenantId: principal.tenantId,
        sessionId: locked.id,
        countId: uuidv7(),
        countedById: principal.actorId,
        countedAt: new Date(),
        currencyCode: calendar.defaultCurrency,
        actualClosingCash,
        cashVariance,
        reason: trimmedReason,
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

  async convertHandoverToEndOfDay(
    principal: StaffTenantContext,
    sessionId: string,
    reason?: string,
  ): Promise<CashierSessionRecord> {
    const trimmedReason = reason?.trim() || "Converted unacknowledged handover to End of Day";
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
          "An open cashier session cannot be converted from handover.",
          "CASHIER_SESSION_STILL_OPEN",
        );
      }
      if (locked.closeReason !== "HANDOVER") {
        throw new ConflictDomainError(
          "Only sessions closed as HANDOVER can be converted to End of Day.",
          "CASHIER_SESSION_NOT_HANDOVER",
        );
      }
      const alreadyAccepted = await this.repo.hasIncomingHandoverSession(
        principal.tenantId,
        locked.id,
      );
      if (alreadyAccepted) {
        throw new ConflictDomainError(
          "This handover has already been accepted by a subsequent cashier session.",
          "HANDOVER_ALREADY_ACCEPTED",
        );
      }

      const updated = await this.repo.convertHandoverToEndOfDay(principal.tenantId, locked.id);

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CASHIER_SESSION_HANDOVER_CONVERTED_TO_EOD",
        entityType: "CASHIER_SESSION",
        entityId: updated.id,
        oldValues: {
          closeReason: locked.closeReason,
          handoverAcknowledgedByOutgoingAt:
            locked.handoverAcknowledgedByOutgoingAt?.toISOString() ?? null,
        },
        newValues: {
          closeReason: updated.closeReason,
          handoverAcknowledgedByOutgoingAt: null,
          reason: trimmedReason,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }
}
