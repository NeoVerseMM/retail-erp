import { AlertTriangle, CheckCircle2, Clock, Info, MinusCircle, XCircle } from "lucide-react";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

const TONE_MAP: Record<string, StatusTone> = {
  COMPLETED: "success",
  COMMITTED: "success",
  FINALIZED: "success",
  PAID: "success",
  POSTED: "success",
  PURCHASE_IN: "success",
  RECEIVED: "success",
  ACTIVE: "success",
  VERIFIED: "success",
  SETTLED: "success",
  APPROVED: "success",
  ALL_APPROVED: "success",
  NO_SESSIONS: "neutral",
  PENDING_REVIEW: "warning",
  PENDING_VARIANCE_REVIEW: "warning",
  CONFIRMED: "success",
  REVIEWED: "success",
  NOT_CLOSED: "neutral",
  INVOICE: "info",
  PAYMENT: "success",
  HISTORICAL_INVOICE: "info",
  MIGRATED_PAYMENT: "info",
  SALES_RETURN_CREDIT: "warning",
  CREDIT_NOTE_APPLIED: "info",
  SUPPLIER_INVOICE: "info",
  PURCHASE: "info",
  PURCHASE_PAYMENT: "warning",
  CASH_SALE: "success",
  CUSTOMER_COLLECTION: "success",
  LIVE: "info",
  MIGRATED: "info",
  OPENING_BALANCE: "info",
  RETURN_IN: "info",
  TRANSFER_IN: "info",
  ADJUSTMENT: "info",
  OPEN: "info",
  HANDOVER: "info",
  OTHER_CASH_IN: "info",
  MMQR: "info",
  KPAY: "info",
  POS_PIN: "info",
  ORDERED: "info",
  UAT: "info",
  DEMO: "warning",
  PENDING: "warning",
  PENDING_APPROVAL: "warning",
  SUBMITTED: "warning",
  IN_PROGRESS: "info",
  COUNTED: "info",
  RECOUNT_REQUIRED: "danger",
  ADJUSTED: "success",
  SKIPPED: "neutral",
  FULL: "neutral",
  CYCLE: "info",
  CATEGORY: "info",
  SPOT: "info",
  CLOSED: "warning",
  REOPENED: "warning",
  CASH_DROP: "warning",
  CASH_EXPENSE: "warning",
  SUPPLIER_PAYMENT: "warning",
  PARTIAL: "warning",
  PARTIALLY_PAID: "warning",
  PARTIALLY_RECEIVED: "warning",
  PARKED: "warning",
  LOW_STOCK: "warning",
  SALE_OUT: "warning",
  TRANSFER_OUT: "warning",
  PURCHASE_RETURN: "danger",
  CASH_REFUND: "danger",
  CASH_PAYMENT_REVERSAL: "danger",
  REVOKED: "danger",
  OVERDUE: "danger",
  REVERSED: "danger",
  AWAITING_APPROVAL: "warning",
  DUE_7: "warning",
  DUE_30: "info",
  DUE_60: "neutral",
  FUTURE: "neutral",
  NO_DUE_DATE: "neutral",
  VOIDED: "danger",
  CANCELLED: "danger",
  DELETED: "danger",
  RETURNED: "danger",
  FAILED: "danger",
  REJECTED: "danger",
  SUSPENDED: "danger",
  OUT_OF_STOCK: "danger",
  DRAFT: "neutral",
  END_OF_DAY: "neutral",
  INACTIVE: "neutral",
  ARCHIVED: "neutral",
};

const TONE_CLASSES: Record<StatusTone, string> = {
  success: "border-transparent bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
  warning: "border-transparent bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
  danger: "border-transparent bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
  info: "border-transparent bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  neutral: "border-transparent bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]",
};

function ToneIcon({ tone }: { readonly tone: StatusTone }) {
  switch (tone) {
    case "success":
      return <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />;
    case "warning":
      return <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />;
    case "danger":
      return <XCircle className="size-3 shrink-0" aria-hidden="true" />;
    case "info":
      return <Info className="size-3 shrink-0" aria-hidden="true" />;
    default:
      return <Clock className="size-3 shrink-0" aria-hidden="true" />;
  }
}

interface StatusBadgeProps {
  readonly status: string;
  readonly label?: string;
  readonly tone?: StatusTone;
  readonly className?: string;
}

export function StatusBadge({ status, label, tone, className = "" }: StatusBadgeProps) {
  const normalized = status.trim().toUpperCase();
  const resolvedTone = tone ?? TONE_MAP[normalized] ?? "neutral";
  const displayLabel = label ?? status;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--radius-badge)] border px-2 py-0.5 text-[11px] leading-tight font-semibold whitespace-nowrap ${TONE_CLASSES[resolvedTone]} ${className}`.trim()}
    >
      {normalized === "INACTIVE" || normalized === "ARCHIVED" ? (
        <MinusCircle className="size-3 shrink-0" aria-hidden="true" />
      ) : (
        <ToneIcon tone={resolvedTone} />
      )}
      <span>{displayLabel}</span>
    </span>
  );
}
