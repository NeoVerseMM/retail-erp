-- Simple Cash Count Only: remove mandatory denomination workflow while preserving all historical tables/rows
-- Add REJECTED session status, default drawer opening float, carry-forward metadata, handover acknowledgements & review decisions

ALTER TYPE "business"."CashierSessionStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

ALTER TABLE "business"."cash_drawers"
  ADD COLUMN "default_opening_float" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD CONSTRAINT "cash_drawers_default_opening_float_chk" CHECK ("default_opening_float" >= 0);

ALTER TABLE "business"."cashier_sessions"
  ADD COLUMN "opening_note" TEXT,
  ADD COLUMN "designated_next_float" DECIMAL(18,2),
  ADD COLUMN "float_override_reason" TEXT,
  ADD COLUMN "closing_note" TEXT,
  ADD COLUMN "handover_expected_amount" DECIMAL(18,2),
  ADD COLUMN "handover_acknowledged_by_outgoing_at" TIMESTAMPTZ(6),
  ADD COLUMN "handover_acknowledged_by_incoming_at" TIMESTAMPTZ(6),
  ADD COLUMN "review_decision" VARCHAR(16),
  ADD CONSTRAINT "cashier_sessions_designated_next_float_chk"
    CHECK ("designated_next_float" IS NULL OR "designated_next_float" >= 0),
  ADD CONSTRAINT "cashier_sessions_handover_expected_amount_chk"
    CHECK ("handover_expected_amount" IS NULL OR "handover_expected_amount" >= 0),
  ADD CONSTRAINT "cashier_sessions_review_decision_chk"
    CHECK ("review_decision" IS NULL OR "review_decision" IN ('APPROVED', 'REJECTED'));
