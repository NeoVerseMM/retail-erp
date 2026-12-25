"use client";

import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { formatMoneyDisplay } from "@/lib/money";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Shared Master Admin Console primitives (16px edge, 52px headers)    */
/* ------------------------------------------------------------------ */

export function PlatformPageHeader({
  title,
  subtitle,
  badge,
  backHref,
  backLabel,
  actions,
}: {
  readonly title: string;
  readonly subtitle?: ReactNode;
  readonly badge?: ReactNode;
  readonly backHref?: string;
  readonly backLabel?: string;
  readonly actions?: ReactNode;
}) {
  return (
    <div className="space-y-1.5 px-0.5">
      {backHref && backLabel ? (
        <Link
          href={backHref}
          className="erp-type-caption inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-interactive)]"
        >
          <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-2 sm:items-center">
        <div className="grid min-w-0 gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="erp-type-page-title min-w-0 py-1 break-words text-[var(--text-primary)]">
              {title}
            </h1>
            {badge ? (
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">{badge}</div>
            ) : null}
          </div>
          {subtitle ? (
            <div className="erp-type-helper-text min-w-0 break-words text-[var(--text-secondary)]">
              {subtitle}
            </div>
          ) : null}
        </div>
        {actions ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
    </div>
  );
}

export function PlatformCardHeader({
  title,
  titleId,
  description,
  action,
  ruled = false,
}: {
  readonly title: string;
  readonly titleId?: string;
  readonly description?: string;
  readonly action?: ReactNode;
  readonly ruled?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-h-13 items-start justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:py-3",
        ruled && "border-b border-[var(--border-subtle)]",
      )}
    >
      <div className="grid min-w-0 flex-1 gap-0.5">
        <h2
          id={titleId}
          className="erp-type-section-title min-w-0 break-words text-[var(--text-primary)]"
        >
          {title}
        </h2>
        {description ? (
          <p className="erp-type-helper-text min-w-0 break-words text-[var(--text-secondary)]">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="min-w-0 shrink-0 pt-0.5">{action}</div> : null}
    </div>
  );
}

export function PlatformTextLink({
  href,
  children,
}: {
  readonly href: string;
  readonly children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="erp-type-label inline-flex shrink-0 items-center gap-0.5 font-medium text-[var(--accent-interactive)] hover:underline hover:underline-offset-4"
    >
      <span>{children}</span>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
    </Link>
  );
}

export function PlatformHeroMoney({
  amount,
  scale = 0,
  currency,
}: {
  readonly amount: string;
  readonly scale?: number;
  readonly currency: string;
}) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1 whitespace-nowrap tabular-nums">
      <span>{formatMoneyDisplay(amount, scale, "")}</span>
      <span className="erp-type-caption font-medium text-[var(--text-muted)]">{currency}</span>
    </span>
  );
}

export interface PlatformKpiItem {
  readonly id: string;
  readonly testId?: string;
  readonly href?: string;
  readonly label: string;
  readonly value: ReactNode;
  readonly meta?: ReactNode;
}

export interface PlatformKpiFootItem {
  readonly id: string;
  readonly testId?: string;
  readonly href?: string;
  readonly label: string;
  readonly value: ReactNode;
  readonly danger?: boolean;
}

/**
 * Neutral hairline-divided 4-column KPI band shared across Master Admin screens.
 * Keeps operational metrics crisp on opaque surfaces; semantic color belongs strictly to exceptions.
 */
export function PlatformKpiBand({
  ariaLabel,
  testId,
  items,
  footerItems,
}: {
  readonly ariaLabel: string;
  readonly testId?: string;
  readonly items: readonly PlatformKpiItem[];
  readonly footerItems?: readonly PlatformKpiFootItem[];
}) {
  const smCols = items.length <= 1 ? 1 : 2;
  const lgCols = Math.min(Math.max(items.length, 1), 4);
  const gridColsClass =
    lgCols === 1
      ? "grid-cols-1"
      : lgCols === 2
        ? "grid-cols-2"
        : lgCols === 3
          ? "grid-cols-2 lg:grid-cols-3"
          : "grid-cols-2 lg:grid-cols-4";
  const footerGridClass =
    footerItems && footerItems.length === 1
      ? "grid-cols-1"
      : footerItems && footerItems.length === 2
        ? "grid-cols-1 divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0"
        : "grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0";

  const cellBorder = (index: number): string => {
    const mobileTop = index >= smCols;
    const mobileLeft = index % smCols !== 0;
    const desktopTop = index >= lgCols;
    const desktopLeft = index % lgCols !== 0;

    return cn(
      mobileTop && "border-t",
      mobileLeft && "border-l",
      mobileTop && !desktopTop && "lg:border-t-0",
      mobileLeft && !desktopLeft && "lg:border-l-0",
      !mobileLeft && desktopLeft && "lg:border-l",
    );
  };

  return (
    <Card variant="worklist" aria-label={ariaLabel} data-testid={testId}>
      <div className={cn("grid", gridColsClass)}>
        {items.map((item, index) => {
          const baseClass = cn(
            "erp-cq-host grid min-w-0 content-start gap-1 border-[var(--border-subtle)] px-4 py-3.5",
            cellBorder(index),
          );
          const content = (
            <>
              <span className="erp-type-label min-w-0 break-words font-medium text-[var(--text-secondary)]">
                {item.label}
              </span>
              <span className="erp-metric-value min-w-0 break-words text-[var(--text-primary)]">
                {item.value}
              </span>
              {item.meta ? (
                <span className="erp-type-caption flex min-h-4 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[var(--text-muted)]">
                  {item.meta}
                </span>
              ) : null}
            </>
          );

          return item.href ? (
            <Link
              key={item.id}
              href={item.href}
              data-testid={item.testId}
              className={cn(
                baseClass,
                "transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[var(--table-row-hover)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
              )}
            >
              {content}
            </Link>
          ) : (
            <div key={item.id} data-testid={item.testId} className={baseClass}>
              {content}
            </div>
          );
        })}
      </div>

      {footerItems && footerItems.length > 0 ? (
        <div
          className={cn(
            "grid divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]",
            footerGridClass,
          )}
        >
          {footerItems.map((foot) => {
            const inner = (
              <>
                <span className="erp-type-caption min-w-0 break-words">{foot.label}</span>
                <span
                  className={cn(
                    "erp-type-table-cell min-w-0 shrink-0 font-semibold tabular-nums",
                    foot.danger ? "text-[var(--status-danger-fg)]" : "text-[var(--text-primary)]",
                  )}
                >
                  {foot.value}
                </span>
              </>
            );
            return foot.href ? (
              <Link
                key={foot.id}
                href={foot.href}
                data-testid={foot.testId}
                className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5 transition-colors duration-[var(--motion-fast)] hover:bg-[var(--table-row-hover)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                {inner}
              </Link>
            ) : (
              <div
                key={foot.id}
                data-testid={foot.testId}
                className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5"
              >
                {inner}
              </div>
            );
          })}
        </div>
      ) : null}
    </Card>
  );
}

export function PlatformPaginationBar({
  page,
  totalPages,
  totalItems,
  onPrevious,
  onNext,
}: {
  readonly page: number;
  readonly totalPages: number;
  readonly totalItems: number;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
}) {
  const { t } = useI18n();
  if (totalPages <= 1) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3">
      <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
        {t("platform.paginationSummary", {
          page: String(page),
          totalPages: String(totalPages),
          totalItems: String(totalItems),
        })}
      </p>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={onPrevious}>
          {t("pagination.previous")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={onNext}
        >
          {t("pagination.next")}
        </Button>
      </div>
    </div>
  );
}
