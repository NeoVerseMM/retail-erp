import { describe, expect, it } from "vitest";
import {
  BARCODE_MAX_LENGTH,
  INITIAL_SCANNER_BUFFER,
  normalizeBarcodeInput,
  processScannerKeystroke,
  shouldAcceptCameraScan,
  validateBarcodeInput,
} from "./barcode-helpers";

describe("barcode-helpers", () => {
  it("emits scanned barcode on rapid HID keystroke burst ending with Enter", () => {
    let state = INITIAL_SCANNER_BUFFER;
    const chars = ["8", "8", "5", "0", "0", "1", "2"];
    let t = 1000;
    for (const ch of chars) {
      const res = processScannerKeystroke(state, ch, t);
      expect(res.completedCode).toBeNull();
      state = res.nextState;
      t += 15;
    }

    const enterRes = processScannerKeystroke(state, "Enter", t + 10);
    expect(enterRes.completedCode).toBe("8850012");
    expect(enterRes.nextState).toEqual(INITIAL_SCANNER_BUFFER);
  });

  it("ignores slow manual typing and short codes", () => {
    let state = INITIAL_SCANNER_BUFFER;
    state = processScannerKeystroke(state, "8", 1000).nextState;
    state = processScannerKeystroke(state, "8", 1180).nextState;
    expect(state.buffer).toBe("8");

    state = processScannerKeystroke(state, "9", 1200).nextState;
    const shortEnter = processScannerKeystroke(state, "Enter", 1215);
    expect(shortEnter.completedCode).toBeNull();
  });

  it("normalizes and validates barcode strings including empty/null and max length", () => {
    expect(normalizeBarcodeInput("  8850001000250\r\n ")).toBe("8850001000250");
    expect(normalizeBarcodeInput("   ")).toBeNull();
    expect(normalizeBarcodeInput(null)).toBeNull();

    expect(validateBarcodeInput(" 8851234567890 ")).toEqual({
      valid: true,
      normalized: "8851234567890",
    });
    expect(validateBarcodeInput("")).toEqual({
      valid: true,
      normalized: null,
    });
    expect(validateBarcodeInput("9".repeat(BARCODE_MAX_LENGTH + 1))).toEqual({
      valid: false,
      reason: "TOO_LONG",
    });
  });

  it("safely ignores undefined or empty key events without throwing", () => {
    const state = { buffer: "885", lastKeyAtMs: 1000 };
    expect(processScannerKeystroke(state, undefined, 1010)).toEqual({
      nextState: state,
      completedCode: null,
    });
    expect(processScannerKeystroke(state, "", 1010)).toEqual({
      nextState: state,
      completedCode: null,
    });
  });

  it("debounces identical live camera scans within cooldown while allowing distinct codes immediately", () => {
    expect(shouldAcceptCameraScan(null, null, "8850001", 1000)).toBe(true);
    expect(shouldAcceptCameraScan("8850001", 1000, "8850001", 1600)).toBe(false);
    expect(shouldAcceptCameraScan("8850001", 1000, "8850002", 1200)).toBe(true);
    expect(shouldAcceptCameraScan("8850001", 1000, "8850001", 2600)).toBe(true);
  });
});
