import { Inject, Injectable } from "@nestjs/common";
import {
  addMoney,
  compareDecimal,
  roundMoney,
  roundQuantity,
  subtractMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { Decimal } from "decimal.js";
import { v7 as uuidv7 } from "uuid";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  allocateFifoPointLots,
  calculateEarnedPoints,
  calculatePointsForRedemption,
  calculateProportionalClawback,
  computeBackedLotRemainingPoints,
  resolveEffectiveMaxRedeemPercent,
} from "../domain/loyalty-calculator.js";
import {
  LOYALTY_REPOSITORY_PORT,
  type LoyaltyAccountRecord,
  type LoyaltyRepositoryPort,
} from "../domain/loyalty.repository.js";

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class LoyaltyFacade {
  constructor(
    @Inject(LOYALTY_REPOSITORY_PORT) private readonly loyaltyRepo: LoyaltyRepositoryPort,
  ) {}

  async expireDueLotsForAccountInCurrentTx(input: {
    readonly tenantId: string;
    readonly account: LoyaltyAccountRecord;
    readonly asOf: Date;
    readonly actorId: string | null;
  }): Promise<{ readonly account: LoyaltyAccountRecord; readonly expiredPoints: string }> {
    const openLots = await this.loyaltyRepo.lockOpenLotsForAccount(
      input.tenantId,
      input.account.id,
    );
    const dueLots = openLots.filter(
      (lot) => lot.expiresAt !== null && lot.expiresAt.getTime() <= input.asOf.getTime(),
    );
    if (dueLots.length === 0) {
      return { account: input.account, expiredPoints: "0.0000" };
    }

    let totalExpired = new Decimal("0");
    for (const lot of dueLots) {
      totalExpired = totalExpired.plus(toDecimal(lot.remainingPoints));
      await this.loyaltyRepo.updateLotRemainingPoints(input.tenantId, lot.id, "0.0000");
    }

    const expiredStr = roundQuantity(totalExpired, 4);
    const effectiveExpired = roundQuantity(
      Decimal.min(
        toDecimal(expiredStr),
        Decimal.max(new Decimal("0"), toDecimal(input.account.currentBalance)),
      ),
      4,
    );
    if (compareDecimal(effectiveExpired, "0") <= 0) {
      return { account: input.account, expiredPoints: "0.0000" };
    }

    const nextBalance = subtractMoney(input.account.currentBalance, effectiveExpired, 4);
    const updatedAccount = await this.loyaltyRepo.updateAccountBalances({
      tenantId: input.tenantId,
      accountId: input.account.id,
      currentBalance: nextBalance,
      lifetimeEarned: input.account.lifetimeEarned,
      lifetimeRedeemed: input.account.lifetimeRedeemed,
    });

    await this.loyaltyRepo.appendTransaction({
      id: uuidv7(),
      tenantId: input.tenantId,
      accountId: input.account.id,
      customerId: input.account.customerId,
      txType: "EXPIRE",
      pointsDelta: subtractMoney("0", effectiveExpired, 4),
      balanceAfter: nextBalance,
      referenceType: "EXPIRY_SWEEP",
      referenceId: null,
      notes: `Expired ${dueLots.length} loyalty point lot(s).`,
      idempotencyKey: null,
      createdById: input.actorId,
    });

    return { account: updatedAccount, expiredPoints: effectiveExpired };
  }

  async redeemForPaymentInCurrentTx(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly customerId: string;
    readonly customerIsWalkIn: boolean;
    readonly paymentId: string;
    readonly requestedCurrencyAmount: string;
    readonly allocations: ReadonlyArray<{
      readonly invoiceId: string;
      readonly invoiceNumber: string | null;
      readonly invoiceGrandTotal: string;
      readonly allocatedAmount: string;
    }>;
  }): Promise<{ readonly pointsRedeemed: string }> {
    if (input.customerIsWalkIn) {
      throw new ValidationDomainError(
        "Walk-in customers cannot redeem loyalty points.",
        "WALK_IN_LOYALTY_FORBIDDEN",
      );
    }

    const program = await this.loyaltyRepo.findActiveProgram(input.tenantId);
    if (!program) {
      throw new ValidationDomainError(
        "No active loyalty program is configured for this tenant.",
        "LOYALTY_PROGRAM_NOT_ACTIVE",
      );
    }

    const currencyScale = await this.loyaltyRepo.getTenantCurrencyScale(input.tenantId);
    const rules = await this.loyaltyRepo.listRules(input.tenantId, program.id);
    const initialAccount = await this.loyaltyRepo.lockOrCreateAccount(
      input.tenantId,
      input.customerId,
      program.id,
    );
    const existingLoyaltyByInvoice = await this.loyaltyRepo.sumLoyaltyPaymentsOnInvoices(
      input.tenantId,
      input.allocations.map((a) => a.invoiceId),
    );

    const now = new Date();
    const { account } = await this.expireDueLotsForAccountInCurrentTx({
      tenantId: input.tenantId,
      account: initialAccount,
      asOf: now,
      actorId: input.actorId,
    });

    const maxRedeemPercent = resolveEffectiveMaxRedeemPercent(rules);
    const plan = calculatePointsForRedemption({
      requestedCurrencyAmount: input.requestedCurrencyAmount,
      pointsCurrencyRatio: program.pointsCurrencyRatio,
      availablePoints: account.currentBalance,
      maxRedeemPercent,
      currencyScale,
      invoiceRedemptionChecks: input.allocations.map((alloc) => ({
        invoiceNumber: alloc.invoiceNumber,
        invoiceGrandTotal: alloc.invoiceGrandTotal,
        alreadyRedeemedCurrency: existingLoyaltyByInvoice.get(alloc.invoiceId) ?? "0",
        requestedAllocationCurrency: alloc.allocatedAmount,
      })),
    });

    const openLots = await this.loyaltyRepo.lockOpenLotsForAccount(input.tenantId, account.id);
    const fifo = allocateFifoPointLots(openLots, plan.pointsRequired, now);
    if (compareDecimal(fifo.unallocatedPoints, "0") > 0) {
      // Account balance minus unbacked negative shortfall wasn't sufficient in unexpired lots
      const availableInLots = openLots
        .filter((l) => !l.expiresAt || l.expiresAt.getTime() > now.getTime())
        .reduce((acc, l) => addMoney(acc, l.remainingPoints, 4), "0.0000");
      if (compareDecimal(plan.pointsRequired, availableInLots) > 0) {
        throw new ValidationDomainError(
          `Insufficient non-expired loyalty points (${availableInLots} available, ${plan.pointsRequired} required).`,
          "INSUFFICIENT_LOYALTY_POINTS",
        );
      }
    }

    for (const step of fifo.consumedLots) {
      await this.loyaltyRepo.updateLotRemainingPoints(
        input.tenantId,
        step.lotId,
        step.nextRemainingPoints,
      );
    }

    const nextBalance = subtractMoney(account.currentBalance, plan.pointsRequired, 4);
    const nextLifetimeRedeemed = addMoney(account.lifetimeRedeemed, plan.pointsRequired, 4);

    await this.loyaltyRepo.updateAccountBalances({
      tenantId: input.tenantId,
      accountId: account.id,
      currentBalance: nextBalance,
      lifetimeEarned: account.lifetimeEarned,
      lifetimeRedeemed: nextLifetimeRedeemed,
    });

    await this.loyaltyRepo.appendTransaction({
      id: uuidv7(),
      tenantId: input.tenantId,
      accountId: account.id,
      customerId: input.customerId,
      txType: "REDEEM",
      pointsDelta: subtractMoney("0", plan.pointsRequired, 4),
      balanceAfter: nextBalance,
      referenceType: "PAYMENT",
      referenceId: input.paymentId,
      notes: `Redeemed against payment (${roundMoney(input.requestedCurrencyAmount, currencyScale)}).`,
      idempotencyKey: `redeem:${input.paymentId}`,
      createdById: input.actorId,
    });

    return { pointsRedeemed: plan.pointsRequired };
  }

  async earnForPaymentAllocationsInCurrentTx(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly customerId: string;
    readonly customerIsWalkIn: boolean;
    readonly paymentMethod: string;
    readonly paidAt: Date;
    readonly allocations: ReadonlyArray<{
      readonly allocationId: string;
      readonly invoiceId: string;
      readonly invoiceSourceType: "LIVE_SALE" | "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
      readonly allocatedAmount: string;
    }>;
  }): Promise<{ readonly pointsEarned: string }> {
    if (
      input.customerIsWalkIn ||
      input.paymentMethod === "LOYALTY" ||
      input.paymentMethod === "CREDIT_NOTE"
    ) {
      return { pointsEarned: "0.0000" };
    }

    const eligibleAllocations = input.allocations.filter(
      (a) => a.invoiceSourceType === "LIVE_SALE" && compareDecimal(a.allocatedAmount, "0") > 0,
    );
    if (eligibleAllocations.length === 0) {
      return { pointsEarned: "0.0000" };
    }

    const program = await this.loyaltyRepo.findActiveProgram(input.tenantId);
    if (!program) {
      return { pointsEarned: "0.0000" };
    }

    const rules = await this.loyaltyRepo.listRules(input.tenantId, program.id);
    if (rules.length === 0) {
      return { pointsEarned: "0.0000" };
    }

    let account = await this.loyaltyRepo.lockOrCreateAccount(
      input.tenantId,
      input.customerId,
      program.id,
    );

    const expiresAt =
      program.expiryDays !== null
        ? new Date(input.paidAt.getTime() + program.expiryDays * DAY_MS)
        : null;

    let totalEarned = "0.0000";
    for (const alloc of eligibleAllocations) {
      const idempotencyKey = `earn-alloc:${alloc.allocationId}`;
      const existing = await this.loyaltyRepo.findTransactionByIdempotencyKey(
        input.tenantId,
        idempotencyKey,
      );
      if (existing) {
        continue;
      }

      const points = calculateEarnedPoints(alloc.allocatedAmount, rules);
      if (compareDecimal(points, "0") <= 0) {
        continue;
      }

      const nextBalance = addMoney(account.currentBalance, points, 4);
      const nextLifetimeEarned = addMoney(account.lifetimeEarned, points, 4);
      account = await this.loyaltyRepo.updateAccountBalances({
        tenantId: input.tenantId,
        accountId: account.id,
        currentBalance: nextBalance,
        lifetimeEarned: nextLifetimeEarned,
        lifetimeRedeemed: account.lifetimeRedeemed,
      });

      const txRecord = await this.loyaltyRepo.appendTransaction({
        id: uuidv7(),
        tenantId: input.tenantId,
        accountId: account.id,
        customerId: input.customerId,
        txType: "EARN",
        pointsDelta: points,
        balanceAfter: nextBalance,
        referenceType: "PAYMENT_ALLOCATION",
        referenceId: alloc.allocationId,
        notes: `Earned on invoice allocation.`,
        idempotencyKey,
        createdById: input.actorId,
      });

      await this.loyaltyRepo.createPointLot({
        id: uuidv7(),
        tenantId: input.tenantId,
        accountId: account.id,
        earnTransactionId: txRecord.id,
        earnedPoints: points,
        remainingPoints: computeBackedLotRemainingPoints(points, nextBalance),
        expiresAt,
      });

      totalEarned = addMoney(totalEarned, points, 4);
    }

    return { pointsEarned: totalEarned };
  }

  async reverseForPaymentReversalInCurrentTx(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly customerId: string;
    readonly paymentId: string;
    readonly paymentMethod: string;
    readonly allocationIds: readonly string[];
  }): Promise<void> {
    const initialAccount = await this.loyaltyRepo.lockAccountIfExists(
      input.tenantId,
      input.customerId,
    );
    if (!initialAccount) {
      return;
    }

    const now = new Date();
    const { account: expiredAccount } = await this.expireDueLotsForAccountInCurrentTx({
      tenantId: input.tenantId,
      account: initialAccount,
      asOf: now,
      actorId: input.actorId,
    });
    let account = expiredAccount;
    const program = await this.loyaltyRepo.findActiveProgram(input.tenantId);

    // 1. Restore redeemed points if this payment used LOYALTY tender
    if (input.paymentMethod === "LOYALTY") {
      const idempotencyKey = `pay-rev-redeem:${input.paymentId}`;
      const alreadyReversed = await this.loyaltyRepo.findTransactionByIdempotencyKey(
        input.tenantId,
        idempotencyKey,
      );
      if (alreadyReversed) {
        return;
      }

      const redeemTxs = await this.loyaltyRepo.findTransactionsByReference({
        tenantId: input.tenantId,
        referenceType: "PAYMENT",
        referenceIds: [input.paymentId],
        txType: "REDEEM",
      });

      for (const redeemTx of redeemTxs) {
        const restored = subtractMoney("0", redeemTx.pointsDelta, 4);
        if (compareDecimal(restored, "0") <= 0) {
          continue;
        }
        const nextBalance = addMoney(account.currentBalance, restored, 4);
        const nextLifetimeRedeemed = roundQuantity(
          Decimal.max(
            new Decimal("0"),
            toDecimal(account.lifetimeRedeemed).minus(toDecimal(restored)),
          ),
          4,
        );

        account = await this.loyaltyRepo.updateAccountBalances({
          tenantId: input.tenantId,
          accountId: account.id,
          currentBalance: nextBalance,
          lifetimeEarned: account.lifetimeEarned,
          lifetimeRedeemed: nextLifetimeRedeemed,
        });

        const txRecord = await this.loyaltyRepo.appendTransaction({
          id: uuidv7(),
          tenantId: input.tenantId,
          accountId: account.id,
          customerId: input.customerId,
          txType: "REVERSE",
          pointsDelta: restored,
          balanceAfter: nextBalance,
          referenceType: "PAYMENT_REVERSAL",
          referenceId: input.paymentId,
          notes: "Restored redeemed loyalty points on payment reversal.",
          idempotencyKey,
          createdById: input.actorId,
        });

        await this.loyaltyRepo.createPointLot({
          id: uuidv7(),
          tenantId: input.tenantId,
          accountId: account.id,
          earnTransactionId: txRecord.id,
          earnedPoints: restored,
          remainingPoints: computeBackedLotRemainingPoints(restored, nextBalance),
          expiresAt:
            program?.expiryDays !== null && program?.expiryDays !== undefined
              ? new Date(now.getTime() + program.expiryDays * DAY_MS)
              : null,
        });
      }
      return;
    }

    // 2. Claw back earned points from allocations belonging to this reversed cash/card payment
    if (input.allocationIds.length === 0) {
      return;
    }

    const earnTxs = await this.loyaltyRepo.findTransactionsByReference({
      tenantId: input.tenantId,
      referenceType: "PAYMENT_ALLOCATION",
      referenceIds: input.allocationIds,
      txType: "EARN",
    });

    if (earnTxs.length === 0) {
      return;
    }

    // Track remaining unreversed points per invoice so a payment reversed after a sales return
    // does not double-claw back points already deducted by SALES_RETURN_INVOICE.
    const { invoiceIdByAllocationId, allocationIdsByInvoiceId } =
      await this.loyaltyRepo.findAllocationInvoiceMap(input.tenantId, input.allocationIds);
    const remainingUnreversedByInvoice = new Map<string, string>();
    for (const [invoiceId, allAllocIds] of allocationIdsByInvoiceId.entries()) {
      const allEarned = await this.loyaltyRepo.findTransactionsByReference({
        tenantId: input.tenantId,
        referenceType: "PAYMENT_ALLOCATION",
        referenceIds: allAllocIds,
        txType: "EARN",
      });
      const returnReverses = await this.loyaltyRepo.findTransactionsByReference({
        tenantId: input.tenantId,
        referenceType: "SALES_RETURN_INVOICE",
        referenceIds: [invoiceId],
        txType: "REVERSE",
      });
      const payReverses = await this.loyaltyRepo.findTransactionsByIdempotencyKeys(
        input.tenantId,
        allEarned.map((e) => `pay-rev-earn:${e.id}`),
      );
      const totalEarned = allEarned.reduce((acc, t) => addMoney(acc, t.pointsDelta, 4), "0.0000");
      const totalReversed = [...returnReverses, ...payReverses].reduce(
        (acc, t) => addMoney(acc, subtractMoney("0", t.pointsDelta, 4), 4),
        "0.0000",
      );
      const remaining = roundQuantity(
        Decimal.max(new Decimal("0"), toDecimal(totalEarned).minus(toDecimal(totalReversed))),
        4,
      );
      remainingUnreversedByInvoice.set(invoiceId, remaining);
    }

    for (const earnTx of earnTxs) {
      const idempotencyKey = `pay-rev-earn:${earnTx.id}`;
      const alreadyReversed = await this.loyaltyRepo.findTransactionByIdempotencyKey(
        input.tenantId,
        idempotencyKey,
      );
      if (alreadyReversed) {
        continue;
      }

      const invoiceId = earnTx.referenceId
        ? invoiceIdByAllocationId.get(earnTx.referenceId)
        : undefined;
      const invoiceCap = invoiceId
        ? (remainingUnreversedByInvoice.get(invoiceId) ?? earnTx.pointsDelta)
        : earnTx.pointsDelta;
      const earnedAmount = roundQuantity(
        Decimal.min(toDecimal(earnTx.pointsDelta), toDecimal(invoiceCap)),
        4,
      );
      if (compareDecimal(earnedAmount, "0") <= 0) {
        continue;
      }
      if (invoiceId) {
        remainingUnreversedByInvoice.set(invoiceId, subtractMoney(invoiceCap, earnedAmount, 4));
      }

      const allowNeg = program?.allowNegativeClawback ?? false;
      const reversePoints = allowNeg
        ? earnedAmount
        : roundQuantity(
            Decimal.min(
              toDecimal(earnedAmount),
              Decimal.max(new Decimal("0"), toDecimal(account.currentBalance)),
            ),
            4,
          );

      if (compareDecimal(reversePoints, "0") <= 0) {
        continue;
      }

      const openLots = await this.loyaltyRepo.lockOpenLotsForAccount(input.tenantId, account.id);
      const fifo = allocateFifoPointLots(openLots, reversePoints, now);
      for (const step of fifo.consumedLots) {
        await this.loyaltyRepo.updateLotRemainingPoints(
          input.tenantId,
          step.lotId,
          step.nextRemainingPoints,
        );
      }

      const nextBalance = subtractMoney(account.currentBalance, reversePoints, 4);
      account = await this.loyaltyRepo.updateAccountBalances({
        tenantId: input.tenantId,
        accountId: account.id,
        currentBalance: nextBalance,
        lifetimeEarned: account.lifetimeEarned,
        lifetimeRedeemed: account.lifetimeRedeemed,
      });

      await this.loyaltyRepo.appendTransaction({
        id: uuidv7(),
        tenantId: input.tenantId,
        accountId: account.id,
        customerId: input.customerId,
        txType: "REVERSE",
        pointsDelta: subtractMoney("0", reversePoints, 4),
        balanceAfter: nextBalance,
        referenceType: "PAYMENT_REVERSAL",
        referenceId: input.paymentId,
        notes: "Reversed loyalty points earned from reversed payment allocation.",
        idempotencyKey,
        createdById: input.actorId,
      });
    }
  }

  async clawbackForSalesReturnInCurrentTx(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly customerId: string;
    readonly invoiceId: string;
    readonly invoiceSourceType: "LIVE_SALE" | "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
    readonly invoiceGrandTotal: string;
    readonly salesReturnId: string;
    readonly returnTotalAmount: string;
    readonly maxDeductibleRefund: string;
  }): Promise<{
    readonly loyaltyPointsClawedBack: string;
    readonly refundDeductionAmount: string;
  }> {
    const currencyScale = await this.loyaltyRepo.getTenantCurrencyScale(input.tenantId);
    const zeroResult = {
      loyaltyPointsClawedBack: "0.0000",
      refundDeductionAmount: roundMoney("0", currencyScale),
    };

    if (input.invoiceSourceType !== "LIVE_SALE") {
      return zeroResult;
    }

    const initialAccount = await this.loyaltyRepo.lockAccountIfExists(
      input.tenantId,
      input.customerId,
    );
    if (!initialAccount) {
      return zeroResult;
    }

    const now = new Date();
    const { account: postExpiryAccount } = await this.expireDueLotsForAccountInCurrentTx({
      tenantId: input.tenantId,
      account: initialAccount,
      asOf: now,
      actorId: input.actorId,
    });

    const { allocationIds } = await this.loyaltyRepo.findInvoiceLoyaltyContext(
      input.tenantId,
      input.invoiceId,
    );
    const program = await this.loyaltyRepo.findActiveProgram(input.tenantId);

    if (allocationIds.length === 0) {
      return zeroResult;
    }

    const earnTxs = await this.loyaltyRepo.findTransactionsByReference({
      tenantId: input.tenantId,
      referenceType: "PAYMENT_ALLOCATION",
      referenceIds: allocationIds,
      txType: "EARN",
    });
    const priorReturnReverses = await this.loyaltyRepo.findTransactionsByReference({
      tenantId: input.tenantId,
      referenceType: "SALES_RETURN_INVOICE",
      referenceIds: [input.invoiceId],
      txType: "REVERSE",
    });

    const totalEarnedOnInvoice = earnTxs.reduce(
      (acc, t) => addMoney(acc, t.pointsDelta, 4),
      "0.0000",
    );
    const alreadyReversedOnInvoice = priorReturnReverses.reduce(
      (acc, t) => addMoney(acc, subtractMoney("0", t.pointsDelta, 4), 4),
      "0.0000",
    );

    const clawback = calculateProportionalClawback({
      invoiceGrandTotal: input.invoiceGrandTotal,
      returnTotalAmount: input.returnTotalAmount,
      totalEarnedOnInvoice,
      alreadyReversedOnInvoice,
      currentBalance: postExpiryAccount.currentBalance,
      allowNegativeClawback: program?.allowNegativeClawback ?? false,
      pointsCurrencyRatio: program?.pointsCurrencyRatio ?? "1.0000",
      maxDeductibleRefund: input.maxDeductibleRefund,
      currencyScale,
    });

    if (compareDecimal(clawback.loyaltyPointsClawedBack, "0") > 0) {
      const openLots = await this.loyaltyRepo.lockOpenLotsForAccount(
        input.tenantId,
        postExpiryAccount.id,
      );
      const fifo = allocateFifoPointLots(openLots, clawback.loyaltyPointsClawedBack, now);
      for (const step of fifo.consumedLots) {
        await this.loyaltyRepo.updateLotRemainingPoints(
          input.tenantId,
          step.lotId,
          step.nextRemainingPoints,
        );
      }

      const nextBalance = subtractMoney(
        postExpiryAccount.currentBalance,
        clawback.loyaltyPointsClawedBack,
        4,
      );
      await this.loyaltyRepo.updateAccountBalances({
        tenantId: input.tenantId,
        accountId: postExpiryAccount.id,
        currentBalance: nextBalance,
        lifetimeEarned: postExpiryAccount.lifetimeEarned,
        lifetimeRedeemed: postExpiryAccount.lifetimeRedeemed,
      });

      await this.loyaltyRepo.appendTransaction({
        id: uuidv7(),
        tenantId: input.tenantId,
        accountId: postExpiryAccount.id,
        customerId: input.customerId,
        txType: "REVERSE",
        pointsDelta: subtractMoney("0", clawback.loyaltyPointsClawedBack, 4),
        balanceAfter: nextBalance,
        referenceType: "SALES_RETURN_INVOICE",
        referenceId: input.invoiceId,
        notes: `Proportional clawback on sales return ${input.salesReturnId}.`,
        idempotencyKey: `return-clawback:${input.salesReturnId}`,
        createdById: input.actorId,
      });
    }

    return {
      loyaltyPointsClawedBack: clawback.loyaltyPointsClawedBack,
      refundDeductionAmount: clawback.refundDeductionAmount,
    };
  }
}
