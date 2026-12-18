import { roundMoney, toDecimal } from "@retail-erp/shared-utils";

export type BillingCycleValue = "MONTHLY" | "ANNUAL";
export type SubscriptionInvoiceStatusValue =
  "OPEN" | "PENDING_VERIFICATION" | "PAID" | "OVERDUE" | "VOID";
export type SubscriptionPaymentMethodValue =
  "KBZPAY" | "WAVEPAY" | "MMQR" | "BANK_TRANSFER" | "CASH" | "OTHER";
export type SubscriptionPaymentStatusValue = "SUBMITTED" | "CONFIRMED" | "REJECTED";
export type SubscriptionWarningLevel = "NONE" | "EXPIRING_SOON" | "PAST_DUE" | "SUSPENDED";
export type LifecycleTransitionAction = "NO_CHANGE" | "MARK_PAST_DUE" | "SUSPEND";

export const DEFAULT_TRIAL_DAYS = 14;
export const DEFAULT_GRACE_PERIOD_DAYS = 7;
export const DEFAULT_INVOICE_DUE_DAYS = 7;
export const EXPIRING_SOON_WINDOW_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function addUtcDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * MS_PER_DAY);
}

export function addBillingCycle(base: Date, cycle: BillingCycleValue): Date {
  const next = new Date(base.getTime());
  if (cycle === "ANNUAL") {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
    return next;
  }
  const startDay = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
  ).getUTCDate();
  next.setUTCDate(Math.min(startDay, lastDayOfTargetMonth));
  return next;
}

export function computeDefaultSubscriptionEndsAt(
  startsAt: Date,
  status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED",
  billingCycle: BillingCycleValue,
  trialDays?: number,
): Date | null {
  if (status === "TRIAL") {
    const resolvedDays =
      trialDays !== undefined && Number.isInteger(trialDays) && trialDays >= 1
        ? trialDays
        : DEFAULT_TRIAL_DAYS;
    return addUtcDays(startsAt, resolvedDays);
  }
  if (status === "ACTIVE") {
    return addBillingCycle(startsAt, billingCycle);
  }
  return null;
}

export function resolvePlanCycleAmount(
  monthlyPrice: string,
  annualPrice: string | null | undefined,
  billingCycle: BillingCycleValue,
): string {
  if (billingCycle === "ANNUAL") {
    if (annualPrice !== null && annualPrice !== undefined && annualPrice.trim().length > 0) {
      return roundMoney(toDecimal(annualPrice), 2);
    }
    return roundMoney(toDecimal(monthlyPrice).times(12), 2);
  }
  return roundMoney(toDecimal(monthlyPrice), 2);
}

export interface EvaluatedSubscriptionNotice {
  readonly daysUntilExpiry: number | null;
  readonly graceDaysRemaining: number | null;
  readonly warningLevel: SubscriptionWarningLevel;
}

export function evaluateSubscriptionNotice(
  input: {
    readonly status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";
    readonly endsAt: Date | null;
    readonly gracePeriodDays: number;
    readonly pastDueSince: Date | null;
  },
  now: Date = new Date(),
): EvaluatedSubscriptionNotice {
  if (input.status === "SUSPENDED" || input.status === "CANCELLED") {
    return {
      daysUntilExpiry: input.endsAt
        ? Math.ceil((input.endsAt.getTime() - now.getTime()) / MS_PER_DAY)
        : null,
      graceDaysRemaining: 0,
      warningLevel: "SUSPENDED",
    };
  }

  const daysUntilExpiry =
    input.endsAt !== null ? Math.ceil((input.endsAt.getTime() - now.getTime()) / MS_PER_DAY) : null;

  if (input.status === "PAST_DUE") {
    const anchor = input.pastDueSince ?? input.endsAt;
    const graceDeadline = anchor ? addUtcDays(anchor, Math.max(0, input.gracePeriodDays)) : null;
    const graceDaysRemaining = graceDeadline
      ? Math.max(0, Math.ceil((graceDeadline.getTime() - now.getTime()) / MS_PER_DAY))
      : null;
    return {
      daysUntilExpiry,
      graceDaysRemaining,
      warningLevel: "PAST_DUE",
    };
  }

  // TRIAL or ACTIVE
  if (daysUntilExpiry !== null && daysUntilExpiry <= EXPIRING_SOON_WINDOW_DAYS) {
    return {
      daysUntilExpiry,
      graceDaysRemaining:
        daysUntilExpiry <= 0 ? Math.max(0, input.gracePeriodDays + daysUntilExpiry) : null,
      warningLevel: "EXPIRING_SOON",
    };
  }

  return {
    daysUntilExpiry,
    graceDaysRemaining: null,
    warningLevel: "NONE",
  };
}

export function determineLifecycleTransition(
  input: {
    readonly status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";
    readonly endsAt: Date | null;
    readonly gracePeriodDays: number;
    readonly pastDueSince: Date | null;
  },
  now: Date = new Date(),
): LifecycleTransitionAction {
  const safeGraceDays = Math.max(0, input.gracePeriodDays);

  if (input.status === "TRIAL" || input.status === "ACTIVE") {
    if (!input.endsAt || input.endsAt.getTime() > now.getTime()) {
      return "NO_CHANGE";
    }
    const graceDeadline = addUtcDays(input.endsAt, safeGraceDays);
    if (safeGraceDays === 0 || graceDeadline.getTime() <= now.getTime()) {
      return "SUSPEND";
    }
    return "MARK_PAST_DUE";
  }

  if (input.status === "PAST_DUE") {
    const anchor = input.pastDueSince ?? input.endsAt;
    if (!anchor) {
      return "NO_CHANGE";
    }
    const graceDeadline = addUtcDays(anchor, safeGraceDays);
    if (graceDeadline.getTime() <= now.getTime()) {
      return "SUSPEND";
    }
    return "NO_CHANGE";
  }

  return "NO_CHANGE";
}

export interface PlanLimitsInput {
  readonly maxUsers: number;
  readonly maxBranches: number;
}

export interface PlanUsageInput {
  readonly usersInUse: number;
  readonly activeBranches: number;
  readonly businessDbReachable: boolean;
}

export type PlanFitViolation =
  | { readonly code: "USERS_EXCEED_LIMIT"; readonly used: number; readonly limit: number }
  | { readonly code: "BRANCHES_EXCEED_LIMIT"; readonly used: number; readonly limit: number }
  | { readonly code: "BRANCH_USAGE_UNVERIFIABLE" };

/**
 * Decides whether a shop's current usage fits a target plan's limits.
 * Branch usage lives in the Business DB; when it cannot be read and the target plan
 * lowers the branch limit, the check fails closed instead of guessing.
 */
export function evaluatePlanFit(
  target: PlanLimitsInput,
  current: PlanLimitsInput | null,
  usage: PlanUsageInput,
): readonly PlanFitViolation[] {
  const violations: PlanFitViolation[] = [];
  if (usage.usersInUse > target.maxUsers) {
    violations.push({
      code: "USERS_EXCEED_LIMIT",
      used: usage.usersInUse,
      limit: target.maxUsers,
    });
  }
  const lowersBranchLimit = current === null || target.maxBranches < current.maxBranches;
  if (usage.businessDbReachable) {
    if (usage.activeBranches > target.maxBranches) {
      violations.push({
        code: "BRANCHES_EXCEED_LIMIT",
        used: usage.activeBranches,
        limit: target.maxBranches,
      });
    }
  } else if (lowersBranchLimit) {
    violations.push({ code: "BRANCH_USAGE_UNVERIFIABLE" });
  }
  return violations;
}

export interface PlatformPaymentInstructions {
  readonly kbzPayPhone: string | null;
  readonly kbzPayName: string | null;
  readonly wavePayPhone: string | null;
  readonly wavePayName: string | null;
  readonly bankName: string | null;
  readonly bankAccountNumber: string | null;
  readonly bankAccountName: string | null;
  readonly supportPhone: string | null;
  readonly note: string | null;
}

export function resolvePlatformPaymentInstructions(
  env: NodeJS.ProcessEnv = process.env,
): PlatformPaymentInstructions {
  const read = (key: string): string | null => {
    const v = env[key]?.trim();
    return v && v.length > 0 ? v : null;
  };
  return {
    kbzPayPhone: read("PLATFORM_BILLING_KBZPAY_PHONE"),
    kbzPayName: read("PLATFORM_BILLING_KBZPAY_NAME"),
    wavePayPhone: read("PLATFORM_BILLING_WAVEPAY_PHONE"),
    wavePayName: read("PLATFORM_BILLING_WAVEPAY_NAME"),
    bankName: read("PLATFORM_BILLING_BANK_NAME"),
    bankAccountNumber: read("PLATFORM_BILLING_BANK_ACCOUNT"),
    bankAccountName: read("PLATFORM_BILLING_BANK_ACCOUNT_NAME"),
    supportPhone: read("PLATFORM_BILLING_SUPPORT_PHONE"),
    note: read("PLATFORM_BILLING_NOTE"),
  };
}
