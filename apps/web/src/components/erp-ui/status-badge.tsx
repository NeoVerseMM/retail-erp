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
    "border-emerald-300/80 bg-emerald-50/85 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200",
  warning:
    "border-amber-300/80 bg-amber-50/85 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200",
  danger:
    "border-rose-300/80 bg-rose-50/85 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200",
  info: "border-blue-300/80 bg-blue-50/85 text-blue-900 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-200",
  neutral:
    "border-slate-300/80 bg-slate-100/85 text-slate-800 dark:border-slate-600/50 dark:bg-slate-700/35 dark:text-slate-200",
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
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-tight font-semibold whitespace-nowrap backdrop-blur-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-none ${TONE_CLASSES[resolvedTone]} ${className}`.trim()}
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
