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
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900/40">
      <div className="mb-3 flex size-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
        {icon ?? <Inbox className="size-5" aria-hidden="true" />}
      </div>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      {description ? (
        <p className="mt-1 max-w-md text-xs text-slate-600 dark:text-slate-300">{description}</p>
      ) : null}
      {actionLabel && onAction ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button type="button" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
          {secondaryAction}
        </div>
      ) : secondaryAction ? (
        <div className="mt-4">{secondaryAction}</div>
      ) : null}
    </div>
  );
}
