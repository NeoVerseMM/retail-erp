"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface ModalDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly maxWidthClassName?: string;
  readonly testId?: string;
}

/**
 * Accessible native modal `<dialog>` wrapper adhering to modern-web-guidance:
 * relies on `showModal()` top-layer promotion, built-in `Esc` dismissal, inert page,
 * focus return, and `dialog:modal`/`dialog::backdrop` overscroll containment.
 */
export function ModalDialog({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClassName = "",
  testId,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleDialogClose(): void {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    if (open) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleDialogClose}
      className={maxWidthClassName}
      data-testid={testId}
    >
      <div className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3 dark:border-slate-700">
          <div>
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
            onClick={() => dialogRef.current?.close("cancel")}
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
