import { describe, expect, it, vi } from "vitest";
import type { IdempotencyPort } from "../../../common/application/idempotency.port.js";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { ApprovalsFacade } from "../../cash-management/application/approvals.facade.js";
import type { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import type { LoyaltyFacade } from "../../loyalty/application/loyalty.facade.js";
import type { PaymentRepositoryPort } from "../domain/payment.repository.js";
import { PaymentsService } from "./payments.service.js";

function makeStaffPrincipal(): StaffTenantContext {
  return {
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "tenant-1",
    actorId: "user-1",
    membershipId: "mem-1",
    isOwner: true,
    sessionKind: "PASSWORD",
    branchId: "branch-1",
    permissions: ["payments.write", "payments.reverse"],
    requestId: "req-1",
  };
}

describe("PaymentsService cash drawer & closed-shift reversal", () => {
  it("passes occurredAt: paidAt when resolving cash drawer context for collections", async () => {
    const resolveCashContextInCurrentTx = vi.fn().mockResolvedValue({ cashierSessionId: null });
    const postCashMovementInCurrentTx = vi.fn().mockResolvedValue(undefined);
    const paymentRepo = {
      lockCustomerForPayment: vi.fn().mockResolvedValue({ id: "cust-1", isWalkIn: false }),
      lockInvoicesForPayment: vi.fn().mockResolvedValue(new Map()),
      createPaymentAndReceipt: vi.fn().mockResolvedValue({
        id: "pay-1",
        tenantId: "tenant-1",
        branchId: "branch-1",
        customerId: "cust-1",
        paymentNumber: "PAY-001",
        paymentMethod: "CASH",
        source: "COLLECTION",
        cashierSessionId: null,
        amount: "10000.00",
        unallocatedAmount: "10000.00",
        paidAt: new Date("2026-11-19T10:00:00.000Z"),
        status: "POSTED",
        referenceNo: null,
        notes: null,
        reversedAt: null,
        reversedById: null,
        reversalReason: null,
        createdById: "user-1",
        receiptId: "rcpt-1",
        receiptNumber: "RCPT-001",
        allocations: [],
        creditUsages: [],
        createdAt: new Date("2026-11-19T10:00:00.000Z"),
        updatedAt: new Date("2026-11-19T10:00:00.000Z"),
      }),
    } as unknown as PaymentRepositoryPort;

    const service = new PaymentsService(
      {} as UnitOfWorkPort,
      paymentRepo,
      { nextSequenceNumber: vi.fn().mockResolvedValue("NUM-1") } as unknown as NumberSequencePort,
      {} as IdempotencyPort,
      { recordInCurrentTx: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLogsFacade,
      {
        earnForPaymentAllocationsInCurrentTx: vi.fn().mockResolvedValue(undefined),
      } as unknown as LoyaltyFacade,
      {
        assertBusinessDateOpenInCurrentTx: vi.fn().mockResolvedValue(undefined),
        resolveCashContextInCurrentTx,
        postCashMovementInCurrentTx,
      } as unknown as CashManagementFacade,
      {} as ApprovalsFacade,
    );

    const backdatedIso = "2026-11-19T10:00:00.000Z";
    await service.recordPaymentInCurrentTx(makeStaffPrincipal(), null, {
      branchId: "branch-1",
      customerId: "cust-1",
      paymentMethod: "CASH",
      amount: "10000",
      paidAt: backdatedIso,
      source: "COLLECTION",
    });

    expect(resolveCashContextInCurrentTx).toHaveBeenCalledWith(
      expect.anything(),
      "branch-1",
      expect.objectContaining({
        mustBeInDrawer: false,
        occurredAt: new Date(backdatedIso),
      }),
    );
    expect(postCashMovementInCurrentTx).not.toHaveBeenCalled();
  });

  it("rejects reversing a drawer-linked CASH payment after its cashier session has closed", async () => {
    const applyPaymentReversal = vi.fn();
    const postCashMovementInCurrentTx = vi.fn();

    const paymentRepo = {
      findPreCheckById: vi.fn().mockResolvedValue({
        id: "pay-1",
        branchId: "branch-1",
        paidAt: new Date("2026-11-20T05:00:00.000Z"),
        allocationBranchIds: [],
      }),
      lockPaymentForReversal: vi.fn().mockResolvedValue({
        payment: {
          id: "pay-1",
          branchId: "branch-1",
          customerId: "cust-1",
          paymentMethod: "CASH",
          cashierSessionId: "sess-closed-1",
          amount: "15000.00",
          unallocatedAmount: "15000.00",
          status: "POSTED",
          allocations: [],
          creditUsages: [],
        },
        invoices: [],
        linkedOverpaymentCredit: null,
        dependentCreditUsagesCount: 0,
      }),
      applyPaymentReversal,
    } as unknown as PaymentRepositoryPort;

    const unitOfWork = {
      runInTenantTransaction: vi.fn(async (_p, work) => work({ tenantId: "t1", requestId: "r1" })),
    } as unknown as UnitOfWorkPort;

    const idempotencyPort = {
      executeIdempotent: vi.fn(async ({ work }) => ({
        statusCode: 200,
        data: await work(),
        replayed: false,
      })),
    } as unknown as IdempotencyPort;

    const service = new PaymentsService(
      unitOfWork,
      paymentRepo,
      {} as NumberSequencePort,
      idempotencyPort,
      { recordInCurrentTx: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLogsFacade,
      {
        reverseForPaymentReversalInCurrentTx: vi.fn().mockResolvedValue(undefined),
      } as unknown as LoyaltyFacade,
      {
        assertBusinessDateOpenInCurrentTx: vi.fn().mockResolvedValue(undefined),
        isSessionOpenInCurrentTx: vi.fn().mockResolvedValue(false),
        postCashMovementInCurrentTx,
      } as unknown as CashManagementFacade,
      {
        assertPermissionOrConsumeApprovalInCurrentTx: vi
          .fn()
          .mockResolvedValue({ approvedById: "user-1", consumedApprovalId: null }),
      } as unknown as ApprovalsFacade,
    );

    const err = await service
      .reversePayment(makeStaffPrincipal(), "pay-1", "idem-1", "Mistyped receipt")
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ConflictDomainError);
    expect((err as ConflictDomainError).code).toBe("CASHIER_SESSION_ALREADY_CLOSED");
    expect(applyPaymentReversal).not.toHaveBeenCalled();
    expect(postCashMovementInCurrentTx).not.toHaveBeenCalled();
  });

  it("posts CASH_PAYMENT_REVERSAL when reversing a drawer-linked CASH payment whose session is still open", async () => {
    const reversedRecord = {
      id: "pay-1",
      tenantId: "tenant-1",
      branchId: "branch-1",
      customerId: "cust-1",
      paymentNumber: "PAY-001",
      paymentMethod: "CASH",
      source: "COLLECTION",
      cashierSessionId: "sess-open-1",
      amount: "15000.00",
      unallocatedAmount: "15000.00",
      paidAt: new Date("2026-11-20T05:00:00.000Z"),
      status: "REVERSED",
      referenceNo: null,
      notes: null,
      reversedAt: new Date("2026-11-20T06:00:00.000Z"),
      reversedById: "user-1",
      reversalReason: "Mistyped receipt",
      createdById: "user-1",
      receiptId: "rcpt-1",
      receiptNumber: "RCPT-001",
      allocations: [],
      creditUsages: [],
      createdAt: new Date("2026-11-20T05:00:00.000Z"),
      updatedAt: new Date("2026-11-20T06:00:00.000Z"),
    };
    const applyPaymentReversal = vi.fn().mockResolvedValue(reversedRecord);
    const postCashMovementInCurrentTx = vi.fn().mockResolvedValue(undefined);

    const paymentRepo = {
      findPreCheckById: vi.fn().mockResolvedValue({
        id: "pay-1",
        branchId: "branch-1",
        paidAt: new Date("2026-11-20T05:00:00.000Z"),
        allocationBranchIds: [],
      }),
      lockPaymentForReversal: vi.fn().mockResolvedValue({
        payment: {
          id: "pay-1",
          branchId: "branch-1",
          customerId: "cust-1",
          paymentMethod: "CASH",
          cashierSessionId: "sess-open-1",
          amount: "15000.00",
          unallocatedAmount: "15000.00",
          status: "POSTED",
          allocations: [],
          creditUsages: [],
        },
        invoices: [],
        linkedOverpaymentCredit: null,
        dependentCreditUsagesCount: 0,
      }),
      applyPaymentReversal,
    } as unknown as PaymentRepositoryPort;

    const unitOfWork = {
      runInTenantTransaction: vi.fn(async (_p, work) => work({ tenantId: "t1", requestId: "r1" })),
    } as unknown as UnitOfWorkPort;

    const idempotencyPort = {
      executeIdempotent: vi.fn(async ({ work }) => ({
        statusCode: 200,
        data: await work(),
        replayed: false,
      })),
    } as unknown as IdempotencyPort;

    const service = new PaymentsService(
      unitOfWork,
      paymentRepo,
      {} as NumberSequencePort,
      idempotencyPort,
      { recordInCurrentTx: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLogsFacade,
      {
        reverseForPaymentReversalInCurrentTx: vi.fn().mockResolvedValue(undefined),
      } as unknown as LoyaltyFacade,
      {
        assertBusinessDateOpenInCurrentTx: vi.fn().mockResolvedValue(undefined),
        isSessionOpenInCurrentTx: vi.fn().mockResolvedValue(true),
        postCashMovementInCurrentTx,
      } as unknown as CashManagementFacade,
      {
        assertPermissionOrConsumeApprovalInCurrentTx: vi
          .fn()
          .mockResolvedValue({ approvedById: "mgr-1", consumedApprovalId: "appr-1" }),
      } as unknown as ApprovalsFacade,
    );

    const res = await service.reversePayment(
      makeStaffPrincipal(),
      "pay-1",
      "idem-1",
      "Mistyped receipt",
    );

    expect(res.data.status).toBe("REVERSED");
    expect(applyPaymentReversal).toHaveBeenCalledTimes(1);
    expect(postCashMovementInCurrentTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        cashierSessionId: "sess-open-1",
        movementType: "CASH_PAYMENT_REVERSAL",
        amount: "15000.00",
        approvedById: "mgr-1",
      }),
    );
  });
});
