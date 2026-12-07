import type { Prisma } from "../../../generated/prisma-platform/client.js";

export const STAFF_MAX_FAILED_ATTEMPTS = 5;
export const STAFF_LOCKOUT_MINUTES = 15;
export const PROGRESSIVE_LOCKOUT_TIER2_MINUTES = 60;
export const PROGRESSIVE_LOCKOUT_TIER3_MINUTES = 24 * 60;

export function isUserCurrentlyLocked(lockedUntil: Date | null): boolean {
  return lockedUntil !== null && lockedUntil.getTime() > Date.now();
}

/**
 * Computes progressive lockout state (`AUD-P2-03`).
 * Failed attempts are NEVER reset back to 0 merely because an earlier `lockedUntil` elapsed;
 * only a verified credential or explicit admin unlock clears `failedAttempts`.
 */
export function computeNextFailedLoginState(
  currentFailedAttempts: number,
  _lockedUntil: Date | null,
  now = new Date(),
  baseMaxAttempts = STAFF_MAX_FAILED_ATTEMPTS,
  baseLockMinutes = STAFF_LOCKOUT_MINUTES,
): {
  readonly failedAttempts: number;
  readonly lockedUntil: Date | null;
  readonly lockMinutes: number;
} {
  const safeCurrent =
    Number.isFinite(currentFailedAttempts) && currentFailedAttempts > 0
      ? Math.floor(currentFailedAttempts)
      : 0;
  const nextAttempts = safeCurrent + 1;

  if (nextAttempts < baseMaxAttempts) {
    return {
      failedAttempts: nextAttempts,
      lockedUntil: null,
      lockMinutes: 0,
    };
  }

  let lockMinutes = baseLockMinutes;
  if (nextAttempts >= baseMaxAttempts * 3) {
    lockMinutes = Math.max(baseLockMinutes, PROGRESSIVE_LOCKOUT_TIER3_MINUTES);
  } else if (nextAttempts >= baseMaxAttempts * 2) {
    lockMinutes = Math.max(baseLockMinutes, PROGRESSIVE_LOCKOUT_TIER2_MINUTES);
  }

  return {
    failedAttempts: nextAttempts,
    lockedUntil: new Date(now.getTime() + lockMinutes * 60 * 1000),
    lockMinutes,
  };
}

/**
 * Atomically increments failed verification attempts on `platform.users` with progressive
 * lockout tiers (`15m` at >=5, `60m` at >=10, `24h` at >=15).
 */
export async function recordUserFailedAttemptInTx(
  tx: Prisma.TransactionClient,
  userId: string,
  maxAttempts = STAFF_MAX_FAILED_ATTEMPTS,
  lockMinutes = STAFF_LOCKOUT_MINUTES,
): Promise<boolean> {
  const tier2Threshold = maxAttempts * 2;
  const tier3Threshold = maxAttempts * 3;
  const tier2Minutes = Math.max(lockMinutes, PROGRESSIVE_LOCKOUT_TIER2_MINUTES);
  const tier3Minutes = Math.max(lockMinutes, PROGRESSIVE_LOCKOUT_TIER3_MINUTES);

  const rows = await tx.$queryRaw<Array<{ is_locked: boolean }>>`
    UPDATE "platform"."users"
    SET
      "failed_login_attempts" = "failed_login_attempts" + 1,
      "locked_until" = CASE
        WHEN ("failed_login_attempts" + 1) >= ${tier3Threshold}::int
          THEN now() + (${tier3Minutes}::int * interval '1 minute')
        WHEN ("failed_login_attempts" + 1) >= ${tier2Threshold}::int
          THEN now() + (${tier2Minutes}::int * interval '1 minute')
        WHEN ("failed_login_attempts" + 1) >= ${maxAttempts}::int
          THEN now() + (${lockMinutes}::int * interval '1 minute')
        ELSE NULL
      END,
      "updated_at" = now()
    WHERE "id" = ${userId}::uuid
    RETURNING ("locked_until" IS NOT NULL) AS is_locked
  `;
  return Boolean(rows[0]?.is_locked);
}
