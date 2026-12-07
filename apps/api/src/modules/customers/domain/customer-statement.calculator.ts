import { addMoney, compareDecimal, subtractMoney } from "@retail-erp/shared-utils";
import { parseStatementDateBounds } from "../../suppliers/domain/supplier-statement.calculator.js";

export type CustomerStatementEntryType =
  | "INVOICE"
  | "HISTORICAL_INVOICE"
  | "MIGRATED_PAYMENT"
  | "PAYMENT"
  | "CREDIT_NOTE_APPLIED"
  | "SALES_RETURN_CREDIT";

export interface CustomerStatementSourceData {
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly phone: string | null;
  readonly creditLimit: string | null;
  readonly creditDays: number;
  readonly currentOutstandingAr: string;
  readonly currentAvailableCredit: string;
  readonly currency: string;
  readonly currencyScale: number;
  readonly precomputedOpeningBalance?: string;
  readonly invoices: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly invoiceNumber: string;
    readonly originalInvoiceNumber: string | null;
    readonly sourceType: "LIVE_SALE" | "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly grandTotal: string;
    readonly paidTotal: string;
    readonly activeAllocatedTotal: string;
  }>;
  readonly payments: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly paymentNumber: string;
    readonly paymentMethod: string;
    readonly amount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
  }>;
  readonly salesReturns: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly returnNumber: string;
    readonly settlementType: "CASH_REFUND" | "CREDIT_NOTE";
    readonly arCreditApplied: string;
    readonly netSettlementAmount: string;
    readonly reason: string;
    readonly createdAt: Date;
  }>;
}

export interface CustomerStatementEntry {
  readonly date: string;
  readonly dueDate: string | null;
  readonly entryType: CustomerStatementEntryType;
  readonly documentId: string;
  readonly documentNumber: string;
  readonly referenceNo: string | null;
  readonly branchName: string;
  readonly description: string;
  readonly debit: string;
  readonly credit: string;
  readonly runningBalance: string;
}

export interface CustomerStatementReport {
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly phone: string | null;
  readonly creditLimit: string | null;
  readonly creditDays: number;
  readonly currency: string;
  readonly currencyScale: number;
  readonly fromDate: string | null;
  readonly toDate: string | null;
  readonly openingBalance: string;
  readonly totalDebits: string;
  readonly totalCredits: string;
  readonly closingBalance: string;
  readonly currentOutstandingAr: string;
  readonly currentAvailableCredit: string;
  readonly entries: readonly CustomerStatementEntry[];
}

interface RawCustomerEvent {
  readonly date: Date;
  readonly sortPriority: number;
  readonly dueDate: Date | null;
  readonly entryType: CustomerStatementEntryType;
  readonly documentId: string;
  readonly documentNumber: string;
  readonly referenceNo: string | null;
  readonly branchName: string;
  readonly description: string;
  readonly debit: string;
  readonly credit: string;
}

export function buildCustomerStatement(
  source: CustomerStatementSourceData,
  fromDate?: string,
  toDate?: string,
  timeZone = "UTC",
  paymentMethodLabels?: ReadonlyMap<string, string>,
): CustomerStatementReport {
  const bounds = parseStatementDateBounds(fromDate, toDate, timeZone);
  const events: RawCustomerEvent[] = [];

  for (const inv of source.invoices) {
    const isHistorical = inv.sourceType !== "LIVE_SALE";
    events.push({
      date: inv.issuedAt,
      sortPriority: 1,
      dueDate: inv.dueAt,
      entryType: isHistorical ? "HISTORICAL_INVOICE" : "INVOICE",
      documentId: inv.id,
      documentNumber: inv.invoiceNumber,
      referenceNo: inv.originalInvoiceNumber,
      branchName: inv.branchName,
      description: isHistorical ? "Historical Paper Invoice" : "Sales Invoice",
      debit: inv.grandTotal,
      credit: "0.00",
    });

    if (isHistorical) {
      const preMigrationPaid = subtractMoney(inv.paidTotal, inv.activeAllocatedTotal, 2);
      if (compareDecimal(preMigrationPaid, "0") > 0) {
        events.push({
          date: inv.issuedAt,
          sortPriority: 2,
          dueDate: null,
          entryType: "MIGRATED_PAYMENT",
          documentId: `${inv.id}:migrated-paid`,
          documentNumber: inv.invoiceNumber,
          referenceNo: inv.originalInvoiceNumber,
          branchName: inv.branchName,
          description: "Pre-migration payment recorded on paper invoice",
          debit: "0.00",
          credit: preMigrationPaid,
        });
      }
    }
  }

  for (const ret of source.salesReturns) {
    const netArCredit =
      ret.settlementType === "CREDIT_NOTE"
        ? addMoney(ret.arCreditApplied, ret.netSettlementAmount, 2)
        : ret.arCreditApplied;

    if (compareDecimal(netArCredit, "0") > 0) {
      events.push({
        date: ret.createdAt,
        sortPriority: 3,
        dueDate: null,
        entryType: "SALES_RETURN_CREDIT",
        documentId: ret.id,
        documentNumber: ret.returnNumber,
        referenceNo: null,
        branchName: ret.branchName,
        description: `Sales Return (${ret.settlementType}): ${ret.reason}`,
        debit: "0.00",
        credit: netArCredit,
      });
    }
  }

  for (const pay of source.payments) {
    if (pay.paymentMethod === "CREDIT_NOTE") {
      // Credit balance was already recognized when the return or overpayment occurred; show informational zero-effect line
      const creditNoteLabel =
        paymentMethodLabels?.get("CREDIT_NOTE") ?? "Store Credit / Credit Note";
      events.push({
        date: pay.paidAt,
        sortPriority: 4,
        dueDate: null,
        entryType: "CREDIT_NOTE_APPLIED",
        documentId: pay.id,
        documentNumber: pay.paymentNumber,
        referenceNo: pay.referenceNo,
        branchName: pay.branchName,
        description: `${creditNoteLabel} Applied${pay.notes ? ` — ${pay.notes}` : ""}`,
        debit: "0.00",
        credit: "0.00",
      });
    } else {
      const methodLabel = paymentMethodLabels?.get(pay.paymentMethod) ?? pay.paymentMethod;
      events.push({
        date: pay.paidAt,
        sortPriority: 4,
        dueDate: null,
        entryType: "PAYMENT",
        documentId: pay.id,
        documentNumber: pay.paymentNumber,
        referenceNo: pay.referenceNo,
        branchName: pay.branchName,
        description: `Payment Received (${methodLabel})${pay.notes ? ` — ${pay.notes}` : ""}`,
        debit: "0.00",
        credit: pay.amount,
      });
    }
  }

  events.sort((a, b) => {
    const timeDiff = a.date.getTime() - b.date.getTime();
    if (timeDiff !== 0) {
      return timeDiff;
    }
    if (a.sortPriority !== b.sortPriority) {
      return a.sortPriority - b.sortPriority;
    }
    return a.documentId.localeCompare(b.documentId);
  });

  let openingBalance = source.precomputedOpeningBalance ?? "0.00";
  let runningBalance = openingBalance;
  let totalDebits = "0.00";
  let totalCredits = "0.00";
  const entries: CustomerStatementEntry[] = [];

  for (const evt of events) {
    if (bounds.to && evt.date.getTime() > bounds.to.getTime()) {
      continue;
    }
    const delta = subtractMoney(evt.debit, evt.credit, 2);
    if (bounds.from && evt.date.getTime() < bounds.from.getTime()) {
      if (source.precomputedOpeningBalance === undefined) {
        openingBalance = addMoney(openingBalance, delta, 2);
        runningBalance = openingBalance;
      }
      continue;
    }

    totalDebits = addMoney(totalDebits, evt.debit, 2);
    totalCredits = addMoney(totalCredits, evt.credit, 2);
    runningBalance = addMoney(runningBalance, delta, 2);

    entries.push({
      date: evt.date.toISOString(),
      dueDate: evt.dueDate?.toISOString() ?? null,
      entryType: evt.entryType,
      documentId: evt.documentId,
      documentNumber: evt.documentNumber,
      referenceNo: evt.referenceNo,
      branchName: evt.branchName,
      description: evt.description,
      debit: evt.debit,
      credit: evt.credit,
      runningBalance,
    });
  }

  return {
    customerId: source.customerId,
    customerCode: source.customerCode,
    customerName: source.customerName,
    phone: source.phone,
    creditLimit: source.creditLimit,
    creditDays: source.creditDays,
    currency: source.currency,
    currencyScale: source.currencyScale,
    fromDate: bounds.fromDateStr,
    toDate: bounds.toDateStr,
    openingBalance,
    totalDebits,
    totalCredits,
    closingBalance: runningBalance,
    currentOutstandingAr: source.currentOutstandingAr,
    currentAvailableCredit: source.currentAvailableCredit,
    entries,
  };
}
