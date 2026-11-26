export const SCANNER_MAX_INTERVAL_MS = 65;
export const SCANNER_MIN_LENGTH = 4;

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
 * Tracks rapid HID keyboard-wedge barcode bursts (<65ms inter-key interval) while
 * rejecting slow manual keystrokes or short accidental enters.
 */
export function processScannerKeystroke(
  state: ScannerBufferState,
  key: string,
  timestampMs: number,
): ScannerKeystrokeResult {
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
