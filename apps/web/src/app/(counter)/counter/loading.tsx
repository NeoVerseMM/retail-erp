"use client";

import { translate } from "@/i18n/helpers";
import { useOptionalLocale } from "@/i18n/i18n-provider";

export default function CounterRouteLoading() {
  const locale = useOptionalLocale();
  const label = translate(locale, "actions.loading");

  return (
    <main
      role="status"
      aria-busy="true"
      aria-label={label}
      data-testid="counter-route-loading"
      className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-4 py-8"
    >
      <div className="erp-surface-card w-full max-w-xl space-y-4 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--elevation-card)]">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="erp-skeleton-pulse h-4 w-32 rounded-[var(--radius-xs)] bg-[var(--border-subtle)] motion-reduce:animate-none" />
            <div className="erp-skeleton-pulse h-5 w-48 rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
          </div>
          <div className="erp-skeleton-pulse h-7 w-24 rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="erp-skeleton-pulse h-24 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
          <div className="erp-skeleton-pulse h-24 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
        </div>
        <span className="sr-only">{label}</span>
      </div>
    </main>
  );
}
