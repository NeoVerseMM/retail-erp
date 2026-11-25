import type { Prisma } from "../../../generated/prisma-platform/client.js";

export const STAFF_MAX_FAILED_ATTEMPTS = 5;
export const STAFF_LOCKOUT_MINUTES = 15;

export function isUserCurrentlyLocked(lockedUntil: Date | null): boolean {
  return lockedUntil !== null && lockedUntil.getTime() > Date.now();
}

/**
 * Atomically increments failed verification attempts on `platform.users` and locks the
 * account for `lockMinutes` once `maxAttempts` consecutive failures occur.
 */
export async function recordUserFailedAttemptInTx(
  tx: Prisma.TransactionClient,
  userId: string,
  maxAttempts = STAFF_MAX_FAILED_ATTEMPTS,
  lockMinutes = STAFF_LOCKOUT_MINUTES,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ is_locked: boolean }>>`
    UPDATE "platform"."users"
    SET
      "failed_login_attempts" = CASE
        WHEN "locked_until" IS NOT NULL AND "locked_until" <= now() THEN 1
        ELSE "failed_login_attempts" + 1
      END,
      "locked_until" = CASE
        WHEN (
          CASE
            WHEN "locked_until" IS NOT NULL AND "locked_until" <= now() THEN 1
            ELSE "failed_login_attempts" + 1
          END
        ) >= ${maxAttempts}::int
          THEN now() + (${lockMinutes}::int * interval '1 minute')
        ELSE NULL
      END,
      "updated_at" = now()
    WHERE "id" = ${userId}::uuid
    RETURNING ("locked_until" IS NOT NULL) AS is_locked
  `;
  return Boolean(rows[0]?.is_locked);
}
