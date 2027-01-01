import { Inject, Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import {
  NUMBER_SEQUENCE_PORT,
  type NumberSequencePort,
} from "../../../common/application/number-sequence.port.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  ACCOUNTING_REPOSITORY_PORT,
  type AccountingRepositoryPort,
  type JournalEntryDetailRecord,
} from "../domain/accounting.repository.js";
import type { JournalSourceTypeValue } from "../domain/chart-of-accounts.js";
import {
  buildReversingJournalLines,
  planCashMovementJournalLines,
  planCashVarianceJournalLines,
  planCustomerPaymentJournalLines,
  planExpenseJournalLines,
  planGoodsReceiptJournalLines,
  planInvoiceJournalLines,
  planPurchaseReturnJournalLines,
  planSalesReturnJournalLines,
  planStockAdjustmentJournalLines,
  planSupplierPaymentJournalLines,
  type SystemJournalLineSpec,
  validateAndBalanceJournalLines,
} from "../domain/journal-engine.js";

/**
 * Cross-module facade exported by AccountingModule for atomic double-entry journal postings
 * inside the caller's active BusinessUnitOfWork RLS transaction.
 */
@Injectable()
export class AccountingFacade {
  constructor(
    @Inject(ACCOUNTING_REPOSITORY_PORT) private readonly repo: AccountingRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  private async postSystemLinesInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string | null;
    readonly actorId: string;
    readonly requestId?: string;
    readonly entryDate: Date;
    readonly sourceType: JournalSourceTypeValue;
    readonly sourceId: string;
    readonly referenceNo: string;
    readonly memo: string;
    readonly specs: readonly SystemJournalLineSpec[];
  }): Promise<JournalEntryDetailRecord | null> {
    if (input.specs.length < 2) {
      return null;
    }

    await this.repo.ensureDefaultChartOfAccounts(input.tenantId);
    const systemAccounts = await this.repo.findSystemAccountMap();

    const resolvedLines = input.specs.map((spec) => {
      const account = systemAccounts.get(spec.role);
      if (!account) {
        throw new Error(`Required GL system account role "${spec.role}" is missing.`);
      }
      return {
        accountId: account.id,
        branchId: input.branchId,
        debit: spec.debit,
        credit: spec.credit,
        description: spec.description,
      };
    });

    const validated = validateAndBalanceJournalLines(resolvedLines, input.branchId);
    const entryNumber = await this.numberSequencePort.nextSequenceNumber(
      input.tenantId,
      "JOURNAL_ENTRY",
      input.branchId,
    );

    const created = await this.repo.createJournalEntry({
      id: uuidv7(),
      tenantId: input.tenantId,
      branchId: input.branchId,
      entryNumber,
      entryDate: input.entryDate,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      referenceNo: input.referenceNo,
      memo: input.memo,
      totalDebit: validated.totalDebit,
      totalCredit: validated.totalCredit,
      reversedEntryId: null,
      idempotencyKey: null,
      createdById: input.actorId,
      lines: validated.lines,
    });

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: input.tenantId,
      actorId: input.actorId,
      actorType: "STAFF",
      action: "JOURNAL_ENTRY_POSTED",
      entityType: "JOURNAL_ENTRY",
      entityId: created.id,
      newValues: {
        entryNumber: created.entryNumber,
        sourceType: created.sourceType,
        sourceId: created.sourceId,
        referenceNo: created.referenceNo,
        totalDebit: created.totalDebit,
        totalCredit: created.totalCredit,
      },
      requestId: input.requestId,
    });

    return created;
  }

  async reverseSourceEntryInCurrentTx(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly originalSourceType: JournalSourceTypeValue;
    readonly originalSourceId: string;
    readonly reversalSourceType: JournalSourceTypeValue;
    readonly reversalDate: Date;
    readonly referenceNo: string;
    readonly reason: string;
  }): Promise<JournalEntryDetailRecord | null> {
    const original = await this.repo.findLatestPostedEntryBySource(
      input.originalSourceType,
      input.originalSourceId,
    );
    if (!original) {
      // Legacy records created before GL activation have no prior posted entry to reverse.
      return null;
    }

    const locked = await this.repo.lockJournalEntryForReversal(original.id);
    if (!locked || locked.status === "REVERSED") {
      return null;
    }

    const reversingLines = buildReversingJournalLines(
      locked.lines,
      `Reversal (${input.referenceNo})`,
    );
    const entryNumber = await this.numberSequencePort.nextSequenceNumber(
      input.tenantId,
      "JOURNAL_ENTRY",
      locked.branchId,
    );
    const reversingId = uuidv7();

    const created = await this.repo.createJournalEntry({
      id: reversingId,
      tenantId: input.tenantId,
      branchId: locked.branchId,
      entryNumber,
      entryDate: input.reversalDate,
      sourceType: input.reversalSourceType,
      sourceId: input.originalSourceId,
      referenceNo: input.referenceNo,
      memo: `Auto-reversal of ${locked.entryNumber}: ${input.reason}`,
      totalDebit: reversingLines.totalDebit,
      totalCredit: reversingLines.totalCredit,
      reversedEntryId: locked.id,
      idempotencyKey: null,
      createdById: input.actorId,
      lines: reversingLines.lines,
    });

    await this.repo.markJournalEntryReversed({
      id: locked.id,
      reversedByEntryId: created.id,
      reversedAt: input.reversalDate,
      reversedById: input.actorId,
    });

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: input.tenantId,
      actorId: input.actorId,
      actorType: "STAFF",
      action: "JOURNAL_ENTRY_REVERSED",
      entityType: "JOURNAL_ENTRY",
      entityId: locked.id,
      oldValues: { status: "POSTED" },
      newValues: {
        status: "REVERSED",
        reversedByEntryId: created.id,
        reversingEntryNumber: created.entryNumber,
        reason: input.reason,
      },
      requestId: input.requestId,
    });

    return created;
  }

  async postInvoiceFinalizedInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly invoiceId: string;
    readonly invoiceNumber: string;
    readonly entryDate: Date;
    readonly grandTotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly totalCogs: string;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planInvoiceJournalLines(input);
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "INVOICE",
      sourceId: input.invoiceId,
      referenceNo: input.invoiceNumber,
      memo: `Sales invoice ${input.invoiceNumber} finalized`,
      specs,
    });
  }

  async postCustomerPaymentInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly paymentId: string;
    readonly paymentNumber: string;
    readonly paymentMethod: string;
    readonly amount: string;
    readonly unallocatedAmount: string;
    readonly entryDate: Date;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planCustomerPaymentJournalLines(input);
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "CUSTOMER_PAYMENT",
      sourceId: input.paymentId,
      referenceNo: input.paymentNumber,
      memo: `Customer payment ${input.paymentNumber} (${input.paymentMethod})`,
      specs,
    });
  }

  async postSalesReturnInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly returnId: string;
    readonly returnNumber: string;
    readonly entryDate: Date;
    readonly totalRefundAmount: string;
    readonly taxRefundAmount: string;
    readonly arCreditApplied: string;
    readonly netSettlementAmount: string;
    readonly loyaltyRefundDeduction: string;
    readonly settlementType: "CREDIT_NOTE" | "CASH_REFUND";
    readonly refundPaymentMethod?: string | null;
    readonly restockCost: string;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planSalesReturnJournalLines(input);
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "SALES_RETURN",
      sourceId: input.returnId,
      referenceNo: input.returnNumber,
      memo: `Sales return ${input.returnNumber} (${input.settlementType})`,
      specs,
    });
  }

  async postGoodsReceiptInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly goodsReceiptId: string;
    readonly receiptNumber: string;
    readonly entryDate: Date;
    readonly receivedValue: string;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planGoodsReceiptJournalLines(input);
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "GOODS_RECEIPT",
      sourceId: input.goodsReceiptId,
      referenceNo: input.receiptNumber,
      memo: `Goods receipt ${input.receiptNumber}`,
      specs,
    });
  }

  async postPurchaseReturnInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly returnId: string;
    readonly returnNumber: string;
    readonly entryDate: Date;
    readonly totalReturnAmount: string;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planPurchaseReturnJournalLines(input);
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "PURCHASE_RETURN",
      sourceId: input.returnId,
      referenceNo: input.returnNumber,
      memo: `Purchase return ${input.returnNumber}`,
      specs,
    });
  }

  async postSupplierPaymentInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly sourceType: "PURCHASE_PAYMENT" | "SUPPLIER_PAYMENT";
    readonly sourceId: string;
    readonly paymentRef: string;
    readonly paymentMethod: string;
    readonly amount: string;
    readonly entryDate: Date;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planSupplierPaymentJournalLines(input);
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      referenceNo: input.paymentRef,
      memo: `Supplier payment ${input.paymentRef} (${input.paymentMethod})`,
      specs,
    });
  }

  async postExpenseInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly expenseId: string;
    readonly expenseNumber: string;
    readonly categoryName?: string | null;
    readonly paymentMethod?: string | null;
    readonly amount: string;
    readonly entryDate: Date;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planExpenseJournalLines(input);
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "EXPENSE",
      sourceId: input.expenseId,
      referenceNo: input.expenseNumber,
      memo: `Operating expense ${input.expenseNumber}`,
      specs,
    });
  }

  async postStockAdjustmentInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly adjustmentId: string;
    readonly adjustmentNumber: string;
    readonly reasonCode: string;
    readonly quantityDelta: string;
    readonly unitCost: string;
    readonly entryDate: Date;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planStockAdjustmentJournalLines(input);
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "STOCK_ADJUSTMENT",
      sourceId: input.adjustmentId,
      referenceNo: input.adjustmentNumber,
      memo: `Stock adjustment ${input.adjustmentNumber} (${input.reasonCode})`,
      specs,
    });
  }

  async postCashMovementInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly movementSourceId: string;
    readonly sessionNumber: string;
    readonly movementType: "CASH_DROP" | "OTHER_CASH_IN";
    readonly amount: string;
    readonly reason: string;
    readonly entryDate: Date;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planCashMovementJournalLines({
      sessionNumber: input.sessionNumber,
      movementType: input.movementType,
      amount: input.amount,
      reason: input.reason,
    });
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "CASH_MOVEMENT",
      sourceId: input.movementSourceId,
      referenceNo: input.sessionNumber,
      memo:
        input.movementType === "CASH_DROP"
          ? `Cash drop ${input.sessionNumber}: ${input.reason}`
          : `Other cash-in ${input.sessionNumber}: ${input.reason}`,
      specs,
    });
  }

  async postCashVarianceInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly actorId: string;
    readonly requestId?: string;
    readonly sessionId: string;
    readonly sessionNumber: string;
    readonly cashVariance: string;
    readonly reason?: string | null;
    readonly entryDate: Date;
  }): Promise<JournalEntryDetailRecord | null> {
    const specs = planCashVarianceJournalLines({
      sessionNumber: input.sessionNumber,
      cashVariance: input.cashVariance,
      reason: input.reason,
    });
    return this.postSystemLinesInCurrentTx({
      tenantId: input.tenantId,
      branchId: input.branchId,
      actorId: input.actorId,
      requestId: input.requestId,
      entryDate: input.entryDate,
      sourceType: "CASH_VARIANCE",
      sourceId: input.sessionId,
      referenceNo: input.sessionNumber,
      memo: `Cash drawer variance (${input.sessionNumber})`,
      specs,
    });
  }
}
