"use client";

import { useEffect, useState } from "react";

export const DEFAULT_SEARCH_DEBOUNCE_MS = 250;

export interface ValueDebouncer<T> {
  readonly schedule: (nextValue: T) => void;
  readonly cancel: () => void;
}

/**
 * Pure timer-backed value debouncer that coalesces rapid updates within `delayMs`
 * into a single `onCommit` emission while flushing empty-string clears (`""`) immediately.
 */
export function createValueDebouncer<T>(options: {
  readonly delayMs?: number;
  readonly onCommit: (value: T) => void;
  readonly immediateWhenEmptyString?: boolean;
}): ValueDebouncer<T> {
  const delayMs = options.delayMs ?? DEFAULT_SEARCH_DEBOUNCE_MS;
  const immediateWhenEmpty = options.immediateWhenEmptyString ?? true;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  function cancel(): void {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function schedule(nextValue: T): void {
    cancel();
    if ((immediateWhenEmpty && nextValue === "") || delayMs <= 0) {
      options.onCommit(nextValue);
      return;
    }
    timerId = setTimeout(() => {
      timerId = null;
      options.onCommit(nextValue);
    }, delayMs);
  }

  return { schedule, cancel };
}

/**
 * Debounces rapidly changing UI filter inputs (default 250ms) so `useQuery` keys
 * and URL query-parameter sync run once after typing settles instead of per keystroke.
 * Clearing a string input (`""`) resolves synchronously on the same render.
 */
export function useDebouncedValue<T>(value: T, delayMs = DEFAULT_SEARCH_DEBOUNCE_MS): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const effectiveDelay = value === "" || delayMs <= 0 ? 0 : delayMs;
    const timerId = setTimeout(() => {
      setDebouncedValue(value);
    }, effectiveDelay);
    return () => {
      clearTimeout(timerId);
    };
  }, [value, delayMs]);

  if (value === "" || delayMs <= 0) {
    return value;
  }
  return debouncedValue;
}
