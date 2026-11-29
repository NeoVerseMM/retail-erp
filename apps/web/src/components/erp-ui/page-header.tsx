import type { ReactNode } from "react";

interface PageHeaderProps {
  readonly title?: string;
  readonly subtitle?: ReactNode;
  readonly eyebrow?: string;
  readonly badge?: ReactNode;
  readonly actions?: ReactNode;
  readonly filters?: ReactNode;
  readonly titleId?: string;
  readonly compact?: boolean;
}

export function PageHeader({ badge, actions, filters, compact = false }: PageHeaderProps) {
  if (!badge && !actions && !filters) {
    return null;
  }

  return (
    <header className={`flex flex-col gap-1.5 ${compact ? "pb-1" : "pb-1.5"}`}>
      {badge || actions ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">{badge}</div>
          {actions ? (
            <div className="flex max-w-full min-w-0 flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end">
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}
      {filters ? <div className="w-full min-w-0 pt-0.5">{filters}</div> : null}
    </header>
  );
}
