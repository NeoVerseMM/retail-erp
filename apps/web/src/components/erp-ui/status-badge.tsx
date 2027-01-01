"use client";

import { createElement, type HTMLAttributes, type ReactNode } from "react";
import enMessages from "@/i18n/en.json";
import { localizeStatus, myanmarScriptClassName } from "@/i18n/helpers";
import { useOptionalLocale } from "@/i18n/i18n-provider";
import { useOptionalPaymentMethodCustomLabel } from "@/features/settings/payment-methods-context";
import { cn } from "@/lib/utils";
import type { AppLocale } from "@/providers/preferences-helpers";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral" | "loyalty";
export type StatusBadgeSize = "sm" | "md";
export type StatusIconKind = "check" | "alert" | "x" | "info" | "clock" | "minus" | "file";

export interface StatusRegistryEntry {
  readonly tone: StatusTone;
  readonly icon?: StatusIconKind;
}

const DEFAULT_TONE_ICON: Record<StatusTone, StatusIconKind> = {
  success: "check",
  warning: "alert",
  danger: "x",
  info: "info",
  neutral: "clock",
  loyalty: "check",
};

export const STATUS_REGISTRY: Readonly<Record<string, StatusRegistryEntry>> = {
  // Generic semantic aliases
  SUCCESS: { tone: "success", icon: "check" },
  INFO: { tone: "info", icon: "info" },
  WARNING: { tone: "warning", icon: "alert" },
  DANGER: { tone: "danger", icon: "x" },
  NEUTRAL: { tone: "neutral", icon: "clock" },

  // Positive / completed / settled / active states
  ACTIVE: { tone: "success", icon: "check" },
  ADJUSTED: { tone: "success", icon: "check" },
  ALL_APPROVED: { tone: "success", icon: "check" },
  ANNUAL: { tone: "success", icon: "check" },
  APPROVED: { tone: "success", icon: "check" },
  BALANCED: { tone: "success", icon: "check" },
  BONUS: { tone: "success", icon: "check" },
  CASH: { tone: "success", icon: "check" },
  CASH_SALE: { tone: "success", icon: "check" },
  COMMITTED: { tone: "success", icon: "check" },
  COMPLETED: { tone: "success", icon: "check" },
  CONFIRMED: { tone: "success", icon: "check" },
  CUSTOMER_COLLECTION: { tone: "success", icon: "check" },
  CUSTOMER_PAYMENT: { tone: "success", icon: "check" },
  EARN: { tone: "success", icon: "check" },
  EARN_ON_PAID: { tone: "success", icon: "check" },
  FINALIZED: { tone: "success", icon: "check" },
  IN: { tone: "success", icon: "check" },
  LIVE_SALE: { tone: "success", icon: "check" },
  MATCHED: { tone: "success", icon: "check" },
  PAID: { tone: "success", icon: "check" },
  PAYMENT: { tone: "success", icon: "check" },
  PAYMENT_ALLOCATION: { tone: "success", icon: "check" },
  POSTED: { tone: "success", icon: "check" },
  PURCHASE_IN: { tone: "success", icon: "check" },
  READY_TO_ORDER: { tone: "success", icon: "check" },
  RECEIVED: { tone: "success", icon: "check" },
  RECONCILED: { tone: "success", icon: "check" },
  RESOLVED: { tone: "success", icon: "check" },
  REVENUE: { tone: "success", icon: "check" },
  REVIEWED: { tone: "success", icon: "check" },
  SETTLED: { tone: "success", icon: "check" },
  VERIFIED: { tone: "success", icon: "check" },

  // Informational / in-flight / document / workspace / payment channel states
  ADJUST: { tone: "info", icon: "info" },
  ADJUSTMENT: { tone: "info", icon: "info" },
  ASSET: { tone: "info", icon: "file" },
  BANK_TRANSFER: { tone: "info", icon: "info" },
  CARD: { tone: "info", icon: "info" },
  CASH_MOVEMENT: { tone: "info", icon: "info" },
  CASH_VARIANCE: { tone: "warning", icon: "alert" },
  CATEGORY: { tone: "info", icon: "file" },
  CLOSING: { tone: "info", icon: "file" },
  COUNTED: { tone: "info", icon: "info" },
  COVERED_BY_OPEN_PO: { tone: "info", icon: "clock" },
  CREDIT_NOTE: { tone: "info", icon: "file" },
  CREDIT_NOTE_APPLIED: { tone: "info", icon: "file" },
  CUSTOMERS: { tone: "info", icon: "file" },
  CYCLE: { tone: "info", icon: "file" },
  DUE_30: { tone: "info", icon: "clock" },
  EQUITY: { tone: "loyalty", icon: "file" },
  EXPENSE: { tone: "warning", icon: "file" },
  GOODS_RECEIPT: { tone: "info", icon: "file" },
  HANDOVER: { tone: "info", icon: "info" },
  HISTORICAL_INVOICE: { tone: "info", icon: "file" },
  IN_PROGRESS: { tone: "info", icon: "clock" },
  INVITED: { tone: "info", icon: "clock" },
  INVOICE: { tone: "info", icon: "file" },
  KBZPAY: { tone: "info", icon: "info" },
  KPAY: { tone: "info", icon: "info" },
  LIABILITY: { tone: "warning", icon: "file" },
  LIVE: { tone: "info", icon: "info" },
  LOYALTY: { tone: "info", icon: "info" },
  MANUAL: { tone: "neutral", icon: "file" },
  MANUAL_ADJUSTMENT: { tone: "info", icon: "info" },
  MIGRATED: { tone: "info", icon: "file" },
  MIGRATED_PAYMENT: { tone: "info", icon: "file" },
  MMQR: { tone: "info", icon: "info" },
  MONTHLY: { tone: "info", icon: "clock" },
  OPEN: { tone: "info", icon: "info" },
  OPENING: { tone: "info", icon: "file" },
  OPENING_BALANCE: { tone: "info", icon: "file" },
  OPENING_STOCK: { tone: "info", icon: "file" },
  ORDERED: { tone: "info", icon: "file" },
  OTHER_CASH_IN: { tone: "info", icon: "info" },
  POS_PIN: { tone: "info", icon: "info" },
  PREVIEWED: { tone: "info", icon: "file" },
  PRODUCTS: { tone: "info", icon: "file" },
  PROVISIONING: { tone: "info", icon: "clock" },
  PURCHASE: { tone: "info", icon: "file" },
  REDEEM: { tone: "info", icon: "info" },
  REDEEM_VALUE: { tone: "info", icon: "info" },
  RETURN_IN: { tone: "info", icon: "info" },
  SPOT: { tone: "info", icon: "file" },
  STOCK_ADJUSTMENT: { tone: "info", icon: "info" },
  SUPPLIER_INVOICE: { tone: "info", icon: "file" },
  TRANSFER_IN: { tone: "info", icon: "info" },
  TRIAL: { tone: "info", icon: "clock" },
  UAT: { tone: "info", icon: "info" },
  UNDER_BILLED: { tone: "info", icon: "info" },
  WAVEPAY: { tone: "info", icon: "info" },

  // Warning / pending / attention-required / partial states
  AWAITING_APPROVAL: { tone: "warning", icon: "clock" },
  CASH_DROP: { tone: "warning", icon: "alert" },
  CASH_EXPENSE: { tone: "warning", icon: "alert" },
  CLOSED: { tone: "warning", icon: "clock" },
  CLOSING_CORRECTION: { tone: "warning", icon: "alert" },
  COUNT_CORRECTION: { tone: "warning", icon: "alert" },
  DEMO: { tone: "warning", icon: "alert" },
  DUE_7: { tone: "warning", icon: "clock" },
  EXPIRE: { tone: "warning", icon: "clock" },
  EXPIRY_SWEEP: { tone: "warning", icon: "clock" },
  LATE_OFFLINE_SYNC: { tone: "warning", icon: "clock" },
  LOW_STOCK: { tone: "warning", icon: "alert" },
  MISSING_SUPPLIER: { tone: "warning", icon: "alert" },
  OUT: { tone: "warning", icon: "alert" },
  PARKED: { tone: "warning", icon: "clock" },
  PARTIAL: { tone: "warning", icon: "alert" },
  PARTIALLY_PAID: { tone: "warning", icon: "alert" },
  PARTIALLY_RECEIVED: { tone: "warning", icon: "alert" },
  PENDING: { tone: "warning", icon: "clock" },
  PENDING_APPROVAL: { tone: "warning", icon: "clock" },
  PENDING_REVIEW: { tone: "warning", icon: "clock" },
  PENDING_VARIANCE_REVIEW: { tone: "warning", icon: "alert" },
  PENDING_VERIFICATION: { tone: "warning", icon: "clock" },
  PURCHASE_PAYMENT: { tone: "warning", icon: "alert" },
  REOPENED: { tone: "warning", icon: "alert" },
  SALE_OUT: { tone: "warning", icon: "alert" },
  SALES_RETURN: { tone: "warning", icon: "alert" },
  SALES_RETURN_CREDIT: { tone: "warning", icon: "alert" },
  SALES_RETURN_INVOICE: { tone: "warning", icon: "alert" },
  SUBMITTED: { tone: "warning", icon: "clock" },
  SUPPLIER_PAYMENT: { tone: "warning", icon: "alert" },
  TRANSFER_OUT: { tone: "warning", icon: "alert" },
  UNPAID: { tone: "warning", icon: "clock" },
  VARIANCE_WITHIN_TOLERANCE: { tone: "warning", icon: "alert" },

  // Danger / failure / reversal / blocked / overdue states
  CANCELLED: { tone: "danger", icon: "x" },
  CASH_PAYMENT_REVERSAL: { tone: "danger", icon: "x" },
  CASH_REFUND: { tone: "danger", icon: "x" },
  CUSTOMER_PAYMENT_REVERSAL: { tone: "danger", icon: "x" },
  DAMAGE: { tone: "danger", icon: "alert" },
  DELETED: { tone: "danger", icon: "x" },
  EXPENSE_VOID: { tone: "danger", icon: "x" },
  FAILED: { tone: "danger", icon: "x" },
  INVOICE_VOID: { tone: "danger", icon: "x" },
  OUT_OF_STOCK: { tone: "danger", icon: "x" },
  OVERDUE: { tone: "danger", icon: "x" },
  OVERSOLD_OFFLINE: { tone: "danger", icon: "alert" },
  PAST_DUE: { tone: "danger", icon: "x" },
  PAYMENT_REVERSAL: { tone: "danger", icon: "x" },
  PURCHASE_RETURN: { tone: "danger", icon: "x" },
  RECOUNT_REQUIRED: { tone: "danger", icon: "alert" },
  REJECTED: { tone: "danger", icon: "x" },
  RETURNED: { tone: "danger", icon: "x" },
  REVERSE: { tone: "danger", icon: "x" },
  REVERSAL: { tone: "danger", icon: "x" },
  REVERSED: { tone: "danger", icon: "x" },
  REVOKED: { tone: "danger", icon: "x" },
  SHRINKAGE: { tone: "danger", icon: "alert" },
  SUSPENDED: { tone: "danger", icon: "x" },
  UNBALANCED: { tone: "danger", icon: "x" },
  VARIANCE_EXCEEDED: { tone: "danger", icon: "alert" },
  VOID: { tone: "danger", icon: "x" },
  VOIDED: { tone: "danger", icon: "x" },

  // Neutral / draft / inactive / archived / historical states
  ARCHIVED: { tone: "neutral", icon: "minus" },
  BLIND_COUNT: { tone: "neutral", icon: "minus" },
  DRAFT: { tone: "neutral", icon: "file" },
  DUE_60: { tone: "neutral", icon: "clock" },
  END_OF_DAY: { tone: "neutral", icon: "clock" },
  FULL: { tone: "neutral", icon: "file" },
  FUTURE: { tone: "neutral", icon: "clock" },
  HISTORICAL_IMPORT: { tone: "neutral", icon: "file" },
  HISTORICAL_INVOICES: { tone: "neutral", icon: "file" },
  HISTORICAL_MANUAL: { tone: "neutral", icon: "file" },
  INACTIVE: { tone: "neutral", icon: "minus" },
  NO_DUE_DATE: { tone: "neutral", icon: "minus" },
  NO_GRN: { tone: "neutral", icon: "clock" },
  NO_SESSIONS: { tone: "neutral", icon: "minus" },
  NOT_CLOSED: { tone: "neutral", icon: "minus" },
  OTHER: { tone: "neutral", icon: "info" },
  READ_ONLY: { tone: "neutral", icon: "minus" },
  SKIPPED: { tone: "neutral", icon: "minus" },
};

/**
 * Option A2 (Neutral-First Precision):
 * Neutral pill surface + subtle hairline + crisp primary ink, while the Apple-style
 * solid filled micro-glyph carries the unmistakable semantic tone color.
 */
const BADGE_SURFACE_CLASS =
  "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)]";

const TONE_ICON_CLASSES: Record<StatusTone, string> = {
  success: "text-[var(--icon-signal-success)]",
  warning: "text-[var(--icon-signal-warning)]",
  danger: "text-[var(--icon-signal-danger)]",
  info: "text-[var(--icon-signal-info)]",
  neutral: "text-[var(--text-muted)]",
  loyalty: "text-[var(--icon-signal-purple)]",
};

const SIZE_CLASSES: Record<StatusBadgeSize, string> = {
  sm: "erp-type-label gap-1 px-1.5 py-0.5 font-medium",
  md: "erp-type-navigation-label gap-1.5 px-2 py-0.5 font-medium",
};

const ICON_SIZE_CLASSES: Record<StatusBadgeSize, string> = {
  sm: "size-3 shrink-0",
  md: "size-3.5 shrink-0",
};

const CUSTOM_ICON_SIZE_CLASSES: Record<StatusBadgeSize, string> = {
  sm: "[&>svg]:size-3 [&>svg]:shrink-0",
  md: "[&>svg]:size-3.5 [&>svg]:shrink-0",
};

const STATUS_MICRO_GLYPH_PATHS: Record<StatusIconKind, string> = {
  check:
    "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm3.28 5.28a.75.75 0 0 0-1.06-1.06L7 8.94 5.78 7.72a.75.75 0 0 0-1.06 1.06l1.75 1.75a.75.75 0 0 0 1.06 0l3.75-3.75Z",
  info: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm0 2.9a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7Zm-.75 3.1a.75.75 0 0 1 1.5 0v3.25a.75.75 0 0 1-1.5 0V7.5Z",
  alert:
    "M6.7 2.65c.58-1 2.02-1 2.6 0l5.02 8.7c.58 1-.14 2.25-1.3 2.25H2.98c-1.16 0-1.88-1.25-1.3-2.25l5.02-8.7ZM8 5.25a.75.75 0 0 1 .75.75v2.75a.75.75 0 0 1-1.5 0V6A.75.75 0 0 1 8 5.25Zm0 6.5a.85.85 0 1 0 0-1.7.85.85 0 0 0 0 1.7Z",
  clock:
    "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm.75 3.25a.75.75 0 0 0-1.5 0V8c0 .27.14.52.38.65l2.25 1.3a.75.75 0 1 0 .75-1.3L8.75 7.57V4.75Z",
  x: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm2.78 4.78a.75.75 0 0 0-1.06-1.06L8 6.94 6.28 5.22a.75.75 0 0 0-1.06 1.06L6.94 8 5.22 9.72a.75.75 0 1 0 1.06 1.06L8 9.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L9.06 8l1.72-1.72Z",
  minus:
    "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM5.25 7.25a.75.75 0 0 0 0 1.5h5.5a.75.75 0 0 0 0-1.5h-5.5Z",
  file: "M4.25 1.75A1.25 1.25 0 0 0 3 3v10c0 .69.56 1.25 1.25 1.25h7.5c.69 0 1.25-.56 1.25-1.25V5.81a1.25 1.25 0 0 0-.37-.88L9.82 2.12a1.25 1.25 0 0 0-.88-.37H4.25Zm1.5 5.5a.65.65 0 0 0 0 1.3h4.5a.65.65 0 0 0 0-1.3h-4.5Zm0 2.75a.65.65 0 0 0 0 1.3h3a.65.65 0 0 0 0-1.3h-3Z",
};

/**
 * Apple SF Symbols-inspired solid filled 16x16 micro-glyph using even-odd cutout paths
 * so inner symbols remain razor-sharp and background-agnostic across Light, True Dark,
 * High Contrast, Forced Colors, and Print modes.
 */
export function StatusMicroIcon({
  kind,
  className,
}: {
  readonly kind: StatusIconKind;
  readonly className?: string;
}) {
  return createElement(
    "svg",
    {
      viewBox: "0 0 16 16",
      fill: "currentColor",
      "aria-hidden": true,
      "data-status-glyph": kind,
      className,
    },
    createElement("path", {
      fillRule: "evenodd",
      clipRule: "evenodd",
      d: STATUS_MICRO_GLYPH_PATHS[kind],
    }),
  );
}

/**
 * Converts raw enum identifiers (e.g. `CUSTOM_WORKFLOW_STATE`, `UNKNOWN_CODE`)
 * into readable Title Case so raw backend enums never leak into the UI.
 */
export function formatStatusFallbackLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }
  const isEnumLike =
    trimmed.includes("_") || (trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed));
  if (!isEnumLike) {
    return trimmed;
  }
  return trimmed
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export interface ResolvedStatusBadge {
  readonly tone: StatusTone;
  readonly iconKind: StatusIconKind;
  readonly label: string;
}

export function resolveStatusBadge({
  status,
  label,
  tone,
  locale,
}: {
  readonly status?: string;
  readonly label?: string;
  readonly tone?: StatusTone;
  readonly locale: AppLocale;
}): ResolvedStatusBadge {
  const rawStatus = status ?? "";
  const normalized = rawStatus.trim().toUpperCase();
  const entry = normalized ? STATUS_REGISTRY[normalized] : undefined;
  const resolvedTone: StatusTone = tone ?? entry?.tone ?? "neutral";
  const toneOverridden = tone !== undefined && entry !== undefined && tone !== entry.tone;
  const iconKind: StatusIconKind = toneOverridden
    ? DEFAULT_TONE_ICON[resolvedTone]
    : (entry?.icon ?? DEFAULT_TONE_ICON[resolvedTone]);

  let resolvedLabel: string;
  if (label !== undefined) {
    resolvedLabel = label;
  } else if (!normalized) {
    resolvedLabel = "";
  } else if (Object.prototype.hasOwnProperty.call(enMessages, `status.${normalized}`)) {
    resolvedLabel = localizeStatus(normalized, locale);
  } else {
    resolvedLabel = formatStatusFallbackLabel(rawStatus);
  }

  return {
    tone: resolvedTone,
    iconKind,
    label: resolvedLabel,
  };
}

function createStatusIcon(
  kind: StatusIconKind,
  tone: StatusTone,
  size: StatusBadgeSize,
): ReactNode {
  return createElement(StatusMicroIcon, {
    kind,
    className: cn(ICON_SIZE_CLASSES[size], TONE_ICON_CLASSES[tone]),
  });
}

export interface StatusBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  readonly status?: string;
  readonly label?: string;
  readonly tone?: StatusTone;
  readonly size?: StatusBadgeSize;
  readonly icon?: ReactNode | false;
  readonly className?: string;
  readonly "data-testid"?: string;
}

export function StatusBadge({
  status,
  label,
  tone,
  size = "sm",
  icon,
  className,
  ...rest
}: StatusBadgeProps) {
  const locale = useOptionalLocale();
  const customPaymentLabel = useOptionalPaymentMethodCustomLabel(status);
  const resolved = resolveStatusBadge({
    status,
    label: label ?? customPaymentLabel ?? undefined,
    tone,
    locale,
  });
  const iconNode =
    icon === false
      ? null
      : icon !== undefined
        ? createElement(
            "span",
            {
              className: cn(
                "inline-flex shrink-0 items-center",
                CUSTOM_ICON_SIZE_CLASSES[size],
                TONE_ICON_CLASSES[resolved.tone],
              ),
              "aria-hidden": true,
            },
            icon,
          )
        : createStatusIcon(resolved.iconKind, resolved.tone, size);

  return createElement(
    "span",
    {
      "data-status-tone": resolved.tone,
      "data-status-size": size,
      className: cn(
        "erp-status-badge inline-flex max-w-full min-w-0 items-center rounded-[var(--radius-badge)] border whitespace-nowrap",
        SIZE_CLASSES[size],
        BADGE_SURFACE_CLASS,
        myanmarScriptClassName(resolved.label),
        className,
      ),
      ...rest,
    },
    iconNode,
    createElement("span", null, resolved.label),
  );
}
