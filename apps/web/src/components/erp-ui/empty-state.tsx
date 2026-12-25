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
    <div className="erp-surface-subtle flex min-w-0 flex-col items-center justify-center rounded-[var(--radius-card)] px-4 py-6 text-center break-words">
      <div
        aria-hidden="true"
        className="mb-2 flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-circle)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] shadow-2xs [&>svg]:size-4 [&>svg]:shrink-0"
      >
        {icon ?? <Inbox className="size-4 shrink-0" aria-hidden="true" />}
      </div>
      <h3 className="erp-type-subsection-title min-w-0 max-w-full break-words text-[var(--text-primary)]">
        {title}
      </h3>
      {description ? (
        <p className="erp-type-body mt-0.5 min-w-0 w-full max-w-md break-words text-[var(--text-secondary)]">
          {description}
        </p>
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
