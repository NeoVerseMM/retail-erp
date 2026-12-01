"use client";

import { useEffect, useRef } from "react";
import {
  INITIAL_SCANNER_BUFFER,
  processScannerKeystroke,
  type ScannerBufferState,
} from "./barcode-helpers";

interface UseBarcodeScannerOptions {
  readonly enabled: boolean;
  readonly onScan: (code: string) => void;
}

/**
 * Listens for rapid HID keyboard-wedge barcode scanner bursts on the POS workspace
 * without interfering with modal dialogs or numeric price/quantity inputs.
 */
export function useBarcodeScanner({ enabled, onScan }: UseBarcodeScannerOptions): void {
  const stateRef = useRef<ScannerBufferState>(INITIAL_SCANNER_BUFFER);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled) {
      stateRef.current = INITIAL_SCANNER_BUFFER;
      return;
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (typeof event.key !== "string" || event.key.length === 0) {
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (typeof document !== "undefined" && document.querySelector("dialog[open]")) {
        stateRef.current = INITIAL_SCANNER_BUFFER;
        return;
      }

      const active = typeof document !== "undefined" ? document.activeElement : null;
      if (active instanceof HTMLElement) {
        const tag = active.tagName.toUpperCase();
        const isEditable = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
        const isAllowedBarcodeInput = active.id === "pos-catalog-search";
        if (isEditable && !isAllowedBarcodeInput) {
          stateRef.current = INITIAL_SCANNER_BUFFER;
          return;
        }
      }

      const result = processScannerKeystroke(stateRef.current, event.key, Date.now());
      stateRef.current = result.nextState;

      if (result.completedCode) {
        event.preventDefault();
        onScanRef.current(result.completedCode);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [enabled]);
}
