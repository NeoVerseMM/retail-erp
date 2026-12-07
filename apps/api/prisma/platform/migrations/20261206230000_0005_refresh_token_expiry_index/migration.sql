-- Phase 4 (AUD-P1-06): Additive index on platform.auth_refresh_tokens(expires_at)
-- Supports bounded expired refresh-token cleanup sweeps without sequential table scans.

CREATE INDEX IF NOT EXISTS "auth_refresh_tokens_expires_at_idx"
  ON "platform"."auth_refresh_tokens"("expires_at");
