import { describe, expect, it, vi } from "vitest";
import { PayloadIdempotencyTracker } from "./idempotency";
import { createSubmitLock, triggerLockedMutation } from "./use-submit-lock";

describe("use-submit-lock helpers", () => {
  describe("createSubmitLock", () => {
    it("executes rapid back-to-back calls in the same JS tick only once until settled", async () => {
      const lock = createSubmitLock();
      let resolveTask!: (value: string) => void;
      const task = vi.fn(
        () =>
          new Promise<string>((resolve) => {
            resolveTask = resolve;
          }),
      );

      expect(lock.isLocked()).toBe(false);

      const firstPromise = lock.run(task);
      const secondPromise = lock.run(task);

      expect(lock.isLocked()).toBe(true);
      expect(task).toHaveBeenCalledTimes(1);
      await expect(secondPromise).resolves.toBeUndefined();

      resolveTask("created-once");
      await expect(firstPromise).resolves.toBe("created-once");
      expect(lock.isLocked()).toBe(false);

      const retryTask = vi.fn(async () => "retried");
      await expect(lock.run(retryTask)).resolves.toBe("retried");
      expect(retryTask).toHaveBeenCalledTimes(1);
    });

    it("releases the lock when an async task rejects so the user can retry", async () => {
      const lock = createSubmitLock();

      await expect(
        lock.run(async () => {
          throw new Error("network failure");
        }),
      ).rejects.toThrow("network failure");

      expect(lock.isLocked()).toBe(false);
      await expect(lock.run(async () => "recovered")).resolves.toBe("recovered");
    });
  });

  describe("triggerLockedMutation", () => {
    it("blocks duplicate synchronous triggers until onSettled releases the lock", () => {
      const lock = createSubmitLock();
      let settleMutation: (() => void) | undefined;
      const mutateSpy = vi.fn((release: () => void) => {
        settleMutation = release;
      });

      const firstAccepted = triggerLockedMutation(lock, false, mutateSpy);
      const secondAccepted = triggerLockedMutation(lock, false, mutateSpy);

      expect(firstAccepted).toBe(true);
      expect(secondAccepted).toBe(false);
      expect(mutateSpy).toHaveBeenCalledTimes(1);
      expect(lock.isLocked()).toBe(true);

      settleMutation?.();
      expect(lock.isLocked()).toBe(false);

      const retryAccepted = triggerLockedMutation(lock, false, mutateSpy);
      expect(retryAccepted).toBe(true);
      expect(mutateSpy).toHaveBeenCalledTimes(2);
    });

    it("refuses to acquire when mutation.isPending is already true", () => {
      const lock = createSubmitLock();
      const mutateSpy = vi.fn();

      expect(triggerLockedMutation(lock, true, mutateSpy)).toBe(false);
      expect(mutateSpy).not.toHaveBeenCalled();
      expect(lock.isLocked()).toBe(false);
    });

    it("releases the lock immediately if the synchronous trigger throws", () => {
      const lock = createSubmitLock();

      expect(() =>
        triggerLockedMutation(lock, false, () => {
          throw new Error("sync validation error");
        }),
      ).toThrow("sync validation error");

      expect(lock.isLocked()).toBe(false);
    });
  });

  describe("PayloadIdempotencyTracker", () => {
    it("reuses the exact same Idempotency-Key across retries until reset() is called on success", () => {
      const tracker = new PayloadIdempotencyTracker();
      let counter = 0;
      const nextKey = () => `idem-key-${++counter}`;

      const payload = { customerId: "cust-1", pointsDelta: "50", notes: "Promo bonus" };
      const firstAttemptKey = tracker.getKey("adjust-points", payload, nextKey);
      const retryAttemptKey = tracker.getKey("adjust-points", { ...payload }, nextKey);

      expect(firstAttemptKey).toBe("idem-key-1");
      expect(retryAttemptKey).toBe("idem-key-1");

      const modifiedPayloadKey = tracker.getKey(
        "adjust-points",
        { ...payload, pointsDelta: "75" },
        nextKey,
      );
      expect(modifiedPayloadKey).toBe("idem-key-2");

      tracker.reset("adjust-points");
      const postSuccessKey = tracker.getKey(
        "adjust-points",
        { ...payload, pointsDelta: "75" },
        nextKey,
      );
      expect(postSuccessKey).toBe("idem-key-3");
    });
  });
});
