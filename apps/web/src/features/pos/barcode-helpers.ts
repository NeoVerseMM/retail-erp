export const SCANNER_MAX_INTERVAL_MS = 80;
export const SCANNER_MIN_LENGTH = 4;
export const BARCODE_MAX_LENGTH = 128;
export const CAMERA_RESCAN_COOLDOWN_MS = 1500;

export interface ScannerBufferState {
  readonly buffer: string;
  readonly lastKeyAtMs: number | null;
}

export const INITIAL_SCANNER_BUFFER: ScannerBufferState = {
  buffer: "",
  lastKeyAtMs: null,
};

export interface ScannerKeystrokeResult {
  readonly nextState: ScannerBufferState;
  readonly completedCode: string | null;
}

/**
 * Normalizes a scanned or typed barcode by stripping scanner control characters
 * (`\r`, `\n`, `\t`) and surrounding whitespace. Returns `null` when empty.
 */
export function normalizeBarcodeInput(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const cleaned = raw.replace(/[\r\n\t]+/g, "").trim();
  return cleaned.length > 0 ? cleaned : null;
}

export type BarcodeValidationResult =
  | { readonly valid: true; readonly normalized: string | null }
  | { readonly valid: false; readonly reason: "TOO_LONG" };

export function validateBarcodeInput(raw: string | null | undefined): BarcodeValidationResult {
  const normalized = normalizeBarcodeInput(raw);
  if (normalized !== null && normalized.length > BARCODE_MAX_LENGTH) {
    return { valid: false, reason: "TOO_LONG" };
  }
  return { valid: true, normalized };
}

/**
 * Prevents duplicate rapid triggers when holding a physical item in front of a
 * live camera viewfinder, while immediately accepting a different barcode.
 */
export function shouldAcceptCameraScan(
  lastCode: string | null,
  lastScannedAtMs: number | null,
  nextCode: string,
  nowMs: number,
  cooldownMs: number = CAMERA_RESCAN_COOLDOWN_MS,
): boolean {
  const normalizedNext = normalizeBarcodeInput(nextCode);
  if (!normalizedNext) {
    return false;
  }
  if (!lastCode || lastScannedAtMs === null) {
    return true;
  }
  if (lastCode !== normalizedNext) {
    return true;
  }
  return nowMs - lastScannedAtMs >= cooldownMs;
}

/**
 * Tracks rapid HID keyboard-wedge barcode bursts (<=80ms inter-key interval) while
 * rejecting slow manual keystrokes or short accidental enters.
 */
export function processScannerKeystroke(
  state: ScannerBufferState,
  key: string | null | undefined,
  timestampMs: number,
): ScannerKeystrokeResult {
  if (typeof key !== "string" || key.length === 0) {
    return { nextState: state, completedCode: null };
  }

  if (key === "Escape") {
    return { nextState: INITIAL_SCANNER_BUFFER, completedCode: null };
  }

  if (key === "Enter") {
    const trimmed = state.buffer.trim();
    const isWithinInterval =
      state.lastKeyAtMs !== null && timestampMs - state.lastKeyAtMs <= SCANNER_MAX_INTERVAL_MS;
    if (isWithinInterval && trimmed.length >= SCANNER_MIN_LENGTH) {
      return {
        nextState: INITIAL_SCANNER_BUFFER,
        completedCode: trimmed,
      };
    }
    return { nextState: INITIAL_SCANNER_BUFFER, completedCode: null };
  }

  if (key.length === 1) {
    const isBurst =
      state.lastKeyAtMs !== null && timestampMs - state.lastKeyAtMs <= SCANNER_MAX_INTERVAL_MS;
    const nextBuffer = isBurst ? `${state.buffer}${key}` : key;
    return {
      nextState: { buffer: nextBuffer, lastKeyAtMs: timestampMs },
      completedCode: null,
    };
  }

  return { nextState: state, completedCode: null };
}
