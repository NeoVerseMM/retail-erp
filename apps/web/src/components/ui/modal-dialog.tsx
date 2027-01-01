"use client";

import type { ReactNode } from "react";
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
    handleKeyDown,
    handlePointerDown,
    handlePointerUp,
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
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={`erp-modal ${maxWidthClassName}`.trim()}
      data-testid={testId}
      {...closedByProps}
    >
      <span aria-hidden="true" className="erp-modal-rim" />
      <div className="min-w-0 space-y-2.5 p-3.5">
        <div className="min-w-0 pb-0.5">
          <h2 id={headingId} className="erp-type-section-title py-0.5 text-[var(--text-primary)]">
            {title}
          </h2>
          {description ? (
            <p className="erp-type-helper-text mt-0.5 text-[var(--text-secondary)]">
              {description}
            </p>
          ) : null}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </dialog>
  );
}
