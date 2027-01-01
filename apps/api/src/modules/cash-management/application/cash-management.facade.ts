import { Inject, Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import {
  TENANT_CALENDAR_PORT,
  type TenantCalendarPort,
} from "../../../common/application/tenant-calendar.port.js";
import { toBusinessDate } from "../../../common/domain/business-date.js";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { type CashMovementTypeValue, MOVEMENT_DIRECTION } from "../domain/cash-calculator.js";
import {
  CASH_MANAGEMENT_REPOSITORY_PORT,
  type CashManagementRepositoryPort,
} from "../domain/cash-management.repository.js";

@Injectable()
export class CashManagementFacade {
  constructor(
    @Inject(CASH_MANAGEMENT_REPOSITORY_PORT)
    private readonly repo: CashManagementRepositoryPort,
    @Inject(TENANT_CALENDAR_PORT)
    private readonly calendarPort: TenantCalendarPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  /**
   * Resolves the caller's active OPEN cashier session in `branchId` inside the active
   * transaction. For `POS_PIN` sessions or `mustBeInDrawer: true` operations (e.g.
   * POS counter sales and physical cash refunds), an open session is mandatory
   * (`409 CASHIER_SESSION_REQUIRED`). When `requireCurrentBusinessDate: true` is also
   * set with `occurredAt`, an open session from an earlier business date is rejected
   * (`409 CASHIER_SESSION_STALE_DATE`) so cashiers close prior-day shifts before selling.
   * For password-authenticated backoffice operations with `mustBeInDrawer: false`,
   * returns `{ cashierSessionId: null }` when no session is open ("off-drawer").
   */
  async resolveCashContextInCurrentTx(
    principal: StaffTenantContext,
    branchId: string,
    options: {
      readonly mustBeInDrawer: boolean;
      readonly occurredAt?: Date;
      readonly requireCurrentBusinessDate?: boolean;
      readonly requiredMessage?: string;
    },
  ): Promise<{ readonly cashierSessionId: string | null; readonly openedAt?: Date | null }> {
    const openSession = await this.repo.findOpenSessionForUserInBranch(
      principal.tenantId,
      branchId,
      principal.actorId,
      true,
    );

    if (!openSession) {
      if (principal.sessionKind === "POS_PIN" || options.mustBeInDrawer) {
        throw new ConflictDomainError(
          options.requiredMessage ?? "An open cashier session is required for this cash operation.",
          "CASHIER_SESSION_REQUIRED",
        );
      }
      return { cashierSessionId: null, openedAt: null };
    }

    if (
      principal.sessionKind === "POS_PIN" &&
      principal.cashDrawerId &&
      openSession.cashDrawerId !== principal.cashDrawerId
    ) {
      throw new ConflictDomainError(
        "Active cashier session is bound to a different cash drawer than this terminal.",
        "CASHIER_SESSION_DRAWER_MISMATCH",
      );
    }

    if (options.occurredAt) {
      if (options.requireCurrentBusinessDate) {
        const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
        const occurredDate = toBusinessDate(options.occurredAt, calendar.timezone);
        if (openSession.businessDate !== occurredDate) {
          throw new ConflictDomainError(
            `Open cash drawer session "${openSession.sessionNumber}" is from ${openSession.businessDate}, not today (${occurredDate}). Close the previous session and open a cash drawer session for today before completing POS sales.`,
            "CASHIER_SESSION_STALE_DATE",
          );
        }
      } else if (principal.sessionKind !== "POS_PIN" && !options.mustBeInDrawer) {
        const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
        const occurredDate = toBusinessDate(options.occurredAt, calendar.timezone);
        if (occurredDate !== openSession.businessDate) {
          return { cashierSessionId: null, openedAt: null };
        }
      }
    }

    return { cashierSessionId: openSession.id, openedAt: openSession.openedAt };
  }

  /**
   * Records an immutable cash movement in the specified OPEN cashier session.
   * Must be called AFTER primary domain writes to preserve lock ordering.
   */
  async postCashMovementInCurrentTx(
    principal: StaffTenantContext,
    input: {
      readonly cashierSessionId: string;
      readonly branchId: string;
      readonly movementType: CashMovementTypeValue;
      readonly amount: string;
      readonly sourceType: string;
      readonly sourceId: string;
      readonly occurredAt: Date;
      readonly reason?: string | null;
      readonly approvedById?: string | null;
    },
  ): Promise<void> {
    const session = await this.repo.lockSessionById(
      principal.tenantId,
      input.cashierSessionId,
      true,
    );
    if (!session || session.branchId !== input.branchId || session.status !== "OPEN") {
      throw new ConflictDomainError(
        "Target cashier session is not open.",
        "CASHIER_SESSION_NOT_OPEN",
      );
    }

    const direction = MOVEMENT_DIRECTION[input.movementType];
    const movement = await this.repo.createCashMovement({
      id: uuidv7(),
      tenantId: principal.tenantId,
      branchId: input.branchId,
      cashierSessionId: session.id,
      movementType: input.movementType,
      direction,
      amount: input.amount,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      reason: input.reason ?? null,
      actorId: principal.actorId,
      approvedById: input.approvedById ?? null,
      occurredAt: input.occurredAt,
    });

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: principal.tenantId,
      actorId: principal.actorId,
      actorType: "STAFF",
      action: "CASH_MOVEMENT_RECORDED",
      entityType: "CASH_MOVEMENT",
      entityId: movement.id,
      newValues: {
        cashierSessionId: movement.cashierSessionId,
        movementType: movement.movementType,
        direction: movement.direction,
        amount: movement.amount,
        sourceType: movement.sourceType,
        sourceId: movement.sourceId,
      },
      requestId: principal.requestId,
    });
  }

  async isSessionOpenInCurrentTx(tenantId: string, cashierSessionId: string): Promise<boolean> {
    const session = await this.repo.lockSessionById(tenantId, cashierSessionId, true);
    return session !== null && session.status === "OPEN";
  }

  /**
   * Acquires a FOR SHARE lock on the matching `daily_closings` row (if any) and rejects
   * financial mutations or session changes for business dates whose closing is CONFIRMED.
   * Must be called before locking downstream domain tables to preserve acyclic lock ordering.
   */
  async assertBusinessDateOpenInCurrentTx(
    tenantId: string,
    branchId: string,
    occurredAt: Date,
  ): Promise<string> {
    const calendar = await this.calendarPort.getTenantCalendar(tenantId);
    const businessDateStr = toBusinessDate(occurredAt, calendar.timezone);
    await this.assertBusinessDateStringOpenInCurrentTx(tenantId, branchId, businessDateStr);
    return businessDateStr;
  }

  async assertBusinessDateStringOpenInCurrentTx(
    tenantId: string,
    branchId: string,
    businessDateStr: string,
  ): Promise<void> {
    const closing = await this.repo.findDailyClosingForShareLock(
      tenantId,
      branchId,
      businessDateStr,
    );
    if (closing && closing.status === "CONFIRMED") {
      throw new ConflictDomainError(
        `Business date ${businessDateStr} is closed (${closing.closingNumber}). Reopen the daily closing with a reason before posting or modifying transactions for this date.`,
        "BUSINESS_DATE_CLOSED",
      );
    }
  }
}
