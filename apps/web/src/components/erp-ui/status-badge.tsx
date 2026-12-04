"use client";

import { createElement, type HTMLAttributes, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  MinusCircle,
  XCircle,
} from "lucide-react";
import enMessages from "@/i18n/en.json";
import { localizeStatus } from "@/i18n/helpers";
import { useOptionalLocale } from "@/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { AppLocale } from "@/providers/preferences-helpers";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";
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
  APPROVED: { tone: "success", icon: "check" },
  BONUS: { tone: "success", icon: "check" },
  CASH: { tone: "success", icon: "check" },
  CASH_SALE: { tone: "success", icon: "check" },
  COMMITTED: { tone: "success", icon: "check" },
  COMPLETED: { tone: "success", icon: "check" },
  CONFIRMED: { tone: "success", icon: "check" },
  CUSTOMER_COLLECTION: { tone: "success", icon: "check" },
  EARN: { tone: "success", icon: "check" },
  EARN_ON_PAID: { tone: "success", icon: "check" },
  FINALIZED: { tone: "success", icon: "check" },
  IN: { tone: "success", icon: "check" },
  LIVE_SALE: { tone: "success", icon: "check" },
  PAID: { tone: "success", icon: "check" },
  PAYMENT: { tone: "success", icon: "check" },
  PAYMENT_ALLOCATION: { tone: "success", icon: "check" },
  POSTED: { tone: "success", icon: "check" },
  PURCHASE_IN: { tone: "success", icon: "check" },
  RECEIVED: { tone: "success", icon: "check" },
  REVIEWED: { tone: "success", icon: "check" },
  SETTLED: { tone: "success", icon: "check" },
  VERIFIED: { tone: "success", icon: "check" },

  // Informational / in-flight / document / workspace / payment channel states
  ADJUST: { tone: "info", icon: "info" },
  ADJUSTMENT: { tone: "info", icon: "info" },
  BANK_TRANSFER: { tone: "info", icon: "info" },
  CARD: { tone: "info", icon: "info" },
  CATEGORY: { tone: "info", icon: "file" },
  CLOSING: { tone: "info", icon: "file" },
  COUNTED: { tone: "info", icon: "info" },
  CREDIT_NOTE: { tone: "info", icon: "file" },
  CREDIT_NOTE_APPLIED: { tone: "info", icon: "file" },
  CUSTOMERS: { tone: "info", icon: "file" },
  CYCLE: { tone: "info", icon: "file" },
  DUE_30: { tone: "info", icon: "clock" },
  HANDOVER: { tone: "info", icon: "info" },
  HISTORICAL_INVOICE: { tone: "info", icon: "file" },
  IN_PROGRESS: { tone: "info", icon: "clock" },
  INVITED: { tone: "info", icon: "clock" },
  INVOICE: { tone: "info", icon: "file" },
  KPAY: { tone: "info", icon: "info" },
  LIVE: { tone: "info", icon: "info" },
  LOYALTY: { tone: "info", icon: "info" },
  MANUAL_ADJUSTMENT: { tone: "info", icon: "info" },
  MIGRATED: { tone: "info", icon: "file" },
  MIGRATED_PAYMENT: { tone: "info", icon: "file" },
  MMQR: { tone: "info", icon: "info" },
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
  SUPPLIER_INVOICE: { tone: "info", icon: "file" },
  TRANSFER_IN: { tone: "info", icon: "info" },
  TRIAL: { tone: "info", icon: "clock" },
  UAT: { tone: "info", icon: "info" },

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
  LOW_STOCK: { tone: "warning", icon: "alert" },
  OUT: { tone: "warning", icon: "alert" },
  PARKED: { tone: "warning", icon: "clock" },
  PARTIAL: { tone: "warning", icon: "alert" },
  PARTIALLY_PAID: { tone: "warning", icon: "alert" },
  PARTIALLY_RECEIVED: { tone: "warning", icon: "alert" },
  PENDING: { tone: "warning", icon: "clock" },
  PENDING_APPROVAL: { tone: "warning", icon: "clock" },
  PENDING_REVIEW: { tone: "warning", icon: "clock" },
  PENDING_VARIANCE_REVIEW: { tone: "warning", icon: "alert" },
  PURCHASE_PAYMENT: { tone: "warning", icon: "alert" },
  REOPENED: { tone: "warning", icon: "alert" },
  SALE_OUT: { tone: "warning", icon: "alert" },
  SALES_RETURN_CREDIT: { tone: "warning", icon: "alert" },
  SALES_RETURN_INVOICE: { tone: "warning", icon: "alert" },
  SUBMITTED: { tone: "warning", icon: "clock" },
  SUPPLIER_PAYMENT: { tone: "warning", icon: "alert" },
  TRANSFER_OUT: { tone: "warning", icon: "alert" },
  UNPAID: { tone: "warning", icon: "clock" },

  // Danger / failure / reversal / blocked / overdue states
  CANCELLED: { tone: "danger", icon: "x" },
  CASH_PAYMENT_REVERSAL: { tone: "danger", icon: "x" },
  CASH_REFUND: { tone: "danger", icon: "x" },
  DAMAGE: { tone: "danger", icon: "alert" },
  DELETED: { tone: "danger", icon: "x" },
  FAILED: { tone: "danger", icon: "x" },
  OUT_OF_STOCK: { tone: "danger", icon: "x" },
  OVERDUE: { tone: "danger", icon: "x" },
  PAST_DUE: { tone: "danger", icon: "x" },
  PAYMENT_REVERSAL: { tone: "danger", icon: "x" },
  PURCHASE_RETURN: { tone: "danger", icon: "x" },
  RECOUNT_REQUIRED: { tone: "danger", icon: "alert" },
  REJECTED: { tone: "danger", icon: "x" },
  RETURNED: { tone: "danger", icon: "x" },
  REVERSE: { tone: "danger", icon: "x" },
  REVERSED: { tone: "danger", icon: "x" },
  REVOKED: { tone: "danger", icon: "x" },
  SHRINKAGE: { tone: "danger", icon: "alert" },
  SUSPENDED: { tone: "danger", icon: "x" },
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
  NO_SESSIONS: { tone: "neutral", icon: "minus" },
  NOT_CLOSED: { tone: "neutral", icon: "minus" },
  OTHER: { tone: "neutral", icon: "info" },
  READ_ONLY: { tone: "neutral", icon: "minus" },
  SKIPPED: { tone: "neutral", icon: "minus" },
};

const TONE_CLASSES: Record<StatusTone, string> = {
  success:
    "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
  warning:
    "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
  danger:
    "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
  info: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  neutral:
    "border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]",
};

const SIZE_CLASSES: Record<StatusBadgeSize, string> = {
  sm: "px-2.5 py-0.5",
  md: "px-3 py-1 text-[12.5px]",
};

const ICON_SIZE_CLASSES: Record<StatusBadgeSize, string> = {
  sm: "size-3.5 shrink-0",
  md: "size-4 shrink-0",
};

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

function createStatusIcon(kind: StatusIconKind, size: StatusBadgeSize): ReactNode {
  const className = ICON_SIZE_CLASSES[size];
  switch (kind) {
    case "check":
      return createElement(CheckCircle2, { className, "aria-hidden": true });
    case "alert":
      return createElement(AlertTriangle, { className, "aria-hidden": true });
    case "x":
      return createElement(XCircle, { className, "aria-hidden": true });
    case "info":
      return createElement(Info, { className, "aria-hidden": true });
    case "minus":
      return createElement(MinusCircle, { className, "aria-hidden": true });
    case "file":
      return createElement(FileText, { className, "aria-hidden": true });
    default:
      return createElement(Clock, { className, "aria-hidden": true });
  }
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
  const resolved = resolveStatusBadge({ status, label, tone, locale });
  const iconNode =
    icon === false
      ? null
      : icon !== undefined
        ? createElement(
            "span",
            { className: "inline-flex shrink-0 items-center", "aria-hidden": true },
            icon,
          )
        : createStatusIcon(resolved.iconKind, size);

  return createElement(
    "span",
    {
      "data-status-tone": resolved.tone,
      "data-status-size": size,
      className: cn(
        "erp-type-label erp-status-badge inline-flex items-center gap-1.5 rounded-[var(--radius-badge)] border whitespace-nowrap",
        SIZE_CLASSES[size],
        TONE_CLASSES[resolved.tone],
        className,
      ),
      ...rest,
    },
    iconNode,
    createElement("span", null, resolved.label),
  );
}
