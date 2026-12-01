import { describe, expect, it } from "vitest";
import { PayloadIdempotencyTracker } from "./idempotency";

describe("PayloadIdempotencyTracker", () => {
  it("reuses key for identical payload, rotates on payload change, and clears on success", () => {
    let seq = 0;
    const mint = () => `idem-${++seq}`;
    const tracker = new PayloadIdempotencyTracker();

    const first = tracker.getKey("payment", { amount: "1000", method: "CASH" }, mint);
    expect(first).toBe("idem-1");

    const retry = tracker.getKey("payment", { amount: "1000", method: "CASH" }, mint);
    expect(retry).toBe("idem-1");

    const edited = tracker.getKey("payment", { amount: "1500", method: "CASH" }, mint);
    expect(edited).toBe("idem-2");

    tracker.clear("payment");
    const afterSuccess = tracker.getKey("payment", { amount: "1500", method: "CASH" }, mint);
    expect(afterSuccess).toBe("idem-3");
  });
});
