"use client";

import { ChevronLeft } from "lucide-react";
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
    handleKeyDown,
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
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className="pos-cart-sheet-dialog"
      data-testid="pos-cart-sheet"
      {...closedByProps}
    >
      <div className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-2.5 gap-y-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-2 sm:px-4 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <h2
              id={headingId}
              className="erp-type-subsection-title truncate text-[var(--text-primary)]"
            >
              {title}
            </h2>
            <span className="erp-surface-subtle erp-type-label shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 text-[var(--accent-interactive)] tabular-nums">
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
            className="min-h-[max(var(--control-height-sm),var(--target-size))] shrink-0 gap-1 px-2.5"
          >
            <ChevronLeft className="size-4 sm:hidden" aria-hidden="true" />
            <span>{closeLabel}</span>
          </Button>
        </header>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-0 sm:p-2.5">
          {children}
        </div>
      </div>
    </dialog>
  );
}
