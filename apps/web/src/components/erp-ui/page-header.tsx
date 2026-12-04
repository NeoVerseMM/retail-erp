"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  usePageHeaderSlot,
  type HeaderInlineBreakpoint,
} from "@/components/erp-shell/page-header-context";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  readonly title?: string;
  readonly subtitle?: ReactNode;
  readonly eyebrow?: string;
  readonly badge?: ReactNode;
  readonly actions?: ReactNode;
  readonly filters?: ReactNode;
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
  titleId,
  compact = false,
  headerBreakpoint = "md",
  className,
}: PageHeaderProps) {
  const headerSlot = usePageHeaderSlot();

  const portalActions = Boolean(
    actions && headerSlot?.actionsHost && headerSlot.matchesBreakpoint(headerBreakpoint),
  );
  const portalBadge = Boolean(badge && headerSlot?.badgeHost && headerSlot.matchesBreakpoint("xl"));

  const inlineBadge = portalBadge ? null : badge;
  const inlineActions = portalActions ? null : actions;
  const hasStandaloneTitle = Boolean(!headerSlot && title);
  const needsSrTitle = Boolean(headerSlot && title && titleId);
  const hasInlineHeaderMeta = Boolean(eyebrow || subtitle || hasStandaloneTitle);
  const hasTopRow = Boolean(hasInlineHeaderMeta || inlineBadge || inlineActions);
  const hasInlineContent = Boolean(hasTopRow || filters);

  if (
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
          {hasTopRow ? (
            <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-3 sm:gap-y-1.5">
              {hasInlineHeaderMeta ? (
                <div className="min-w-0 flex-1 space-y-0.5">
                  {eyebrow ? (
                    <p className="erp-type-label text-[var(--text-muted)]">{eyebrow}</p>
                  ) : null}
                  {hasStandaloneTitle ? (
                    <h1 id={titleId} className="erp-type-page-title text-[var(--text-primary)]">
                      {title}
                    </h1>
                  ) : null}
                  {subtitle ? (
                    <div className="erp-type-caption text-[var(--text-secondary)]">{subtitle}</div>
                  ) : null}
                </div>
              ) : null}
              {inlineBadge || inlineActions ? (
                <div
                  className={cn(
                    "flex max-w-full min-w-0 flex-wrap items-center gap-1.5",
                    hasInlineHeaderMeta ? "sm:ms-auto sm:justify-end" : "w-full justify-between",
                  )}
                >
                  {inlineBadge ? (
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
