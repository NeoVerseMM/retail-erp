"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useNativeModalDialog } from "@/components/ui/use-native-modal-dialog";

interface ModalDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly maxWidthClassName?: string;
  readonly testId?: string;
  readonly closeOnBackdropClick?: boolean;
}

export function ModalDialog({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClassName = "",
  testId,
  closeOnBackdropClick = true,
}: ModalDialogProps) {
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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={`erp-modal ${maxWidthClassName}`.trim()}
      data-testid={testId}
      {...closedByProps}
    >
      <div className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3 dark:border-slate-700">
          <div className="min-w-0">
            <h2 id={headingId} className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{description}</p>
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
        </div>
        <div>{children}</div>
      </div>
    </dialog>
  );
}
