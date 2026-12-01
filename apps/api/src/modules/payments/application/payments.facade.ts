import { Injectable } from "@nestjs/common";
import { compareDecimal, subtractMoney, sumMoney, toDecimal } from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import {
  type CustomerPaymentMethodValue,
  parsePositiveMoney,
  validatePaymentMethodSupported,
} from "../domain/payment-allocator.js";
import { PaymentsService, type SerializedPaymentRecord } from "./payments.service.js";

export interface SplitTenderInput {
  readonly paymentMethod: CustomerPaymentMethodValue;
  readonly amount: string;
  readonly referenceNo?: string | null;
  readonly notes?: string | null;
}

/**
 * Public facade exported by PaymentsModule for atomic split-tender checkout and
 * invoice finalization inside the caller's active UnitOfWork transaction.
 */
@Injectable()
export class PaymentsFacade {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly cashFacade: CashManagementFacade,
  ) {}

  async recordSplitPaymentsForInvoiceInCurrentTx(input: {
    readonly principal: StaffTenantContext;
    readonly branchId: string;
    readonly customerId: string;
    readonly customerIsWalkIn: boolean;
    readonly invoiceId: string;
    readonly invoiceGrandTotal: string;
    readonly paidAt: Date;
    readonly cashierSessionId?: string | null;
    readonly tenders: readonly SplitTenderInput[];
  }): Promise<readonly SerializedPaymentRecord[]> {
    if (input.tenders.length === 0) {
      if (input.customerIsWalkIn && compareDecimal(input.invoiceGrandTotal, "0") > 0) {
        throw new ValidationDomainError(
          "Walk-in customer invoices must be paid in full upon finalization.",
          "WALK_IN_REQUIRES_FULL_PAYMENT",
        );
      }
      return [];
    }

    const normalizedTenders = input.tenders.map((tender, idx) => {
      validatePaymentMethodSupported(tender.paymentMethod, input.customerIsWalkIn);
      return {
        ...tender,
        amount: parsePositiveMoney(tender.amount, `payments[${idx}].amount`),
      };
    });

    const totalTenderAmount = sumMoney(
      normalizedTenders.map((t) => t.amount),
      4,
    );

    if (
      input.customerIsWalkIn &&
      compareDecimal(totalTenderAmount, input.invoiceGrandTotal) !== 0
    ) {
      throw new ValidationDomainError(
        `Walk-in customer settlement (${totalTenderAmount}) must exactly equal invoice grand total (${input.invoiceGrandTotal}).`,
        compareDecimal(totalTenderAmount, input.invoiceGrandTotal) < 0
          ? "WALK_IN_REQUIRES_FULL_PAYMENT"
          : "WALK_IN_OVERPAYMENT_NOT_ALLOWED",
      );
    }

    const resolvedCashierSessionId =
      input.cashierSessionId !== undefined
        ? input.cashierSessionId
        : (
            await this.cashFacade.resolveCashContextInCurrentTx(input.principal, input.branchId, {
              mustBeInDrawer: false,
              occurredAt: input.paidAt,
            })
          ).cashierSessionId;

    let remainingOutstanding = toDecimal(input.invoiceGrandTotal);
    const createdPayments: SerializedPaymentRecord[] = [];

    for (const tender of normalizedTenders) {
      const tenderAmount = toDecimal(tender.amount);
      let allocations: Array<{ readonly invoiceId: string; readonly amount: string }> = [];

      if (remainingOutstanding.gt(0)) {
        const allocAmount = tenderAmount.gte(remainingOutstanding)
          ? remainingOutstanding.toFixed(2)
          : tenderAmount.toFixed(2);
        allocations = [{ invoiceId: input.invoiceId, amount: allocAmount }];
        remainingOutstanding = toDecimal(subtractMoney(remainingOutstanding, allocAmount, 2));
      } else if (tender.paymentMethod === "CREDIT_NOTE") {
        throw new ValidationDomainError(
          "Excess CREDIT_NOTE tender is not allowed after invoice balance reaches zero.",
          "CREDIT_NOTE_OVERPAYMENT_NOT_ALLOWED",
        );
      }

      const recorded = await this.paymentsService.recordPaymentInCurrentTx(input.principal, null, {
        branchId: input.branchId,
        customerId: input.customerId,
        paymentMethod: tender.paymentMethod,
        amount: tender.amount,
        paidAt: input.paidAt.toISOString(),
        referenceNo: tender.referenceNo ?? null,
        notes: tender.notes ?? null,
        allocations,
        source: "CHECKOUT",
        cashierSessionId: resolvedCashierSessionId,
      });
      if (tender.paymentMethod === "CASH" && resolvedCashierSessionId) {
        await this.cashFacade.postCashMovementInCurrentTx(input.principal, {
          cashierSessionId: resolvedCashierSessionId,
          branchId: input.branchId,
          movementType: "CASH_SALE",
          amount: tender.amount,
          sourceType: "PAYMENT",
          sourceId: recorded.id,
          occurredAt: input.paidAt,
        });
      }
      createdPayments.push(recorded);
    }

    return createdPayments;
  }
}
