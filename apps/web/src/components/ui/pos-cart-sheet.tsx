"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useNativeModalDialog } from "@/components/ui/use-native-modal-dialog";

interface PosCartSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly itemCountLabel: string;
  readonly closeLabel: string;
  readonly children: ReactNode;
}

/**
 * Full-height bottom sheet `<dialog>` used on narrow/portrait viewports so
 * cashiers can switch from catalog browsing to checkout without losing context.
 */
export function PosCartSheet({
  open,
  onClose,
  title,
  itemCountLabel,
  closeLabel,
  children,
}: PosCartSheetProps) {
  const {
    dialogRef,
    headingId,
    handleDialogClose,
    handlePointerDown,
    handlePointerUp,
    requestClose,
    closedByProps,
  } = useNativeModalDialog({
    open,
    onClose,
    closeOnBackdropClick: true,
  });

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className="pos-cart-sheet-dialog"
      data-testid="pos-cart-sheet"
      {...closedByProps}
    >
      <div className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <h2
              id={headingId}
              className="truncate text-sm font-semibold text-[var(--text-primary)]"
            >
              {title}
            </h2>
            <span className="erp-surface-subtle shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-interactive)] tabular-nums">
              {itemCountLabel}
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            autoFocus
            data-testid="pos-cart-sheet-close"
            onClick={requestClose}
            className="shrink-0"
          >
            {closeLabel}
          </Button>
        </header>

        <div className="min-h-0 min-w-0 flex-1 overflow-hidden p-2.5">{children}</div>
      </div>
    </dialog>
  );
}
