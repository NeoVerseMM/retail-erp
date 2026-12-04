-- Security & Auth Hardening: token_version, last_totp_counter, family_expires_at

ALTER TABLE "platform"."users"
  ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "last_totp_counter" BIGINT;

ALTER TABLE "platform"."auth_refresh_tokens"
  ADD COLUMN IF NOT EXISTS "family_expires_at" TIMESTAMPTZ(6) NOT NULL DEFAULT (now() + interval '30 days');
