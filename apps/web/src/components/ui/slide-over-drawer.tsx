"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useNativeModalDialog } from "@/components/ui/use-native-modal-dialog";

interface SlideOverDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly size?: "md" | "lg";
  readonly testId?: string;
  readonly closeOnBackdropClick?: boolean;
}

/**
 * Right-edge native `<dialog>` slide-over drawer (`showModal()`) used for
 * ERP quick-create/edit forms and record detail inspectors.
 */
export function SlideOverDrawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  testId,
  closeOnBackdropClick = true,
}: SlideOverDrawerProps) {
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
    closeOnBackdropClick,
  });

  const widthClass = size === "lg" ? "drawer-dialog drawer-dialog-wide" : "drawer-dialog";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={widthClass}
      data-testid={testId}
      {...closedByProps}
    >
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-3 backdrop-blur-md">
          <div className="min-w-0">
            <h2
              id={headingId}
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {title}
            </h2>
            {description ? (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{description}</p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="print-hidden shrink-0"
            onClick={requestClose}
            aria-label={`Close ${title}`}
          >
            Close
          </Button>
        </header>

        <div className="flex-1 px-4 py-3.5">{children}</div>

        {footer ? (
          <footer className="sticky bottom-0 z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-3 backdrop-blur-md">
            {footer}
          </footer>
        ) : null}
      </div>
    </dialog>
  );
}
