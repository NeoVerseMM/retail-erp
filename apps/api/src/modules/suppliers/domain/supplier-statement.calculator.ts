import { addMoney, compareDecimal, subtractMoney } from "@retail-erp/shared-utils";
import { businessDateBounds } from "../../../common/domain/business-date.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export type SupplierStatementEntryType =
  "SUPPLIER_INVOICE" | "PURCHASE" | "SUPPLIER_PAYMENT" | "PURCHASE_PAYMENT" | "PURCHASE_RETURN";

export interface SupplierStatementSourceData {
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly paymentTermsDays: number;
  readonly currentApBalance: string;
  readonly currency: string;
  readonly currencyScale: number;
  readonly precomputedOpeningBalance?: string;
  readonly purchases: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly purchaseNumber: string;
    readonly purchasedAt: Date;
    readonly dueAt: Date | null;
    readonly totalAmount: string;
    readonly supplierInvoices: ReadonlyArray<{
      readonly id: string;
      readonly branchId: string;
      readonly branchName: string;
      readonly invoiceNumber: string;
      readonly supplierReferenceNo: string | null;
      readonly invoiceDate: Date;
      readonly dueDate: Date | null;
      readonly totalAmount: string;
      readonly status: "OPEN" | "PARTIALLY_PAID" | "PAID" | "VOIDED";
    }>;
  }>;
  readonly supplierPayments: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly paymentNumber: string;
    readonly paymentMethod: string;
    readonly totalAmount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
  }>;
  readonly standalonePurchasePayments: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly purchaseNumber: string;
    readonly paymentMethod: string;
    readonly amount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
  }>;
  readonly purchaseReturns: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly returnNumber: string;
    readonly returnedAt: Date;
    readonly apCreditApplied: string;
    readonly reason: string;
  }>;
}

export interface SupplierStatementEntry {
  readonly date: string;
  readonly dueDate: string | null;
  readonly entryType: SupplierStatementEntryType;
  readonly documentId: string;
  readonly documentNumber: string;
  readonly referenceNo: string | null;
  readonly branchName: string;
  readonly description: string;
  readonly debit: string;
  readonly credit: string;
  readonly runningBalance: string;
}

export interface SupplierStatementReport {
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly paymentTermsDays: number;
  readonly currency: string;
  readonly currencyScale: number;
  readonly fromDate: string | null;
  readonly toDate: string | null;
  readonly openingBalance: string;
  readonly totalDebits: string;
  readonly totalCredits: string;
  readonly closingBalance: string;
  readonly currentApBalance: string;
  readonly entries: readonly SupplierStatementEntry[];
}

interface RawEvent {
  readonly date: Date;
  readonly sortPriority: number;
  readonly dueDate: Date | null;
  readonly entryType: SupplierStatementEntryType;
  readonly documentId: string;
  readonly documentNumber: string;
  readonly referenceNo: string | null;
  readonly branchName: string;
  readonly description: string;
  readonly debit: string;
  readonly credit: string;
}

export function parseStatementDateBounds(
  fromDate?: string,
  toDate?: string,
  timeZone = "UTC",
): {
  readonly from: Date | null;
  readonly to: Date | null;
  readonly fromDateStr: string | null;
  readonly toDateStr: string | null;
} {
  const from = fromDate ? businessDateBounds(fromDate, timeZone).startUtc : null;
  const to = toDate ? businessDateBounds(toDate, timeZone).endUtc : null;
  if (from && to && from.getTime() > to.getTime()) {
    throw new ValidationDomainError("fromDate cannot be later than toDate.", "INVALID_DATE_RANGE");
  }
  return {
    from,
    to,
    fromDateStr: fromDate ?? null,
    toDateStr: toDate ?? null,
  };
}

export function buildSupplierStatement(
  source: SupplierStatementSourceData,
  fromDate?: string,
  toDate?: string,
  timeZone = "UTC",
  paymentMethodLabels?: ReadonlyMap<string, string>,
): SupplierStatementReport {
  const bounds = parseStatementDateBounds(fromDate, toDate, timeZone);
  const events: RawEvent[] = [];

  for (const po of source.purchases) {
    const activeInvoices = po.supplierInvoices.filter((inv) => inv.status !== "VOIDED");
    if (activeInvoices.length > 0) {
      for (const inv of activeInvoices) {
        events.push({
          date: inv.invoiceDate,
          sortPriority: 1,
          dueDate: inv.dueDate,
          entryType: "SUPPLIER_INVOICE",
          documentId: inv.id,
          documentNumber: inv.invoiceNumber,
          referenceNo: inv.supplierReferenceNo,
          branchName: inv.branchName,
          description: `Supplier Invoice (${po.purchaseNumber})`,
          debit: inv.totalAmount,
          credit: "0.00",
        });
      }
    } else {
      events.push({
        date: po.purchasedAt,
        sortPriority: 1,
        dueDate: po.dueAt,
        entryType: "PURCHASE",
        documentId: po.id,
        documentNumber: po.purchaseNumber,
        referenceNo: null,
        branchName: po.branchName,
        description: "Purchase Order Obligation",
        debit: po.totalAmount,
        credit: "0.00",
      });
    }
  }

  for (const ret of source.purchaseReturns) {
    if (compareDecimal(ret.apCreditApplied, "0") <= 0) {
      continue;
    }
    events.push({
      date: ret.returnedAt,
      sortPriority: 2,
      dueDate: null,
      entryType: "PURCHASE_RETURN",
      documentId: ret.id,
      documentNumber: ret.returnNumber,
      referenceNo: null,
      branchName: ret.branchName,
      description: `Purchase Return AP Credit: ${ret.reason}`,
      debit: "0.00",
      credit: ret.apCreditApplied,
    });
  }

  for (const sp of source.supplierPayments) {
    const methodLabel = paymentMethodLabels?.get(sp.paymentMethod) ?? sp.paymentMethod;
    events.push({
      date: sp.paidAt,
      sortPriority: 3,
      dueDate: null,
      entryType: "SUPPLIER_PAYMENT",
      documentId: sp.id,
      documentNumber: sp.paymentNumber,
      referenceNo: sp.referenceNo,
      branchName: sp.branchName,
      description: `Supplier Payment (${methodLabel})${sp.notes ? ` — ${sp.notes}` : ""}`,
      debit: "0.00",
      credit: sp.totalAmount,
    });
  }

  for (const pp of source.standalonePurchasePayments) {
    const methodLabel = paymentMethodLabels?.get(pp.paymentMethod) ?? pp.paymentMethod;
    events.push({
      date: pp.paidAt,
      sortPriority: 3,
      dueDate: null,
      entryType: "PURCHASE_PAYMENT",
      documentId: pp.id,
      documentNumber: pp.purchaseNumber,
      referenceNo: pp.referenceNo,
      branchName: pp.branchName,
      description: `PO Payment (${methodLabel})${pp.notes ? ` — ${pp.notes}` : ""}`,
      debit: "0.00",
      credit: pp.amount,
    });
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
  const entries: SupplierStatementEntry[] = [];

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
    supplierId: source.supplierId,
    supplierCode: source.supplierCode,
    supplierName: source.supplierName,
    paymentTermsDays: source.paymentTermsDays,
    currency: source.currency,
    currencyScale: source.currencyScale,
    fromDate: bounds.fromDateStr,
    toDate: bounds.toDateStr,
    openingBalance,
    totalDebits,
    totalCredits,
    closingBalance: runningBalance,
    currentApBalance: source.currentApBalance,
    entries,
  };
}
