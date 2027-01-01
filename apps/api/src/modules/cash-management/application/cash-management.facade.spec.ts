import { describe, expect, it, vi } from "vitest";
import type { TenantCalendarPort } from "../../../common/application/tenant-calendar.port.js";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type {
  CashierSessionRecord,
  CashManagementRepositoryPort,
} from "../domain/cash-management.repository.js";
import { CashManagementFacade } from "./cash-management.facade.js";

function makeStaffPrincipal(overrides: Partial<StaffTenantContext> = {}): StaffTenantContext {
  return {
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "tenant-1",
    actorId: "user-admin-1",
    membershipId: "mem-admin-1",
    isOwner: true,
    sessionKind: "PASSWORD",
    branchId: "branch-1",
    permissions: ["sales.create", "payments.write", "cash.session.operate"],
    requestId: "req-1",
    ...overrides,
  };
}

function makeOpenSession(overrides: Partial<CashierSessionRecord> = {}): CashierSessionRecord {
  return {
    id: "sess-1",
    tenantId: "tenant-1",
    branchId: "branch-1",
    branchCode: "MAIN",
    branchName: "Main Branch",
    cashDrawerId: "drawer-1",
    cashDrawerCode: "MAIN-DRW",
    cashDrawerName: "Main Counter Cash Drawer",
    posTerminalId: null,
    sessionNumber: "CSH-2026-00001",
    businessDate: "2026-12-01",
    status: "OPEN",
    cashierUserId: "user-admin-1",
    cashierMembershipId: "mem-admin-1",
    cashierName: "Duwun Star Admin",
    openedAt: new Date("2026-12-01T02:00:00Z"),
    openingCountId: null,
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
    createdAt: new Date("2026-12-01T02:00:00Z"),
    updatedAt: new Date("2026-12-01T02:00:00Z"),
    ...overrides,
  };
}

function buildFacade(openSession: CashierSessionRecord | null, timezone = "Asia/Yangon") {
  const repo = {
    findOpenSessionForUserInBranch: vi.fn().mockResolvedValue(openSession),
  } as unknown as CashManagementRepositoryPort;

  const calendarPort: TenantCalendarPort = {
    getTenantCalendar: vi.fn().mockResolvedValue({
      timezone,
      defaultCurrency: "MMK",
      currencyScale: 0,
    }),
    invalidateTenant: vi.fn(),
  };

  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  return {
    facade: new CashManagementFacade(repo, calendarPort, auditLogsFacade),
    repo,
    calendarPort,
  };
}

describe("CashManagementFacade.resolveCashContextInCurrentTx", () => {
  it("rejects POS checkout with 409 CASHIER_SESSION_REQUIRED when drawer is closed even for PASSWORD admin", async () => {
    const { facade } = buildFacade(null);
    const principal = makeStaffPrincipal({ sessionKind: "PASSWORD", isOwner: true });

    await expect(
      facade.resolveCashContextInCurrentTx(principal, "branch-1", {
        mustBeInDrawer: true,
        occurredAt: new Date("2026-12-01T04:00:00Z"),
        requireCurrentBusinessDate: true,
        requiredMessage:
          "Cash drawer is closed. Please open a cash drawer session for today before completing POS sales.",
      }),
    ).rejects.toMatchObject({
      code: "CASHIER_SESSION_REQUIRED",
    });
  });

  it("rejects POS checkout with 409 CASHIER_SESSION_STALE_DATE when open session belongs to an earlier business date", async () => {
    const staleSession = makeOpenSession({
      sessionNumber: "CSH-2026-00009",
      businessDate: "2026-11-30",
    });
    const { facade } = buildFacade(staleSession, "Asia/Yangon");
    const principal = makeStaffPrincipal();

    let caught: unknown;
    try {
      await facade.resolveCashContextInCurrentTx(principal, "branch-1", {
        mustBeInDrawer: true,
        occurredAt: new Date("2026-12-01T04:00:00Z"),
        requireCurrentBusinessDate: true,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConflictDomainError);
    expect((caught as ConflictDomainError).code).toBe("CASHIER_SESSION_STALE_DATE");
    expect((caught as ConflictDomainError).message).toContain("CSH-2026-00009");
    expect((caught as ConflictDomainError).message).toContain("2026-11-30");
    expect((caught as ConflictDomainError).message).toContain("2026-12-01");
  });

  it("returns cashierSessionId and openedAt when caller has an open session for today's business date", async () => {
    const todaySession = makeOpenSession({ id: "sess-today", businessDate: "2026-12-01" });
    const { facade } = buildFacade(todaySession, "Asia/Yangon");
    const principal = makeStaffPrincipal();

    const result = await facade.resolveCashContextInCurrentTx(principal, "branch-1", {
      mustBeInDrawer: true,
      occurredAt: new Date("2026-12-01T04:00:00Z"),
      requireCurrentBusinessDate: true,
    });

    expect(result).toEqual({ cashierSessionId: "sess-today", openedAt: todaySession.openedAt });
  });

  it("allows PASSWORD backoffice operations off-drawer when mustBeInDrawer is false", async () => {
    const { facade } = buildFacade(null);
    const principal = makeStaffPrincipal({ sessionKind: "PASSWORD" });

    const result = await facade.resolveCashContextInCurrentTx(principal, "branch-1", {
      mustBeInDrawer: false,
      occurredAt: new Date("2026-12-01T04:00:00Z"),
    });

    expect(result).toEqual({ cashierSessionId: null, openedAt: null });
  });

  it("rejects POS_PIN session when terminal cash drawer does not match open session drawer", async () => {
    const otherDrawerSession = makeOpenSession({ cashDrawerId: "drawer-2" });
    const { facade } = buildFacade(otherDrawerSession);
    const principal = makeStaffPrincipal({
      sessionKind: "POS_PIN",
      cashDrawerId: "drawer-1",
    });

    await expect(
      facade.resolveCashContextInCurrentTx(principal, "branch-1", {
        mustBeInDrawer: true,
        occurredAt: new Date("2026-12-01T04:00:00Z"),
        requireCurrentBusinessDate: true,
      }),
    ).rejects.toMatchObject({
      code: "CASHIER_SESSION_DRAWER_MISMATCH",
    });
  });
});
