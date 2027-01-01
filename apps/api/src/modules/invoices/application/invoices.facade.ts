import { Inject, Injectable, Optional } from "@nestjs/common";
import {
  QUANTITY_SCALE,
  addMoney,
  allocateProportionally,
  calculatePercentageDiscount,
  compareDecimal,
  convertToExactBaseQuantity,
  formatBaseQuantity,
  normalizeCurrencyScale,
  roundMoney,
  roundMoneyForCurrency,
  roundQuantity,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  NUMBER_SEQUENCE_PORT,
  type NumberSequencePort,
} from "../../../common/application/number-sequence.port.js";
import { hasBranchPermission } from "../../../common/domain/branch-scope.js";
import {
  ForbiddenDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import { AttachmentsFacade } from "../../attachments/application/attachments.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { ApprovalsFacade } from "../../cash-management/application/approvals.facade.js";
import {
  type BatchSaleOutOversoldItem,
  InventoryFacade,
} from "../../inventory/application/inventory.facade.js";
import {
  PaymentsFacade,
  type SplitTenderInput,
} from "../../payments/application/payments.facade.js";
import type { SerializedPaymentRecord } from "../../payments/application/payments.service.js";
import {
  type ComputedCartResult,
  type DiscountTypeValue,
  calculateCartTotals,
  type InvoiceDiscountInput,
} from "../../sales/domain/sales-calculator.js";
import {
  INVOICE_REPOSITORY_PORT,
  type InvoiceDetailRecord,
  type InvoiceRepositoryPort,
} from "../domain/invoice.repository.js";
import { DiscountOverrideFacade } from "./discount-override.facade.js";

/**
 * Public cross-module facade exported by InvoicesModule for atomic checkout finalization
 * inside the caller's active UnitOfWork transaction.
 */
@Injectable()
export class InvoicesFacade {
  constructor(
    @Inject(INVOICE_REPOSITORY_PORT) private readonly invoiceRepo: InvoiceRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    private readonly inventoryFacade: InventoryFacade,
    private readonly paymentsFacade: PaymentsFacade,
    private readonly discountOverrideFacade: DiscountOverrideFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
    private readonly attachmentsFacade: AttachmentsFacade,
    private readonly approvalsFacade: ApprovalsFacade,
    @Optional() private readonly accountingFacade?: AccountingFacade,
  ) {}

  async calculateCartPreviewInCurrentTx(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly saleId?: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
    },
  ) {
    const context = await this.invoiceRepo.resolveCartContext({
      tenantId: principal.tenantId,
      branchId: input.branchId,
      customerId: input.customerId,
      items: input.items.map((item) => ({ productId: item.productId, unitId: item.unitId })),
    });

    let callerMaxDiscountPercent: string;
    if (
      principal.tenantWideMaxDiscountPercent !== undefined &&
      principal.branchMaxDiscountPercent !== undefined
    ) {
      const branchMax = principal.branchMaxDiscountPercent[input.branchId] ?? "0.00";
      callerMaxDiscountPercent =
        compareDecimal(branchMax, principal.tenantWideMaxDiscountPercent) > 0
          ? branchMax
          : principal.tenantWideMaxDiscountPercent;
    } else {
      const callerAuthz = await this.invoiceRepo.getStaffBranchAuthz(
        principal.tenantId,
        principal.membershipId,
        input.branchId,
      );
      callerMaxDiscountPercent = callerAuthz.maxDiscountPercent;
    }

    const computed = calculateCartTotals({
      branchId: input.branchId,
      customerId: input.customerId,
      saleId: input.saleId ?? null,
      items: input.items.map((item, idx) => {
        const meta = context.lines[idx];
        if (!meta) {
          throw new Error("Resolved cart item metadata missing.");
        }
        return {
          productId: meta.productId,
          unitId: meta.unitId,
          descriptionSnapshot: meta.descriptionSnapshot,
          unitAllowsDecimal: meta.unitAllowsDecimal,
          conversionFactor: meta.conversionFactor,
          quantity: item.quantity,
          catalogUnitPrice: meta.catalogUnitPrice,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType,
          discountValue: item.discountValue,
          productTaxRate: meta.productTaxRate,
          isTaxExempt: meta.isTaxExempt,
        };
      }),
      tenantDefaultTaxRate: context.tenantDefaultTaxRate,
      invoiceDiscount: input.invoiceDiscount,
      callerMaxDiscountPercent,
      currencyScale: context.currencyScale,
    });

    return { context, computed };
  }

  async createAndFinalizeFromCheckoutInCurrentTx(input: {
    readonly principal: StaffTenantContext;
    readonly branchId: string;
    readonly customerId: string;
    readonly saleId: string | null;
    readonly overrideSaleId: string | null;
    readonly dueAt: Date | null;
    readonly notes: string | null;
    readonly items: ReadonlyArray<{
      readonly productId: string;
      readonly unitId?: string;
      readonly quantity: string;
      readonly actualUnitPrice?: string;
      readonly discountType?: DiscountTypeValue | null;
      readonly discountValue?: string | null;
    }>;
    readonly invoiceDiscount?: InvoiceDiscountInput | null;
    readonly discountOverrideToken?: string;
    readonly creditLimitApprovalToken?: string | null;
    readonly cashierSessionId?: string | null;
    readonly allowNegativeStock?: boolean;
    readonly issuedAt?: Date;
    readonly precomputedCart?: {
      readonly context?: { readonly allowNegativeStock: boolean };
      readonly computed: ComputedCartResult;
    };
    readonly payments: readonly SplitTenderInput[];
  }): Promise<{
    readonly invoice: InvoiceDetailRecord;
    readonly payments: readonly SerializedPaymentRecord[];
    readonly overrideApprovedById: string | null;
    readonly oversoldItems: readonly BatchSaleOutOversoldItem[];
  }> {
    if (
      input.payments.length > 0 &&
      !hasBranchPermission(input.principal, input.branchId, "payments.write")
    ) {
      throw new ForbiddenDomainError(
        "payments.write permission is required to collect payments at checkout.",
        "MISSING_PERMISSION",
      );
    }

    const customerSnapshot = await this.invoiceRepo.lockCustomerCreditSnapshot(
      input.principal.tenantId,
      input.customerId,
    );

    const resolvedCart =
      input.precomputedCart ??
      (await this.calculateCartPreviewInCurrentTx(input.principal, {
        branchId: input.branchId,
        customerId: input.customerId,
        saleId: input.overrideSaleId,
        items: input.items,
        invoiceDiscount: input.invoiceDiscount,
      }));
    const { computed } = resolvedCart;
    const effectiveAllowNegativeStock =
      input.allowNegativeStock ?? resolvedCart.context?.allowNegativeStock;

    const override = await this.discountOverrideFacade.lockAndVerifyOverrideForCheckoutInCurrentTx({
      principal: input.principal,
      branchId: input.branchId,
      saleId: input.overrideSaleId,
      computedCart: computed,
      discountOverrideToken: input.discountOverrideToken,
    });

    const totalTenderAmount =
      input.payments.length > 0
        ? sumMoney(
            input.payments.map((p) => p.amount),
            2,
          )
        : "0.00";
    const projectedOutstanding =
      compareDecimal(totalTenderAmount, computed.grandTotal) >= 0
        ? "0.00"
        : subtractMoney(computed.grandTotal, totalTenderAmount, 2);

    if (customerSnapshot.isWalkIn && compareDecimal(projectedOutstanding, "0") > 0) {
      throw new ValidationDomainError(
        "Walk-in customer sales must be settled in full upon checkout.",
        "WALK_IN_REQUIRES_FULL_PAYMENT",
      );
    }

    const now = new Date();
    const invoiceId = uuidv7();
    let creditLimitApproval: {
      readonly approvedById: string;
      readonly consumedApprovalId: string;
    } | null = null;

    if (
      !customerSnapshot.isWalkIn &&
      customerSnapshot.creditLimit !== null &&
      compareDecimal(projectedOutstanding, "0") > 0
    ) {
      const projectedTotalAr = addMoney(customerSnapshot.openArBalance, projectedOutstanding, 2);
      if (compareDecimal(projectedTotalAr, customerSnapshot.creditLimit) > 0) {
        if (!input.creditLimitApprovalToken?.trim()) {
          throw new ValidationDomainError(
            `Projected AR balance (${projectedTotalAr}) exceeds customer credit limit (${customerSnapshot.creditLimit}).`,
            "CREDIT_LIMIT_EXCEEDED",
            [
              {
                field: "projectedTotalAr",
                message: projectedTotalAr,
                code: "CREDIT_LIMIT_EXCEEDED",
              },
              {
                field: "creditLimit",
                message: customerSnapshot.creditLimit,
                code: "CREDIT_LIMIT_EXCEEDED",
              },
            ],
          );
        }

        creditLimitApproval = await this.approvalsFacade.consumeExplicitApprovalInCurrentTx(
          input.principal,
          {
            action: "CREDIT_LIMIT_OVERRIDE",
            branchId: input.branchId,
            binding: {
              customerId: input.customerId,
              projectedTotalAr,
            },
            approvalToken: input.creditLimitApprovalToken,
            consumedEntityType: "INVOICE",
            consumedEntityId: invoiceId,
          },
        );
      }
    }

    const effectiveDueAt =
      input.dueAt ??
      (!customerSnapshot.isWalkIn &&
      compareDecimal(projectedOutstanding, "0") > 0 &&
      customerSnapshot.creditDays > 0
        ? new Date(now.getTime() + customerSnapshot.creditDays * 86_400_000)
        : null);

    // Deduct stock atomically ordered deterministically by productId ASC
    const deductionByProduct = new Map<string, string>();
    for (const line of computed.lines) {
      const prev = deductionByProduct.get(line.productId) ?? "0.0000";
      deductionByProduct.set(
        line.productId,
        formatBaseQuantity(toDecimal(prev).plus(toDecimal(line.baseQuantity))),
      );
    }
    const sortedDeductions = [...deductionByProduct.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );
    const saleOutResult = await this.inventoryFacade.applyBatchSaleOutMovementsInCurrentTx({
      tenantId: input.principal.tenantId,
      branchId: input.branchId,
      referenceType: "INVOICE",
      referenceId: invoiceId,
      actorId: input.principal.actorId,
      ...(effectiveAllowNegativeStock !== undefined
        ? { allowNegativeStock: effectiveAllowNegativeStock }
        : {}),
      deductions: sortedDeductions.map(([productId, baseQuantity]) => ({
        productId,
        baseQuantity,
      })),
    });

    // Acquire INVOICE number sequence lock AFTER inventory locks to match finalizeInvoice acyclic lock order.
    const invoiceNumber = await this.numberSequencePort.nextSequenceNumber(
      input.principal.tenantId,
      "INVOICE",
      input.branchId,
    );

    await this.invoiceRepo.createAndFinalizeInvoice({
      id: invoiceId,
      tenantId: input.principal.tenantId,
      branchId: input.branchId,
      customerId: input.customerId,
      saleId: input.saleId,
      invoiceNumber,
      issuedAt: input.issuedAt ?? now,
      dueAt: effectiveDueAt,
      finalizedAt: now,
      subtotal: computed.subtotal,
      discountTotal: computed.discountTotal,
      taxTotal: computed.taxTotal,
      grandTotal: computed.grandTotal,
      notes: input.notes,
      createdById: input.principal.actorId,
      overrideApprovedById: override?.approvedById ?? null,
      cashierSessionId: input.cashierSessionId ?? null,
      skipReload: true,
      items: computed.lines.map((line) => ({
        id: uuidv7(),
        productId: line.productId,
        descriptionSnapshot: line.descriptionSnapshot,
        unitId: line.unitId,
        quantity: line.quantity,
        conversionFactor: line.conversionFactor,
        baseQuantity: line.baseQuantity,
        catalogUnitPrice: line.catalogUnitPrice,
        actualUnitPrice: line.actualUnitPrice,
        discountType: line.discountType,
        discountValue: line.discountValue,
        itemDiscountAmount: line.itemDiscountAmount,
        discountAmount: line.discountAmount,
        taxRate: line.taxRate,
        taxAmount: line.taxAmount,
        lineTotal: line.lineTotal,
      })),
      invoiceDiscount:
        computed.invoiceDiscountType !== null && computed.invoiceDiscountValue !== null
          ? {
              discountType: computed.invoiceDiscountType,
              discountValue: computed.invoiceDiscountValue,
              computedAmount: computed.invoiceDiscountAmount,
              reason: input.invoiceDiscount?.reason?.trim() || null,
              appliedById: input.principal.actorId,
              approvedById: override?.approvedById ?? null,
            }
          : null,
    });

    const recordedPayments = await this.paymentsFacade.recordSplitPaymentsForInvoiceInCurrentTx({
      principal: input.principal,
      branchId: input.branchId,
      customerId: input.customerId,
      customerIsWalkIn: customerSnapshot.isWalkIn,
      invoiceId,
      invoiceGrandTotal: computed.grandTotal,
      paidAt: now,
      cashierSessionId: input.cashierSessionId,
      tenders: input.payments,
    });

    if (override) {
      await this.discountOverrideFacade.markOverrideConsumedInCurrentTx({
        tenantId: input.principal.tenantId,
        actorId: input.principal.actorId,
        requestId: input.principal.requestId,
        overrideId: override.id,
        approvedById: override.approvedById,
        invoiceId,
      });
    }

    const invoice = await this.invoiceRepo.findDetailById(invoiceId);
    if (!invoice) {
      throw new Error("Finalized invoice could not be reloaded.");
    }

    await this.accountingFacade?.postInvoiceFinalizedInCurrentTx({
      tenantId: input.principal.tenantId,
      branchId: invoice.branchId,
      actorId: input.principal.actorId,
      requestId: input.principal.requestId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber ?? invoiceNumber,
      entryDate: now,
      grandTotal: invoice.grandTotal,
      discountTotal: invoice.discountTotal,
      taxTotal: invoice.taxTotal,
      totalCogs: saleOutResult?.totalCost ?? "0.00",
    });

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: input.principal.tenantId,
      actorId: input.principal.actorId,
      actorType: "STAFF",
      action: "INVOICE_FINALIZED",
      entityType: "INVOICE",
      entityId: invoice.id,
      newValues: {
        invoiceNumber: invoice.invoiceNumber,
        branchId: invoice.branchId,
        customerId: invoice.customerId,
        grandTotal: invoice.grandTotal,
        paidTotal: invoice.paidTotal,
        outstandingAmount: invoice.outstandingAmount,
        effectiveDiscountPercent: computed.effectiveDiscountPercent,
        ...(creditLimitApproval
          ? {
              creditLimitOverrideById: creditLimitApproval.approvedById,
              creditLimitApprovalId: creditLimitApproval.consumedApprovalId,
            }
          : {}),
      },
      requestId: input.principal.requestId,
    });

    return {
      invoice,
      payments: recordedPayments,
      overrideApprovedById: override?.approvedById ?? null,
      oversoldItems: saleOutResult?.oversoldItems ?? [],
    };
  }

  async createHistoricalInvoiceInCurrentTx(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly originalInvoiceNumber: string;
      readonly issuedAt: string;
      readonly dueAt?: string | null;
      readonly paidTotal?: string;
      readonly notes?: string | null;
      readonly attachmentId?: string | null;
      readonly sourceType?: "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
      readonly importBatchId?: string | null;
      readonly importSource?: string | null;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly items: ReadonlyArray<{
        readonly productId?: string | null;
        readonly descriptionSnapshot?: string;
        readonly unitId: string;
        readonly quantity: string;
        readonly unitPrice: string;
        readonly taxRate?: string;
      }>;
    },
  ): Promise<InvoiceDetailRecord> {
    if (input.items.length === 0) {
      throw new ValidationDomainError(
        "Historical invoice must contain at least one item.",
        "EMPTY_HISTORICAL_INVOICE",
      );
    }

    const issuedAtDate = new Date(input.issuedAt);
    if (Number.isNaN(issuedAtDate.getTime())) {
      throw new ValidationDomainError("Invalid historical issuedAt date.", "INVALID_DATE");
    }
    if (issuedAtDate.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
      throw new ValidationDomainError(
        "Historical invoice issuedAt cannot be more than 1 day in the future.",
        "FUTURE_HISTORICAL_DATE",
      );
    }

    const dueAtDate = input.dueAt ? new Date(input.dueAt) : null;
    if (dueAtDate && Number.isNaN(dueAtDate.getTime())) {
      throw new ValidationDomainError("Invalid historical dueAt date.", "INVALID_DATE");
    }

    if (input.attachmentId) {
      await this.attachmentsFacade.requireVerifiedAttachmentInCurrentTx(
        principal.tenantId,
        input.attachmentId,
        "RECEIPT",
      );
    }

    const context = await this.invoiceRepo.resolveHistoricalInvoiceContext({
      tenantId: principal.tenantId,
      branchId: input.branchId,
      customerId: input.customerId,
      originalInvoiceNumber: input.originalInvoiceNumber,
      items: input.items.map((item) => ({
        productId: item.productId ?? null,
        unitId: item.unitId,
      })),
    });

    const parsedLines = input.items.map((item, idx) => {
      const resolved = context.resolvedLines[idx];
      if (!resolved) {
        throw new Error("Resolved historical line metadata missing.");
      }

      const rawQty = toDecimal(item.quantity);
      const qty = toDecimal(roundQuantity(rawQty, QUANTITY_SCALE));
      if (qty.lte(0) || !rawQty.equals(qty)) {
        throw new ValidationDomainError(
          `items[${idx}].quantity must be a positive decimal with up to ${QUANTITY_SCALE} fractional digits.`,
          "POSITIVE_QUANTITY_REQUIRED",
        );
      }
      if (!resolved.unitAllowsDecimal && !qty.isInteger()) {
        throw new ValidationDomainError(
          `items[${idx}].quantity requires an integer quantity for its unit.`,
          "DECIMAL_QUANTITY_NOT_ALLOWED",
        );
      }

      const rawUnitPrice = toDecimal(item.unitPrice);
      const unitPrice = toDecimal(roundMoney(rawUnitPrice, 2));
      if (unitPrice.isNegative() || !rawUnitPrice.equals(unitPrice)) {
        throw new ValidationDomainError(
          `items[${idx}].unitPrice must be non-negative with up to 2 decimals.`,
          "INVALID_UNIT_PRICE",
        );
      }

      const taxRate =
        item.taxRate !== undefined ? roundMoney(item.taxRate, 2) : context.tenantDefaultTaxRate;
      const taxRateDec = toDecimal(taxRate);
      if (taxRateDec.isNegative() || taxRateDec.gt(100)) {
        throw new ValidationDomainError(
          `items[${idx}].taxRate must be between 0 and 100.`,
          "INVALID_TAX_RATE",
        );
      }

      const descriptionSnapshot =
        item.descriptionSnapshot?.trim() || resolved.productName || "Historical Line Item";
      const baseQuantity = formatBaseQuantity(
        convertToExactBaseQuantity(qty, resolved.conversionFactor),
      );
      const lineSubtotal = roundMoneyForCurrency(qty.times(unitPrice), context.currencyScale);

      return {
        id: uuidv7(),
        productId: resolved.productId,
        descriptionSnapshot,
        unitId: resolved.unitId,
        quantity: qty.toFixed(QUANTITY_SCALE),
        conversionFactor: resolved.conversionFactor,
        baseQuantity,
        unitPrice: unitPrice.toFixed(2),
        lineSubtotal,
        taxRate,
      };
    });

    const subtotal = roundMoneyForCurrency(
      sumMoney(
        parsedLines.map((l) => l.lineSubtotal),
        2,
      ),
      context.currencyScale,
    );

    let discountTotal = "0.00";
    let invoiceDiscountType: "FIXED" | "PERCENTAGE" | null = null;
    let invoiceDiscountValue: string | null = null;

    const effectiveCurrencyScale = normalizeCurrencyScale(context.currencyScale);

    if (input.invoiceDiscount) {
      invoiceDiscountType = input.invoiceDiscount.discountType;
      const rawDiscount = toDecimal(input.invoiceDiscount.discountValue);
      if (invoiceDiscountType === "FIXED") {
        const fixed = roundMoney(rawDiscount, 2);
        if (toDecimal(fixed).isNegative() || !rawDiscount.equals(toDecimal(fixed))) {
          throw new ValidationDomainError(
            "Fixed historical discount cannot be negative or exceed 2 decimal places.",
            "INVALID_DISCOUNT_VALUE",
          );
        }
        const currencyRoundedFixed = roundMoneyForCurrency(fixed, effectiveCurrencyScale);
        if (compareDecimal(currencyRoundedFixed, subtotal) > 0) {
          throw new ValidationDomainError(
            "Fixed historical discount cannot exceed subtotal.",
            "INVALID_DISCOUNT_VALUE",
          );
        }
        invoiceDiscountValue = currencyRoundedFixed;
        discountTotal = currencyRoundedFixed;
      } else {
        const pct = toDecimal(roundMoney(rawDiscount, 2));
        if (pct.isNegative() || pct.gt(100) || !rawDiscount.equals(pct)) {
          throw new ValidationDomainError(
            "Percentage discount must be between 0 and 100 with up to 2 decimals.",
            "INVALID_DISCOUNT_VALUE",
          );
        }
        invoiceDiscountValue = pct.toFixed(2);
        discountTotal = roundMoneyForCurrency(
          calculatePercentageDiscount(subtotal, pct, effectiveCurrencyScale),
          effectiveCurrencyScale,
        );
      }
    }

    // Proportional largest-remainder discount allocation across lines matching sales-calculator invariants
    const lineDiscountAllocations =
      compareDecimal(discountTotal, "0") > 0 && compareDecimal(subtotal, "0") > 0
        ? allocateProportionally(
            discountTotal,
            parsedLines.map((l) => l.lineSubtotal),
            effectiveCurrencyScale,
          ).map((val) => roundMoneyForCurrency(val, effectiveCurrencyScale))
        : parsedLines.map(() => "0.00");

    const itemsWithTotals = parsedLines.map((line, idx) => {
      const discountAmount = lineDiscountAllocations[idx] ?? "0.00";
      const taxableBase = subtractMoney(line.lineSubtotal, discountAmount, 2);
      const taxAmount = roundMoneyForCurrency(
        toDecimal(taxableBase).times(toDecimal(line.taxRate)).div(100),
        effectiveCurrencyScale,
      );
      const lineTotal = roundMoneyForCurrency(
        addMoney(taxableBase, taxAmount, 2),
        effectiveCurrencyScale,
      );

      return {
        id: line.id,
        productId: line.productId,
        descriptionSnapshot: line.descriptionSnapshot,
        unitId: line.unitId,
        quantity: line.quantity,
        conversionFactor: line.conversionFactor,
        baseQuantity: line.baseQuantity,
        catalogUnitPrice: line.unitPrice,
        actualUnitPrice: line.unitPrice,
        discountAmount,
        taxRate: line.taxRate,
        taxAmount,
        lineTotal,
      };
    });

    const taxTotal = roundMoneyForCurrency(
      sumMoney(
        itemsWithTotals.map((l) => l.taxAmount),
        2,
      ),
      context.currencyScale,
    );
    const grandTotal = roundMoneyForCurrency(
      subtractMoney(addMoney(subtotal, taxTotal, 2), discountTotal, 2),
      context.currencyScale,
    );
    const paidTotal = input.paidTotal !== undefined ? roundMoney(input.paidTotal, 2) : "0.00";
    if (input.paidTotal !== undefined && !toDecimal(input.paidTotal).equals(toDecimal(paidTotal))) {
      throw new ValidationDomainError(
        "Historical paidTotal cannot have more than 2 fractional digits.",
        "INVALID_HISTORICAL_PAID_TOTAL",
      );
    }

    if (compareDecimal(paidTotal, "0") < 0 || compareDecimal(paidTotal, grandTotal) > 0) {
      throw new ValidationDomainError(
        `Historical paidTotal (${paidTotal}) must be between 0 and grandTotal (${grandTotal}).`,
        "INVALID_HISTORICAL_PAID_TOTAL",
      );
    }

    if (context.customerIsWalkIn && compareDecimal(paidTotal, grandTotal) !== 0) {
      throw new ValidationDomainError(
        "Walk-in historical invoices must have paidTotal equal to grandTotal.",
        "WALK_IN_REQUIRES_FULL_PAYMENT",
      );
    }

    const outstandingAmount = subtractMoney(grandTotal, paidTotal, 2);
    const invoiceId = uuidv7();
    const invoiceNumber = await this.numberSequencePort.nextSequenceNumber(
      principal.tenantId,
      "INVOICE",
      input.branchId,
    );

    const created = await this.invoiceRepo.createHistoricalInvoice({
      id: invoiceId,
      tenantId: principal.tenantId,
      branchId: input.branchId,
      customerId: input.customerId,
      invoiceNumber,
      originalInvoiceNumber: input.originalInvoiceNumber,
      sourceType: input.sourceType ?? "HISTORICAL_MANUAL",
      issuedAt: issuedAtDate,
      dueAt: dueAtDate,
      finalizedAt: new Date(),
      subtotal,
      discountTotal,
      taxTotal,
      grandTotal,
      paidTotal,
      outstandingAmount,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      importBatchId: input.importBatchId ?? null,
      importSource: input.importSource ?? null,
      importedById: principal.actorId,
      attachmentId: input.attachmentId ?? null,
      createdById: principal.actorId,
      items: itemsWithTotals,
      invoiceDiscount:
        invoiceDiscountType !== null && invoiceDiscountValue !== null
          ? {
              discountType: invoiceDiscountType,
              discountValue: invoiceDiscountValue,
              computedAmount: discountTotal,
              reason: input.invoiceDiscount?.reason?.trim() || null,
              appliedById: principal.actorId,
            }
          : null,
    });

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: principal.tenantId,
      actorId: principal.actorId,
      actorType: "STAFF",
      action: "HISTORICAL_INVOICE_MIGRATED",
      entityType: "INVOICE",
      entityId: created.id,
      newValues: {
        invoiceNumber: created.invoiceNumber,
        originalInvoiceNumber: created.originalInvoiceNumber,
        sourceType: created.sourceType,
        grandTotal: created.grandTotal,
        paidTotal: created.paidTotal,
        outstandingAmount: created.outstandingAmount,
        attachmentId: input.attachmentId ?? null,
        importBatchId: input.importBatchId ?? null,
      },
      requestId: principal.requestId,
    });

    return created;
  }
}
