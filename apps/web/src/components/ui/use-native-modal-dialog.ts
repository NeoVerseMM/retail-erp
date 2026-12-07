"use client";

import {
  useEffect,
  useId,
  useRef,
  type KeyboardEventHandler,
  type PointerEventHandler,
  type SyntheticEvent,
} from "react";
import {
  captureModalOpener,
  ensureModalPointerTracker,
  focusModalEntry,
  handleModalFocusTrapKeyDown,
  modalStack,
  restoreModalOpener,
} from "@/components/ui/modal-stack";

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
 * Coordinates top-layer stacking attributes (`data-modal-top` /
 * `data-modal-underlay`), topmost-only keyboard focus trapping, reliable
 * opener focus restoration (including Safari/WebKit mouse clicks and stacked
 * drawer -> modal transitions), and safe backdrop light-dismiss.
 */
export function shouldIgnoreDialogCloseEvent(
  dialog: Pick<HTMLDialogElement, "open" | "isConnected">,
  isMounted: boolean,
): boolean {
  return !isMounted || !dialog.isConnected || dialog.open;
}

export function useNativeModalDialog({
  open,
  onClose,
  closeOnBackdropClick = true,
}: UseNativeModalDialogOptions) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const pointerDownOutsideRef = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const isMountedRef = useRef(false);

  useEffect(() => {
    ensureModalPointerTracker();
  }, []);

  function finalizeClose(dialog: HTMLDialogElement): void {
    modalStack.unregister(dialog);
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener) {
      restoreModalOpener(opener);
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      openerRef.current = captureModalOpener(dialog);
      dialog.showModal();
      modalStack.register(dialog);
      focusModalEntry(dialog);
    } else if (!open && dialog.open) {
      dialog.close();
      finalizeClose(dialog);
    }
  }, [open]);

  useEffect(() => {
    isMountedRef.current = true;
    const dialog = dialogRef.current;
    return () => {
      isMountedRef.current = false;
      if (!dialog) {
        return;
      }
      if (dialog.open) {
        dialog.close();
      }
      finalizeClose(dialog);
    };
  }, []);

  function handleDialogClose(event: SyntheticEvent<HTMLDialogElement>): void {
    const dialog = dialogRef.current;
    if (
      !dialog ||
      event.target !== dialog ||
      shouldIgnoreDialogCloseEvent(dialog, isMountedRef.current)
    ) {
      return;
    }
    dialog.returnValue = "";
    finalizeClose(dialog);
    if (open) {
      onClose();
    }
  }

  function requestClose(): void {
    dialogRef.current?.close("cancel");
  }

  const handleKeyDown: KeyboardEventHandler<HTMLDialogElement> = (event) => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    handleModalFocusTrapKeyDown(event, dialog);
  };

  const handlePointerDown: PointerEventHandler<HTMLDialogElement> = (event) => {
    const dialog = dialogRef.current;
    if (
      !closeOnBackdropClick ||
      !dialog ||
      !modalStack.isTop(dialog) ||
      "closedBy" in HTMLDialogElement.prototype
    ) {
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
    if (!closeOnBackdropClick || !startedOutside || !dialog || !modalStack.isTop(dialog)) {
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
    handleKeyDown,
    handlePointerDown,
    handlePointerUp,
    requestClose,
    closedByProps,
  };
}
