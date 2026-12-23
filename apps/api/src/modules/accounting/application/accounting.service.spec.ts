import { describe, expect, it, vi } from "vitest";
import type { IdempotencyPort } from "../../../common/application/idempotency.port.js";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import type { TenantCalendarPort } from "../../../common/application/tenant-calendar.port.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type {
  AccountingRepositoryPort,
  JournalEntryDetailRecord,
} from "../domain/accounting.repository.js";
import { AccountingService } from "./accounting.service.js";

const principal: StaffTenantContext = {
  actorId: "01930000-0000-7000-8000-000000000001",
  actorType: "STAFF",
  audience: "retail-erp:staff",
  tenantId: "01930000-0000-7000-8000-000000000999",
  membershipId: "01930000-0000-7000-8000-000000000011",
  permissions: ["accounting.read", "accounting.write"],
  allowedBranchIds: undefined,
  requestId: "req-acct-test",
};

function makeDeps() {
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };
  const idempotencyPort: IdempotencyPort = {
    async executeIdempotent(params) {
      const data = await params.work();
      return { statusCode: params.successStatusCode, data, replayed: false };
    },
  };
  const calendarPort: TenantCalendarPort = {
    getTenantCalendar: vi.fn().mockResolvedValue({
      tenantId: principal.tenantId,
      timezone: "Asia/Yangon",
      defaultCurrency: "MMK",
      currencyScale: 0,
    }),
    invalidateTenant: vi.fn(),
  };
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;
  const numberSequencePort: NumberSequencePort = {
    nextSequenceNumber: vi.fn().mockResolvedValue("JE-2026-00001"),
  };
  return { unitOfWork, idempotencyPort, calendarPort, auditLogsFacade, numberSequencePort };
}

describe("AccountingService", () => {
  it("prevents deactivating system accounts and blocks reversing an already reversed entry", async () => {
    const { unitOfWork, idempotencyPort, calendarPort, auditLogsFacade, numberSequencePort } =
      makeDeps();
    const now = new Date("2026-12-23T00:00:00.000Z");

    const reversedEntry: JournalEntryDetailRecord = {
      id: "je-1",
      tenantId: principal.tenantId,
      branchId: null,
      branchCode: null,
      branchName: null,
      entryNumber: "JE-2026-00001",
      entryDate: now,
      status: "REVERSED",
      sourceType: "MANUAL",
      sourceId: null,
      referenceNo: null,
      memo: "Original",
      totalDebit: "1000.00",
      totalCredit: "1000.00",
      reversedEntryId: null,
      reversedByEntryId: "je-2",
      reversedAt: now,
      reversedById: principal.actorId,
      lineCount: 2,
      createdById: principal.actorId,
      createdAt: now,
      lines: [],
    };

    const repo = {
      findAccountById: vi.fn().mockResolvedValue({
        id: "acc-1010",
        tenantId: principal.tenantId,
        code: "1010",
        name: "Cash on Hand",
        nameSecondary: null,
        accountType: "ASSET",
        normalBalance: "DEBIT",
        cashFlowCategory: "CASH_EQUIVALENT",
        systemRole: "CASH_ON_HAND",
        parentId: null,
        isSystem: true,
        isActive: true,
        description: null,
        createdAt: now,
        updatedAt: now,
      }),
      findJournalEntryById: vi.fn().mockResolvedValue(reversedEntry),
      lockJournalEntryForReversal: vi.fn().mockResolvedValue(reversedEntry),
    } as unknown as AccountingRepositoryPort;

    const service = new AccountingService(
      unitOfWork,
      repo,
      numberSequencePort,
      idempotencyPort,
      calendarPort,
      auditLogsFacade,
    );

    await expect(
      service.updateAccount(principal, "acc-1010", { isActive: false }),
    ).rejects.toMatchObject({ code: "SYSTEM_GL_ACCOUNT_LOCKED", statusCode: 409 });

    await expect(
      service.reverseJournalEntry(principal, "je-1", "idem-rev-1", "Duplicate reversal attempt"),
    ).rejects.toMatchObject({ code: "JOURNAL_ENTRY_ALREADY_REVERSED", statusCode: 409 });
  });
});
