-- Forward hardening migration: re-run 0008 (purchases approval) and 0011 (cashier_sessions review_decision)
-- backfills with NO FORCE ROW LEVEL SECURITY so table-owner migrations are not silently filtered by RLS.

ALTER TABLE "business"."purchases" NO FORCE ROW LEVEL SECURITY;

UPDATE "business"."purchases"
SET
  "approved_by_id" = "created_by_id",
  "approved_at" = "created_at"
WHERE "status" IN (
  'PARTIALLY_RECEIVED'::"business"."PurchaseStatus",
  'RECEIVED'::"business"."PurchaseStatus"
)
AND "approved_at" IS NULL;

ALTER TABLE "business"."purchases" FORCE ROW LEVEL SECURITY;

ALTER TABLE "business"."cashier_sessions" NO FORCE ROW LEVEL SECURITY;

UPDATE "business"."cashier_sessions"
SET "review_decision" = 'APPROVED'
WHERE "status" = 'REVIEWED'::"business"."CashierSessionStatus"
  AND "review_decision" IS NULL;

ALTER TABLE "business"."cashier_sessions" FORCE ROW LEVEL SECURITY;
