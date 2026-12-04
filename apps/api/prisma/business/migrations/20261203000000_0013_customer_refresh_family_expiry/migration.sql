-- Security & Auth Hardening: absolute 30-day refresh token family expiry

ALTER TABLE "business"."customer_refresh_tokens"
  ADD COLUMN IF NOT EXISTS "family_expires_at" TIMESTAMPTZ(6) NOT NULL DEFAULT (now() + interval '30 days');
