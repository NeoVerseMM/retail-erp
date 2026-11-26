import { describe, expect, it } from "vitest";
import { INITIAL_SCANNER_BUFFER, processScannerKeystroke } from "./barcode-helpers";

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
});
