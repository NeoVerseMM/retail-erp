-- Hardening migration for Simple Cash Count Only:
-- Backfill review_decision for legacy REVIEWED sessions and strengthen protect_cashier_session_immutability()

UPDATE "business"."cashier_sessions"
SET "review_decision" = 'APPROVED'
WHERE "status" = 'REVIEWED'::"business"."CashierSessionStatus"
  AND "review_decision" IS NULL;

CREATE OR REPLACE FUNCTION "business"."protect_cashier_session_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Cashier sessions cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."cash_drawer_id" IS DISTINCT FROM OLD."cash_drawer_id"
     OR NEW."pos_terminal_id" IS DISTINCT FROM OLD."pos_terminal_id"
     OR NEW."session_number" IS DISTINCT FROM OLD."session_number"
     OR NEW."business_date" IS DISTINCT FROM OLD."business_date"
     OR NEW."cashier_user_id" IS DISTINCT FROM OLD."cashier_user_id"
     OR NEW."cashier_membership_id" IS DISTINCT FROM OLD."cashier_membership_id"
     OR NEW."opened_at" IS DISTINCT FROM OLD."opened_at"
     OR NEW."opening_float" IS DISTINCT FROM OLD."opening_float"
     OR NEW."opening_note" IS DISTINCT FROM OLD."opening_note"
     OR NEW."float_override_reason" IS DISTINCT FROM OLD."float_override_reason"
     OR NEW."handover_from_session_id" IS DISTINCT FROM OLD."handover_from_session_id"
     OR NEW."handover_expected_amount" IS DISTINCT FROM OLD."handover_expected_amount"
     OR NEW."handover_acknowledged_by_incoming_at" IS DISTINCT FROM OLD."handover_acknowledged_by_incoming_at"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
  THEN
    RAISE EXCEPTION 'Opening identity and float fields on cashier_sessions are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."opening_count_id" IS NOT NULL AND NEW."opening_count_id" IS DISTINCT FROM OLD."opening_count_id" THEN
    RAISE EXCEPTION 'opening_count_id on cashier_sessions is immutable once set.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."closing_count_id" IS NOT NULL AND NEW."closing_count_id" IS DISTINCT FROM OLD."closing_count_id" THEN
    RAISE EXCEPTION 'closing_count_id on cashier_sessions is immutable once set.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" IN ('CLOSED', 'REVIEWED', 'REJECTED') AND NEW."status" = 'OPEN' THEN
    RAISE EXCEPTION 'Closed cashier sessions cannot transition back to OPEN.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."closed_at" IS NOT NULL THEN
    IF NEW."close_reason" IS DISTINCT FROM OLD."close_reason"
       OR NEW."closed_at" IS DISTINCT FROM OLD."closed_at"
       OR NEW."closed_by_id" IS DISTINCT FROM OLD."closed_by_id"
       OR NEW."closing_note" IS DISTINCT FROM OLD."closing_note"
       OR NEW."handover_acknowledged_by_outgoing_at" IS DISTINCT FROM OLD."handover_acknowledged_by_outgoing_at"
       OR NEW."designated_next_float" IS DISTINCT FROM OLD."designated_next_float"
    THEN
      RAISE EXCEPTION 'Close metadata on cashier_sessions cannot be modified once closed.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
