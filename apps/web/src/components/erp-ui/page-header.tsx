"use client";

import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  usePageHeaderSlot,
  type HeaderInlineBreakpoint,
} from "@/components/erp-shell/page-header-context";
import { containsMyanmarScript, translate } from "@/i18n/helpers";
import { useOptionalLocale } from "@/i18n/i18n-provider";
import { cn } from "@/lib/utils";

export interface PageBreadcrumbItem {
  readonly label: string;
  readonly href?: string;
}

export interface PageHeaderProps {
  readonly title?: string;
  readonly subtitle?: ReactNode;
  readonly eyebrow?: string;
  readonly badge?: ReactNode;
  readonly actions?: ReactNode;
  readonly filters?: ReactNode;
  readonly breadcrumbs?: ReadonlyArray<PageBreadcrumbItem>;
  readonly backHref?: string;
  readonly backLabel?: string;
  readonly titleId?: string;
  readonly compact?: boolean;
  /** Minimum viewport breakpoint at which `actions` mount directly inside `AdminUtilityBar`. Defaults to `"md"` (768px). */
  readonly headerBreakpoint?: HeaderInlineBreakpoint;
  readonly className?: string;
}

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  badge,
  actions,
  filters,
  breadcrumbs,
  backHref,
  backLabel,
  titleId,
  compact = false,
  headerBreakpoint = "md",
  className,
}: PageHeaderProps) {
  const headerSlot = usePageHeaderSlot();
  const locale = useOptionalLocale();

  const hasBreadcrumbs = Boolean(breadcrumbs && breadcrumbs.length > 0);
  const hasNavigation = Boolean(backHref || hasBreadcrumbs);
  const allowPortal = !hasNavigation && headerBreakpoint !== "none";

  const portalActions = Boolean(
    allowPortal &&
    actions &&
    headerSlot?.actionsHost &&
    headerSlot.matchesBreakpoint(headerBreakpoint),
  );
  const portalBadge = Boolean(
    allowPortal && badge && headerSlot?.badgeHost && headerSlot.matchesBreakpoint("xl"),
  );

  const inlineBadge = portalBadge ? null : badge;
  const inlineActions = portalActions ? null : actions;
  const hasStandaloneTitle = Boolean(!headerSlot && !hasNavigation && title);
  const hasDetailTitle = Boolean(hasNavigation && title);
  const needsSrTitle = Boolean(headerSlot && !hasNavigation && title && titleId);
  const hasInlineHeaderMeta = Boolean(eyebrow || subtitle || hasStandaloneTitle || hasDetailTitle);
  const hasTopRow = Boolean(hasInlineHeaderMeta || inlineBadge || inlineActions);
  const hasInlineContent = Boolean(hasNavigation || hasTopRow || filters);

  if (
    !hasNavigation &&
    !eyebrow &&
    !subtitle &&
    !inlineBadge &&
    !inlineActions &&
    !filters &&
    (headerSlot || !title) &&
    !portalBadge &&
    !portalActions &&
    !needsSrTitle
  ) {
    return null;
  }

  const resolvedBackLabel = backLabel ?? translate(locale, "actions.back");
  const breadcrumbAriaLabel = translate(locale, "detailNav.breadcrumbAria");

  return (
    <>
      {portalBadge && headerSlot?.badgeHost ? createPortal(badge, headerSlot.badgeHost) : null}
      {portalActions && headerSlot?.actionsHost
        ? createPortal(actions, headerSlot.actionsHost)
        : null}
      {needsSrTitle ? (
        <span id={titleId} className="sr-only">
          {title}
        </span>
      ) : null}
      {hasInlineContent ? (
        <div
          data-testid="page-header-subbar"
          className={cn("flex flex-col gap-1.5", compact ? "pb-0.5" : "pb-1", className)}
        >
          {hasNavigation ? (
            <div
              data-testid="page-header-nav-bar"
              className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1"
            >
              {backHref ? (
                <Link
                  href={backHref}
                  data-testid="page-header-back-link"
                  className="erp-type-navigation-label inline-flex min-h-[var(--target-size)] shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] px-2 py-0.5 text-[var(--text-secondary)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{resolvedBackLabel}</span>
                </Link>
              ) : null}
              {backHref && hasBreadcrumbs ? (
                <span
                  aria-hidden="true"
                  className="h-3.5 w-px shrink-0 bg-[var(--border-subtle)]"
                />
              ) : null}
              {hasBreadcrumbs && breadcrumbs ? (
                <nav
                  aria-label={breadcrumbAriaLabel}
                  data-testid="page-header-breadcrumbs"
                  className="min-w-0 flex-1"
                >
                  <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
                    {breadcrumbs.map((crumb, index) => {
                      const isLast = index === breadcrumbs.length - 1;
                      return (
                        <li
                          key={`${crumb.label}-${index}`}
                          className="inline-flex min-w-0 items-center gap-1"
                        >
                          {index > 0 ? (
                            <ChevronRight
                              className="size-3 shrink-0 text-[var(--text-muted)]"
                              aria-hidden="true"
                            />
                          ) : null}
                          {crumb.href && !isLast ? (
                            <Link
                              href={crumb.href}
                              data-erp-control
                              className="erp-type-caption inline-flex min-h-[var(--target-size)] items-center rounded-[var(--radius-xs)] px-1 py-0.5 text-[var(--text-secondary)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                            >
                              {crumb.label}
                            </Link>
                          ) : (
                            <span
                              aria-current={isLast ? "page" : undefined}
                              className={cn(
                                "erp-type-caption px-1 py-0.5 break-words",
                                isLast
                                  ? "font-semibold text-[var(--text-primary)]"
                                  : "text-[var(--text-muted)]",
                              )}
                            >
                              {crumb.label}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </nav>
              ) : null}
            </div>
          ) : null}
          {hasTopRow ? (
            <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-3 sm:gap-y-1.5">
              {hasInlineHeaderMeta ? (
                <div className="min-w-[min(100%,15rem)] sm:basis-60 flex-1 space-y-0.5">
                  {eyebrow ? (
                    <p className="erp-type-label text-[var(--text-muted)]">{eyebrow}</p>
                  ) : null}
                  {hasStandaloneTitle ? (
                    <h1
                      id={titleId}
                      className="erp-type-page-title min-w-0 py-1 break-words text-[var(--text-primary)]"
                    >
                      {title}
                    </h1>
                  ) : null}
                  {hasDetailTitle ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        id={titleId}
                        data-testid="page-header-detail-title"
                        className="erp-type-page-title min-w-0 py-1 break-words text-[var(--text-primary)]"
                      >
                        {title}
                      </h2>
                      {inlineBadge ? (
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          {inlineBadge}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {subtitle ? (
                    <div
                      className={cn(
                        "erp-type-caption text-[var(--text-muted)]",
                        typeof subtitle === "string" && containsMyanmarScript(subtitle)
                          ? "font-myanmar"
                          : undefined,
                      )}
                    >
                      {subtitle}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {(!hasDetailTitle && inlineBadge) || inlineActions ? (
                <div
                  className={cn(
                    "flex max-w-full min-w-0 flex-wrap items-center gap-1.5",
                    hasInlineHeaderMeta ? "sm:ms-auto sm:justify-end" : "w-full justify-between",
                  )}
                >
                  {!hasDetailTitle && inlineBadge ? (
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">{inlineBadge}</div>
                  ) : null}
                  {inlineActions ? (
                    <div className="ms-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-1.5">
                      {inlineActions}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {filters ? <div className="w-full min-w-0">{filters}</div> : null}
        </div>
      ) : null}
    </>
  );
}
