"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  usePageHeaderSlot,
  type HeaderInlineBreakpoint,
} from "@/components/erp-shell/page-header-context";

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
}

export function PageHeader({
  badge,
  actions,
  filters,
  compact = false,
  headerBreakpoint = "md",
}: PageHeaderProps) {
  const headerSlot = usePageHeaderSlot();

  if (!badge && !actions && !filters) {
    return null;
  }

  const portalActions = Boolean(
    actions && headerSlot?.actionsHost && headerSlot.matchesBreakpoint(headerBreakpoint),
  );
  const portalBadge = Boolean(badge && headerSlot?.badgeHost);

  const inlineBadge = portalBadge ? null : badge;
  const inlineActions = portalActions ? null : actions;
  const hasInlineContent = Boolean(inlineBadge || inlineActions || filters);

  return (
    <>
      {portalBadge && headerSlot?.badgeHost ? createPortal(badge, headerSlot.badgeHost) : null}
      {portalActions && headerSlot?.actionsHost
        ? createPortal(actions, headerSlot.actionsHost)
        : null}
      {hasInlineContent ? (
        <div
          data-testid="page-header-subbar"
          className={`flex flex-col gap-1.5 ${compact ? "pb-0.5" : "pb-1"}`}
        >
          {inlineBadge || inlineActions ? (
            <div className="flex flex-wrap items-center justify-between gap-1.5">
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
          {filters ? <div className="w-full min-w-0">{filters}</div> : null}
        </div>
      ) : null}
    </>
  );
}
