import { describe, expect, it } from "vitest";
import { computeNextFailedLoginState, isUserCurrentlyLocked } from "./user-lockout.util.js";

describe("user-lockout progressive tiers (AUD-P2-03)", () => {
  const baseNow = new Date("2026-12-06T12:00:00.000Z");

  it("keeps account unlocked below 5 failed attempts and locks for 15m on 5th failure", () => {
    for (let current = 0; current < 4; current += 1) {
      const next = computeNextFailedLoginState(current, null, baseNow);
      expect(next).toEqual({
        failedAttempts: current + 1,
        lockedUntil: null,
        lockMinutes: 0,
      });
    }

    const fifth = computeNextFailedLoginState(4, null, baseNow);
    expect(fifth.failedAttempts).toBe(5);
    expect(fifth.lockMinutes).toBe(15);
    expect(fifth.lockedUntil?.toISOString()).toBe("2026-12-06T12:15:00.000Z");
  });

  it("never resets failedAttempts when an earlier lockedUntil has expired and escalates 15m -> 60m -> 24h", () => {
    const expiredLock = new Date(baseNow.getTime() - 20 * 60_000);
    expect(isUserCurrentlyLocked(expiredLock)).toBe(false);

    // 6th failure after the 15m lock expired MUST NOT reset back to 1
    const sixth = computeNextFailedLoginState(5, expiredLock, baseNow);
    expect(sixth.failedAttempts).toBe(6);
    expect(sixth.lockMinutes).toBe(15);
    expect(sixth.lockedUntil?.toISOString()).toBe("2026-12-06T12:15:00.000Z");

    // 10th failure escalates to 60m (Tier 2)
    const tenth = computeNextFailedLoginState(9, expiredLock, baseNow);
    expect(tenth.failedAttempts).toBe(10);
    expect(tenth.lockMinutes).toBe(60);
    expect(tenth.lockedUntil?.toISOString()).toBe("2026-12-06T13:00:00.000Z");

    // 15th failure escalates to 1440m / 24h (Tier 3)
    const fifteenth = computeNextFailedLoginState(14, expiredLock, baseNow);
    expect(fifteenth.failedAttempts).toBe(15);
    expect(fifteenth.lockMinutes).toBe(1440);
    expect(fifteenth.lockedUntil?.toISOString()).toBe("2026-12-07T12:00:00.000Z");
  });
});
