import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createValueDebouncer, DEFAULT_SEARCH_DEBOUNCE_MS } from "./use-debounced-value";

describe("use-debounced-value helpers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("coalesces rapid 10-character typing into a single emission after 250ms", () => {
    const committed: string[] = [];
    const debouncer = createValueDebouncer<string>({
      delayMs: DEFAULT_SEARCH_DEBOUNCE_MS,
      onCommit: (val) => committed.push(val),
    });

    const typed = "SHWE-RICE1";
    for (let i = 1; i <= typed.length; i += 1) {
      debouncer.schedule(typed.slice(0, i));
      vi.advanceTimersByTime(40);
    }

    expect(committed).toEqual([]);

    vi.advanceTimersByTime(209);
    expect(committed).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(committed).toEqual(["SHWE-RICE1"]);
  });

  it("flushes immediately when the search input is cleared to an empty string", () => {
    const committed: string[] = [];
    const debouncer = createValueDebouncer<string>({
      delayMs: 250,
      onCommit: (val) => committed.push(val),
    });

    debouncer.schedule("coffee");
    vi.advanceTimersByTime(100);
    expect(committed).toEqual([]);

    debouncer.schedule("");
    expect(committed).toEqual([""]);

    vi.advanceTimersByTime(500);
    expect(committed).toEqual([""]);
  });

  it("cancels pending timers cleanly on unmount without invoking stale callbacks", () => {
    const onCommit = vi.fn();
    const debouncer = createValueDebouncer<string>({
      delayMs: 250,
      onCommit,
    });

    debouncer.schedule("pending-query");
    vi.advanceTimersByTime(150);
    debouncer.cancel();

    vi.advanceTimersByTime(500);
    expect(onCommit).not.toHaveBeenCalled();
  });
});
