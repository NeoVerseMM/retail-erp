"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useNativeModalDialog } from "@/components/ui/use-native-modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";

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
  const { t } = useI18n();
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
    closeOnBackdropClick,
  });

  const widthClass = size === "lg" ? "drawer-dialog drawer-dialog-wide" : "drawer-dialog";
  const resolvedFooter = footer ?? (
    <div className="flex justify-end">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="print-hidden"
        onClick={requestClose}
        aria-label={`${t("common.close")} ${title}`}
      >
        {t("common.close")}
      </Button>
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleDialogClose}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={widthClass}
      data-testid={testId}
      {...closedByProps}
    >
      <div className="flex min-h-full flex-col">
        <header className="erp-mist-bar sticky top-0 z-10 border-b border-[var(--border-subtle)] px-3.5 py-2">
          <div className="min-w-0">
            <h2
              id={headingId}
              className="erp-type-subsection-title py-1 break-words text-[var(--text-primary)]"
            >
              {title}
            </h2>
            {description ? (
              <p
                data-slot="drawer-description"
                className="erp-type-caption mt-0.5 break-words text-[var(--text-secondary)]"
              >
                {description}
              </p>
            ) : null}
          </div>
        </header>

        <div className="erp-type-body flex-1 px-3.5 py-2.5 text-[var(--text-primary)]">
          {children}
        </div>

        <footer className="erp-surface-bar sticky bottom-0 z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 print-hidden">
          {resolvedFooter}
        </footer>
      </div>
    </dialog>
  );
}
