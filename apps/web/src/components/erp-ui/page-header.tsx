import type { ReactNode } from "react";

interface PageHeaderProps {
  readonly title: string;
  readonly subtitle?: ReactNode;
  readonly eyebrow?: string;
  readonly badge?: ReactNode;
  readonly actions?: ReactNode;
  readonly titleId?: string;
}

export function PageHeader({ title, subtitle, eyebrow, badge, actions, titleId }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-2.5 border-b border-[var(--border-subtle)] pb-2.5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-0.5">
        {eyebrow ? (
          <p className="text-[11px] font-semibold tracking-[0.08em] text-blue-700 uppercase dark:text-blue-400">
            {eyebrow}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <h1
            id={titleId}
            className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl dark:text-slate-100"
          >
            {title}
          </h1>
          {badge}
        </div>
        {subtitle ? (
          <p className="max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {subtitle}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
