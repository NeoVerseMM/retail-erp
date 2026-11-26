-- Phase 2A: POS PIN sessions on platform refresh tokens

ALTER TABLE "platform"."auth_refresh_tokens"
  ADD COLUMN "session_kind" VARCHAR(16) NOT NULL DEFAULT 'PASSWORD',
  ADD COLUMN "pos_terminal_id" UUID;

ALTER TABLE "platform"."auth_refresh_tokens"
  ADD CONSTRAINT "auth_refresh_tokens_session_kind_check"
  CHECK ("session_kind" IN ('PASSWORD', 'POS_PIN'));
