import { areEquivalentBilingualLabels } from "@/i18n/helpers";

/**
 * Extracts only the primary item name from an immutable invoice `descriptionSnapshot`
 * formatted as `"${primary} / ${secondary}"` without altering internal slashes
 * such as `"1/2\" PVC Pipe"` or `"10A/250V"`.
 */
export function extractPrimaryPrintItemName(descriptionSnapshot: string): string {
  const trimmed = descriptionSnapshot.trim();
  if (!trimmed) {
    return trimmed;
  }
  const sepIndex = trimmed.indexOf(" / ");
  if (sepIndex <= 0) {
    return trimmed;
  }
  const primary = trimmed.slice(0, sepIndex).trim();
  return primary.length > 0 ? primary : trimmed;
}

/**
 * Triggers `window.print()` and invokes `onPrintDialogClosed` once the OS/browser
 * print dialog closes (via `afterprint` or synchronous return fallback) without
 * double-firing.
 */
export function triggerBrowserPrintWithCallback(onPrintDialogClosed: () => void): () => void {
  let settled = false;
  let fallbackTimerId: number | null = null;

  const settle = () => {
    if (settled) {
      return;
    }
    settled = true;
    window.removeEventListener("afterprint", settle);
    if (fallbackTimerId !== null) {
      window.clearTimeout(fallbackTimerId);
      fallbackTimerId = null;
    }
    onPrintDialogClosed();
  };

  window.addEventListener("afterprint", settle, { once: true });

  const openTimerId = window.setTimeout(() => {
    window.print();
    // In browsers where window.print() blocks synchronously until dialog close,
    // settle shortly after return if afterprint did not already fire.
    fallbackTimerId = window.setTimeout(settle, 150);
  }, 60);

  return () => {
    settled = true;
    window.clearTimeout(openTimerId);
    if (fallbackTimerId !== null) {
      window.clearTimeout(fallbackTimerId);
    }
    window.removeEventListener("afterprint", settle);
  };
}

/**
 * Returns the shop's secondary (Burmese/English) name for printing under the primary name,
 * or `null` when it is blank or equivalent to the primary name (so it is never printed twice).
 */
export function resolvePrintableSecondaryShopName(
  primaryName: string,
  secondaryName: string | null | undefined,
): string | null {
  const trimmed = secondaryName?.trim() ?? "";
  if (trimmed.length === 0 || areEquivalentBilingualLabels(primaryName, trimmed)) {
    return null;
  }
  return trimmed;
}
