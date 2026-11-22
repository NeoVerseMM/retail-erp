"use client";

import { useEffect, useId, useRef, type PointerEventHandler } from "react";

interface UseNativeModalDialogOptions {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly closeOnBackdropClick?: boolean;
}

function isOutsideDialogBounds(
  dialog: HTMLDialogElement,
  clientX: number,
  clientY: number,
): boolean {
  const rect = dialog.getBoundingClientRect();
  return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
}

/**
 * Shared controller for native `<dialog>` elements opened via `showModal()`.
 * Uses `closedby="any"` where supported and falls back to matching
 * `pointerdown` + `pointerup` coordinates outside the dialog rect so drag-out
 * text selections do not dismiss the modal accidentally.
 */
export function useNativeModalDialog({
  open,
  onClose,
  closeOnBackdropClick = true,
}: UseNativeModalDialogOptions) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const pointerDownOutsideRef = useRef(false);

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

  function requestClose(): void {
    dialogRef.current?.close("cancel");
  }

  const handlePointerDown: PointerEventHandler<HTMLDialogElement> = (event) => {
    const dialog = dialogRef.current;
    if (!closeOnBackdropClick || !dialog || "closedBy" in HTMLDialogElement.prototype) {
      pointerDownOutsideRef.current = false;
      return;
    }
    pointerDownOutsideRef.current =
      event.target === dialog && isOutsideDialogBounds(dialog, event.clientX, event.clientY);
  };

  const handlePointerUp: PointerEventHandler<HTMLDialogElement> = (event) => {
    const dialog = dialogRef.current;
    const startedOutside = pointerDownOutsideRef.current;
    pointerDownOutsideRef.current = false;
    if (!closeOnBackdropClick || !startedOutside || !dialog) {
      return;
    }
    if (event.target === dialog && isOutsideDialogBounds(dialog, event.clientX, event.clientY)) {
      dialog.close("dismiss");
    }
  };

  const closedByProps: Record<string, string> = closeOnBackdropClick ? { closedby: "any" } : {};

  return {
    dialogRef,
    headingId,
    handleDialogClose,
    handlePointerDown,
    handlePointerUp,
    requestClose,
    closedByProps,
  };
}
