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
    <div className="erp-surface-subtle flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed border-[var(--border-default)] px-4 py-6 text-center">
      <div className="mb-2 flex size-9 items-center justify-center rounded-[var(--radius-circle)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
        {icon ?? <Inbox className="size-4" aria-hidden="true" />}
      </div>
      <h3 className="text-xs font-semibold text-[var(--text-primary)] sm:text-sm">{title}</h3>
      {description ? (
        <p className="mt-0.5 max-w-md text-xs text-[var(--text-secondary)]">{description}</p>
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
