import { AlertTriangle, CheckCircle2, Clock, Info, MinusCircle, XCircle } from "lucide-react";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

const TONE_MAP: Record<string, StatusTone> = {
  COMPLETED: "success",
  PAID: "success",
  POSTED: "success",
  RECEIVED: "success",
  ACTIVE: "success",
  VERIFIED: "success",
  SETTLED: "success",
  APPROVED: "success",
  LIVE: "info",
  OPEN: "info",
  ORDERED: "info",
  UAT: "info",
  DEMO: "warning",
  PENDING: "warning",
  PARTIAL: "warning",
  PARTIALLY_PAID: "warning",
  PARTIALLY_RECEIVED: "warning",
  PARKED: "warning",
  LOW_STOCK: "warning",
  OVERDUE: "danger",
  VOIDED: "danger",
  CANCELLED: "danger",
  RETURNED: "danger",
  FAILED: "danger",
  REJECTED: "danger",
  SUSPENDED: "danger",
  OUT_OF_STOCK: "danger",
  DRAFT: "neutral",
  INACTIVE: "neutral",
  ARCHIVED: "neutral",
};

const TONE_CLASSES: Record<StatusTone, string> = {
  success:
    "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200",
  warning:
    "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200",
  danger:
    "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200",
  info: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-200",
  neutral:
    "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
};

function ToneIcon({ tone }: { readonly tone: StatusTone }) {
  switch (tone) {
    case "success":
      return <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />;
    case "warning":
      return <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />;
    case "danger":
      return <XCircle className="size-3.5 shrink-0" aria-hidden="true" />;
    case "info":
      return <Info className="size-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <Clock className="size-3.5 shrink-0" aria-hidden="true" />;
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs leading-tight font-semibold whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-none ${TONE_CLASSES[resolvedTone]} ${className}`.trim()}
    >
      {normalized === "INACTIVE" || normalized === "ARCHIVED" ? (
        <MinusCircle className="size-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <ToneIcon tone={resolvedTone} />
      )}
      <span>{displayLabel}</span>
    </span>
  );
}
