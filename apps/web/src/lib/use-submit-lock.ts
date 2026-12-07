"use client";

import { useState } from "react";

export interface SubmitLock {
  readonly isLocked: () => boolean;
  readonly tryAcquire: () => boolean;
  readonly release: () => void;
  readonly run: <T>(task: () => T | Promise<T>) => Promise<T | undefined>;
}

/**
 * Synchronous in-memory lock that prevents rapid double-Enter keystrokes or
 * back-to-back clicks in the same JavaScript tick from firing duplicate mutations
 * before React re-renders `disabled={mutation.isPending}`.
 */
export function createSubmitLock(): SubmitLock {
  let locked = false;

  return {
    isLocked: () => locked,
    tryAcquire: () => {
      if (locked) {
        return false;
      }
      locked = true;
      return true;
    },
    release: () => {
      locked = false;
    },
    run: async <T>(task: () => T | Promise<T>): Promise<T | undefined> => {
      if (locked) {
        return undefined;
      }
      locked = true;
      try {
        return await task();
      } finally {
        locked = false;
      }
    },
  };
}

/**
 * Acquires `lock` synchronously and invokes `trigger(release)`, guaranteeing the
 * lock is released either when the mutation's `onSettled` callback runs or if
 * `trigger` throws synchronously.
 */
export function triggerLockedMutation(
  lock: SubmitLock,
  isPending: boolean,
  trigger: (release: () => void) => void,
): boolean {
  if (isPending || !lock.tryAcquire()) {
    return false;
  }
  try {
    trigger(() => lock.release());
    return true;
  } catch (err) {
    lock.release();
    throw err;
  }
}

export function useSubmitLock(): SubmitLock {
  const [lock] = useState(createSubmitLock);
  return lock;
}
