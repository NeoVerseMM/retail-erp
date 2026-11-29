import type { ReactNode } from "react";

interface PageHeaderProps {
  readonly title: string;
  readonly subtitle?: ReactNode;
  readonly eyebrow?: string;
  readonly badge?: ReactNode;
  readonly actions?: ReactNode;
  readonly filters?: ReactNode;
  readonly titleId?: string;
  readonly compact?: boolean;
}

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  badge,
  actions,
  filters,
  titleId,
  compact = false,
}: PageHeaderProps) {
  return (
    <header className={`flex flex-col gap-2 ${compact ? "pb-2" : "pb-2.5"}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          {eyebrow ? (
            <p className="text-xs font-medium text-[var(--text-muted)]">{eyebrow}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <h1
              id={titleId}
              className="text-lg leading-[26px] font-semibold tracking-[-0.3px] text-[var(--text-primary)] sm:text-xl"
            >
              {title}
            </h1>
            {badge}
          </div>
          {subtitle ? (
            <p className="max-w-3xl text-xs leading-relaxed [text-wrap:pretty] text-[var(--text-secondary)]">
              {subtitle}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end">
            {actions}
          </div>
        ) : null}
      </div>
      {filters ? <div className="w-full min-w-0 pt-0.5">{filters}</div> : null}
    </header>
  );
}
