import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly icon?: ReactNode;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly secondaryAction?: ReactNode;
}

export function EmptyState({
  title,
  description,
  icon,
  actionLabel,
  onAction,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="erp-glass-subtle flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-6 text-center">
      <div className="mb-2 flex size-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-white/80 text-blue-600 shadow-xs dark:bg-slate-800/80 dark:text-blue-400">
        {icon ?? <Inbox className="size-4" aria-hidden="true" />}
      </div>
      <h3 className="text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
        {title}
      </h3>
      {description ? (
        <p className="mt-0.5 max-w-md text-xs text-slate-600 dark:text-slate-300">{description}</p>
      ) : null}
      {actionLabel && onAction ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <Button type="button" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
          {secondaryAction}
        </div>
      ) : secondaryAction ? (
        <div className="mt-3">{secondaryAction}</div>
      ) : null}
    </div>
  );
}
