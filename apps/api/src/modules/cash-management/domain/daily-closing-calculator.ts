import {
  addMoney,
  compareDecimal,
  roundMoney,
  subtractMoney,
  sumMoney,
} from "@retail-erp/shared-utils";
import {
  calculateExpectedCash,
  type CashierSessionReviewDecisionValue,
  type CashMovementTypeValue,
  MOVEMENT_DIRECTION,
} from "./cash-calculator.js";

export type DailyClosingStatusValue = "OPEN" | "CONFIRMED" | "REOPENED";
export type DailyClosingManagerReviewStatusValue =
  "NO_SESSIONS" | "ALL_APPROVED" | "PENDING_REVIEW" | "PENDING_VARIANCE_REVIEW" | "REJECTED";

export interface DailyClosingPaymentMethodTotal {
  readonly paymentMethod: string;
  readonly count: number;
  readonly totalAmount: string;
}

export interface DailyClosingSessionInput {
  readonly id: string;
  readonly sessionNumber: string;
  readonly cashDrawerId: string;
  readonly cashDrawerCode: string;
  readonly cashDrawerName: string;
  readonly cashierUserId: string;
  readonly cashierName: string;
  readonly status: "OPEN" | "CLOSED" | "REVIEWED" | "REJECTED";
  readonly reviewDecision?: CashierSessionReviewDecisionValue | null;
  readonly reviewedById?: string | null;
  readonly reviewedByName?: string | null;
  readonly reviewedAt?: Date | null;
  readonly reviewNotes?: string | null;
  readonly openedAt: Date;
  readonly closedAt: Date | null;
  readonly closeReason: "HANDOVER" | "END_OF_DAY" | null;
  readonly openingFloat: string;
  readonly openingNote?: string | null;
  readonly closingNote?: string | null;
  readonly designatedNextFloat?: string | null;
  readonly floatOverrideReason?: string | null;
  readonly handoverFromSessionId: string | null;
  readonly handoverExpectedAmount?: string | null;
  readonly handoverDifference: string | null;
  readonly handoverNote?: string | null;
  readonly handoverAcknowledgedByOutgoingAt?: Date | null;
  readonly handoverAcknowledgedByIncomingAt?: Date | null;
  readonly expectedClosingCash: string | null;
  readonly actualClosingCash: string | null;
  readonly cashVariance: string | null;
  readonly varianceReason: string | null;
  readonly salesCount: number;
  readonly salesTotal: string;
  readonly paymentsByMethod: readonly DailyClosingPaymentMethodTotal[];
  readonly movements: ReadonlyArray<{
    readonly movementType: CashMovementTypeValue;
    readonly amount: string;
  }>;
}

export interface DailyClosingCashierSummary {
  readonly cashierUserId: string;
  readonly cashierName: string;
  readonly sessionCount: number;
  readonly openSessionCount: number;
  readonly sessionNumbers: readonly string[];
  readonly salesCount: number;
  readonly salesTotal: string;
  readonly cashSales: string;
  readonly mmqrSales: string;
  readonly kpaySales: string;
  readonly otherPayments: string;
  readonly openingFloatTotal: string;
  readonly cashInTotal: string;
  readonly cashOutTotal: string;
  readonly cashDropsTotal: string;
  readonly expectedClosingCash: string;
  readonly actualClosingCash: string | null;
  readonly cashVariance: string | null;
  readonly handoverDifferenceTotal: string;
}

export interface DailyCashReconciliationResult {
  readonly sessionCount: number;
  readonly openSessionCount: number;
  readonly closedSessionCount: number;
  readonly reviewedSessionCount: number;
  readonly rejectedSessionCount: number;
  readonly unapprovedVarianceSessionCount: number;
  readonly unreviewedSessionCount: number;
  readonly managerReviewStatus: DailyClosingManagerReviewStatusValue;
  readonly openingCashTotal: string;
  readonly drawerCashInTotal: string;
  readonly drawerCashOutTotal: string;
  readonly cashDropsTotal: string;
  readonly otherCashInTotal: string;
  readonly expectedClosingCash: string;
  readonly actualClosingCash: string | null;
  readonly cashVariance: string | null;
  readonly cashierSummaries: readonly DailyClosingCashierSummary[];
}

const NON_CASH_RECONCILIATION_METHODS = new Set(["MMQR", "KPAY", "BANK_TRANSFER", "CARD", "OTHER"]);

/**
 * Reconciles a branch's physical cash across all cashier sessions on a business date
 * without double-counting mid-day drawer handovers.
 */
export function calculateDailyCashReconciliation(
  sessions: readonly DailyClosingSessionInput[],
  currencyScale = 2,
): DailyCashReconciliationResult {
  const zero = roundMoney("0", currencyScale);
  if (sessions.length === 0) {
    return {
      sessionCount: 0,
      openSessionCount: 0,
      closedSessionCount: 0,
      reviewedSessionCount: 0,
      rejectedSessionCount: 0,
      unapprovedVarianceSessionCount: 0,
      unreviewedSessionCount: 0,
      managerReviewStatus: "NO_SESSIONS",
      openingCashTotal: zero,
      drawerCashInTotal: zero,
      drawerCashOutTotal: zero,
      cashDropsTotal: zero,
      otherCashInTotal: zero,
      expectedClosingCash: zero,
      actualClosingCash: zero,
      cashVariance: zero,
      cashierSummaries: [],
    };
  }

  const daySessionIds = new Set(sessions.map((s) => s.id));
  const handedOverToNextIds = new Set<string>();
  for (const s of sessions) {
    if (s.handoverFromSessionId && daySessionIds.has(s.handoverFromSessionId)) {
      handedOverToNextIds.add(s.handoverFromSessionId);
    }
  }

  let openSessionCount = 0;
  let closedSessionCount = 0;
  let reviewedSessionCount = 0;
  let rejectedSessionCount = 0;
  let unapprovedVarianceSessionCount = 0;

  let openingCashTotal = zero;
  let drawerCashInTotal = zero;
  let drawerCashOutTotal = zero;
  let cashDropsTotal = zero;
  let otherCashInTotal = zero;
  let terminalActualTotal = zero;

  const byCashier = new Map<
    string,
    {
      cashierUserId: string;
      cashierName: string;
      sessionCount: number;
      openSessionCount: number;
      sessionNumbers: string[];
      salesCount: number;
      salesTotal: string;
      cashSales: string;
      mmqrSales: string;
      kpaySales: string;
      otherPayments: string;
      openingFloatTotal: string;
      cashInTotal: string;
      cashOutTotal: string;
      cashDropsTotal: string;
      expectedClosingCash: string;
      closedActualTotal: string;
      closedVarianceTotal: string;
      handoverDifferenceTotal: string;
    }
  >();

  for (const session of sessions) {
    const isRejected = session.status === "REJECTED" || session.reviewDecision === "REJECTED";
    if (session.status === "OPEN") {
      openSessionCount += 1;
    } else if (isRejected) {
      rejectedSessionCount += 1;
    } else if (session.status === "CLOSED") {
      closedSessionCount += 1;
    } else {
      reviewedSessionCount += 1;
    }

    const hasVariance =
      (session.cashVariance !== null && compareDecimal(session.cashVariance, "0") !== 0) ||
      (session.handoverDifference !== null &&
        compareDecimal(session.handoverDifference, "0") !== 0);
    if (!isRejected && session.status === "CLOSED" && hasVariance) {
      unapprovedVarianceSessionCount += 1;
    }

    const isInitialInChain =
      !session.handoverFromSessionId || !daySessionIds.has(session.handoverFromSessionId);
    if (isInitialInChain) {
      openingCashTotal = addMoney(openingCashTotal, session.openingFloat, currencyScale);
    }

    if (!handedOverToNextIds.has(session.id) && session.actualClosingCash !== null) {
      terminalActualTotal = addMoney(terminalActualTotal, session.actualClosingCash, currencyScale);
    }

    let sessionCashIn = zero;
    let sessionCashOut = zero;
    let sessionCashDrops = zero;

    for (const mov of session.movements) {
      const direction = MOVEMENT_DIRECTION[mov.movementType];
      if (direction === "IN") {
        drawerCashInTotal = addMoney(drawerCashInTotal, mov.amount, currencyScale);
        sessionCashIn = addMoney(sessionCashIn, mov.amount, currencyScale);
        if (mov.movementType === "OTHER_CASH_IN") {
          otherCashInTotal = addMoney(otherCashInTotal, mov.amount, currencyScale);
        }
      } else {
        drawerCashOutTotal = addMoney(drawerCashOutTotal, mov.amount, currencyScale);
        sessionCashOut = addMoney(sessionCashOut, mov.amount, currencyScale);
        if (mov.movementType === "CASH_DROP") {
          cashDropsTotal = addMoney(cashDropsTotal, mov.amount, currencyScale);
          sessionCashDrops = addMoney(sessionCashDrops, mov.amount, currencyScale);
        }
      }
    }

    const sessionExpectedCash =
      session.expectedClosingCash !== null && session.status !== "OPEN"
        ? roundMoney(session.expectedClosingCash, currencyScale)
        : calculateExpectedCash(session.openingFloat, session.movements, currencyScale);

    const existing = byCashier.get(session.cashierUserId) ?? {
      cashierUserId: session.cashierUserId,
      cashierName: session.cashierName,
      sessionCount: 0,
      openSessionCount: 0,
      sessionNumbers: [],
      salesCount: 0,
      salesTotal: zero,
      cashSales: zero,
      mmqrSales: zero,
      kpaySales: zero,
      otherPayments: zero,
      openingFloatTotal: zero,
      cashInTotal: zero,
      cashOutTotal: zero,
      cashDropsTotal: zero,
      expectedClosingCash: zero,
      closedActualTotal: zero,
      closedVarianceTotal: zero,
      handoverDifferenceTotal: zero,
    };

    existing.sessionCount += 1;
    if (session.status === "OPEN") {
      existing.openSessionCount += 1;
    }
    existing.sessionNumbers.push(session.sessionNumber);
    existing.salesCount += session.salesCount;
    existing.salesTotal = addMoney(existing.salesTotal, session.salesTotal, currencyScale);

    for (const pm of session.paymentsByMethod) {
      if (pm.paymentMethod === "CASH") {
        existing.cashSales = addMoney(existing.cashSales, pm.totalAmount, currencyScale);
      } else if (pm.paymentMethod === "MMQR") {
        existing.mmqrSales = addMoney(existing.mmqrSales, pm.totalAmount, currencyScale);
      } else if (pm.paymentMethod === "KPAY") {
        existing.kpaySales = addMoney(existing.kpaySales, pm.totalAmount, currencyScale);
      } else {
        existing.otherPayments = addMoney(existing.otherPayments, pm.totalAmount, currencyScale);
      }
    }

    existing.openingFloatTotal = addMoney(
      existing.openingFloatTotal,
      session.openingFloat,
      currencyScale,
    );
    existing.cashInTotal = addMoney(existing.cashInTotal, sessionCashIn, currencyScale);
    existing.cashOutTotal = addMoney(existing.cashOutTotal, sessionCashOut, currencyScale);
    existing.cashDropsTotal = addMoney(existing.cashDropsTotal, sessionCashDrops, currencyScale);
    existing.expectedClosingCash = addMoney(
      existing.expectedClosingCash,
      sessionExpectedCash,
      currencyScale,
    );
    if (session.actualClosingCash !== null) {
      existing.closedActualTotal = addMoney(
        existing.closedActualTotal,
        session.actualClosingCash,
        currencyScale,
      );
    }
    if (session.cashVariance !== null) {
      existing.closedVarianceTotal = addMoney(
        existing.closedVarianceTotal,
        session.cashVariance,
        currencyScale,
      );
    }
    if (session.handoverDifference !== null) {
      existing.handoverDifferenceTotal = addMoney(
        existing.handoverDifferenceTotal,
        session.handoverDifference,
        currencyScale,
      );
    }

    byCashier.set(session.cashierUserId, existing);
  }

  const expectedClosingCash = subtractMoney(
    addMoney(openingCashTotal, drawerCashInTotal, currencyScale),
    drawerCashOutTotal,
    currencyScale,
  );

  const actualClosingCash = openSessionCount === 0 ? terminalActualTotal : null;
  const cashVariance =
    actualClosingCash !== null
      ? subtractMoney(actualClosingCash, expectedClosingCash, currencyScale)
      : null;

  const cashierSummaries: DailyClosingCashierSummary[] = [...byCashier.values()]
    .sort((a, b) => a.cashierName.localeCompare(b.cashierName))
    .map((entry) => ({
      cashierUserId: entry.cashierUserId,
      cashierName: entry.cashierName,
      sessionCount: entry.sessionCount,
      openSessionCount: entry.openSessionCount,
      sessionNumbers: entry.sessionNumbers,
      salesCount: entry.salesCount,
      salesTotal: entry.salesTotal,
      cashSales: entry.cashSales,
      mmqrSales: entry.mmqrSales,
      kpaySales: entry.kpaySales,
      otherPayments: entry.otherPayments,
      openingFloatTotal: entry.openingFloatTotal,
      cashInTotal: entry.cashInTotal,
      cashOutTotal: entry.cashOutTotal,
      cashDropsTotal: entry.cashDropsTotal,
      expectedClosingCash: entry.expectedClosingCash,
      actualClosingCash: entry.openSessionCount === 0 ? entry.closedActualTotal : null,
      cashVariance: entry.openSessionCount === 0 ? entry.closedVarianceTotal : null,
      handoverDifferenceTotal: entry.handoverDifferenceTotal,
    }));

  const managerReviewStatus: DailyClosingManagerReviewStatusValue =
    sessions.length === 0
      ? "NO_SESSIONS"
      : rejectedSessionCount > 0
        ? "REJECTED"
        : unapprovedVarianceSessionCount > 0
          ? "PENDING_VARIANCE_REVIEW"
          : closedSessionCount > 0 || openSessionCount > 0
            ? "PENDING_REVIEW"
            : "ALL_APPROVED";

  return {
    sessionCount: sessions.length,
    openSessionCount,
    closedSessionCount,
    reviewedSessionCount,
    rejectedSessionCount,
    unapprovedVarianceSessionCount,
    unreviewedSessionCount: closedSessionCount + rejectedSessionCount,
    managerReviewStatus,
    openingCashTotal,
    drawerCashInTotal,
    drawerCashOutTotal,
    cashDropsTotal,
    otherCashInTotal,
    expectedClosingCash,
    actualClosingCash,
    cashVariance,
    cashierSummaries,
  };
}

export function buildNonCashReconciliation(
  checkoutMethods: readonly DailyClosingPaymentMethodTotal[],
  collectionMethods: readonly DailyClosingPaymentMethodTotal[],
  currencyScale = 2,
): readonly DailyClosingPaymentMethodTotal[] {
  const grouped = new Map<string, { count: number; amounts: string[] }>();

  for (const list of [checkoutMethods, collectionMethods]) {
    for (const row of list) {
      if (!NON_CASH_RECONCILIATION_METHODS.has(row.paymentMethod)) {
        continue;
      }
      const existing = grouped.get(row.paymentMethod) ?? { count: 0, amounts: [] };
      existing.count += row.count;
      existing.amounts.push(row.totalAmount);
      grouped.set(row.paymentMethod, existing);
    }
  }

  return [...grouped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([paymentMethod, data]) => ({
      paymentMethod,
      count: data.count,
      totalAmount: sumMoney(data.amounts, currencyScale),
    }));
}
