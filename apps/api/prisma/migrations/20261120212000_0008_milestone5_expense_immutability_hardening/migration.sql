-- =============================================================================
-- Milestone 5 Security Hardening Patch (LOW-01):
-- Enforce complete column freeze on posted expenses, block void metadata on
-- POSTED rows, block attachment modification during VOIDED transitions, and
-- require void_reason IS NULL for POSTED rows.
-- =============================================================================

ALTER TABLE "business"."expenses"
  DROP CONSTRAINT "expenses_status_void_consistency_chk";

ALTER TABLE "business"."expenses"
  ADD CONSTRAINT "expenses_status_void_consistency_chk" CHECK (
    (
      "status" = 'POSTED'
      AND "voided_at" IS NULL
      AND "voided_by_id" IS NULL
      AND "void_reason" IS NULL
    )
    OR (
      "status" = 'VOIDED'
      AND "voided_at" IS NOT NULL
      AND "voided_by_id" IS NOT NULL
      AND "void_reason" IS NOT NULL
      AND length(trim("void_reason")) > 0
    )
  );

CREATE OR REPLACE FUNCTION "business"."protect_expense_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Expenses are immutable and cannot be deleted; void instead.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'VOIDED' THEN
    RAISE EXCEPTION 'Voided expenses cannot be modified.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."category_id" IS DISTINCT FROM OLD."category_id"
     OR NEW."expense_number" IS DISTINCT FROM OLD."expense_number"
     OR NEW."amount" IS DISTINCT FROM OLD."amount"
     OR NEW."incurred_at" IS DISTINCT FROM OLD."incurred_at"
     OR NEW."description" IS DISTINCT FROM OLD."description"
     OR NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
    RAISE EXCEPTION 'Commercial expense fields cannot be modified after posting; void instead.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."attachment_id" IS NOT NULL AND NEW."attachment_id" IS DISTINCT FROM OLD."attachment_id" THEN
    RAISE EXCEPTION 'Existing expense attachment cannot be overwritten.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" = 'VOIDED' AND NEW."attachment_id" IS DISTINCT FROM OLD."attachment_id" THEN
    RAISE EXCEPTION 'Expense attachment cannot be modified while voiding.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" = 'POSTED' AND (
       NEW."voided_at" IS NOT NULL
       OR NEW."voided_by_id" IS NOT NULL
       OR NEW."void_reason" IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Posted expenses cannot carry void metadata.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END
$$;
