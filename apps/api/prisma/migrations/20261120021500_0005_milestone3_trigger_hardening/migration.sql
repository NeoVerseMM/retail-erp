-- Forward-only Milestone 3 trigger hardening (MEDIUM-01 & LOW-01)
-- 1. Prevent reparenting invoice_items / invoice_discounts across invoices or tenants on UPDATE,
--    and validate OLD parent status on UPDATE/DELETE as well as NEW parent status on INSERT/UPDATE.
CREATE OR REPLACE FUNCTION "business"."enforce_invoice_child_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status "business"."InvoiceStatus";
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
       OR NEW."invoice_id" IS DISTINCT FROM OLD."invoice_id"
    THEN
      RAISE EXCEPTION 'Invoice lines and discounts cannot be reparented across invoices or tenants.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT "status"
    INTO v_status
    FROM "business"."invoices"
    WHERE "tenant_id" = OLD."tenant_id"
      AND "id" = OLD."invoice_id";

    IF v_status IS NULL OR v_status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Invoice lines and discounts are immutable once the invoice leaves DRAFT status.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT "status"
    INTO v_status
    FROM "business"."invoices"
    WHERE "tenant_id" = NEW."tenant_id"
      AND "id" = NEW."invoice_id";

    IF v_status IS NULL OR v_status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Invoice lines and discounts are immutable once the invoice leaves DRAFT status.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- 2. Freeze "notes" on FINALIZED/MIGRATED invoices and POSTED payments (LOW-01)
CREATE OR REPLACE FUNCTION "business"."enforce_invoice_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Only DRAFT invoices may be deleted (status=%).', OLD."status"
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD."status" = 'VOIDED' THEN
    RAISE EXCEPTION 'VOIDED invoices are strictly immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" IN ('FINALIZED', 'MIGRATED') THEN
    IF NEW."id" IS DISTINCT FROM OLD."id"
       OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
       OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
       OR NEW."customer_id" IS DISTINCT FROM OLD."customer_id"
       OR NEW."sale_id" IS DISTINCT FROM OLD."sale_id"
       OR NEW."invoice_number" IS DISTINCT FROM OLD."invoice_number"
       OR NEW."original_invoice_number" IS DISTINCT FROM OLD."original_invoice_number"
       OR NEW."source_type" IS DISTINCT FROM OLD."source_type"
       OR NEW."issued_at" IS DISTINCT FROM OLD."issued_at"
       OR NEW."due_at" IS DISTINCT FROM OLD."due_at"
       OR NEW."finalized_at" IS DISTINCT FROM OLD."finalized_at"
       OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal"
       OR NEW."discount_total" IS DISTINCT FROM OLD."discount_total"
       OR NEW."tax_total" IS DISTINCT FROM OLD."tax_total"
       OR NEW."grand_total" IS DISTINCT FROM OLD."grand_total"
       OR NEW."notes" IS DISTINCT FROM OLD."notes"
       OR NEW."import_batch_id" IS DISTINCT FROM OLD."import_batch_id"
       OR NEW."import_source" IS DISTINCT FROM OLD."import_source"
       OR NEW."imported_by_id" IS DISTINCT FROM OLD."imported_by_id"
       OR NEW."attachment_id" IS DISTINCT FROM OLD."attachment_id"
       OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
       OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
    THEN
      RAISE EXCEPTION 'Commercial fields on finalized/migrated invoices are immutable.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW."status" IS DISTINCT FROM OLD."status" THEN
      IF NOT (
        OLD."status" = 'FINALIZED'
        AND NEW."status" = 'VOIDED'
        AND OLD."paid_total" = 0
        AND OLD."returned_total" = 0
        AND NEW."paid_total" = 0
        AND NEW."returned_total" = 0
        AND NEW."credited_total" = 0
        AND NEW."outstanding_amount" = 0
        AND NEW."voided_at" IS NOT NULL
        AND NEW."voided_by_id" IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'Invalid status transition on finalized/migrated invoice.'
          USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NEW."voided_at" IS DISTINCT FROM OLD."voided_at"
         OR NEW."voided_by_id" IS DISTINCT FROM OLD."voided_by_id"
         OR NEW."void_reason" IS DISTINCT FROM OLD."void_reason"
      THEN
        RAISE EXCEPTION 'Void metadata cannot be modified without VOIDED transition.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "business"."enforce_payment_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Records in business.payments cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'REVERSED' THEN
    RAISE EXCEPTION 'REVERSED payments are strictly immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."customer_id" IS DISTINCT FROM OLD."customer_id"
     OR NEW."payment_number" IS DISTINCT FROM OLD."payment_number"
     OR NEW."payment_method" IS DISTINCT FROM OLD."payment_method"
     OR NEW."amount" IS DISTINCT FROM OLD."amount"
     OR NEW."credit_usages_json" IS DISTINCT FROM OLD."credit_usages_json"
     OR NEW."paid_at" IS DISTINCT FROM OLD."paid_at"
     OR NEW."reference_no" IS DISTINCT FROM OLD."reference_no"
     OR NEW."notes" IS DISTINCT FROM OLD."notes"
     OR NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
  THEN
    RAISE EXCEPTION 'Commercial fields on business.payments are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    IF NOT (
      OLD."status" = 'POSTED'
      AND NEW."status" = 'REVERSED'
      AND NEW."unallocated_amount" = 0
      AND NEW."reversed_at" IS NOT NULL
      AND NEW."reversed_by_id" IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Invalid payment status transition.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW."reversed_at" IS DISTINCT FROM OLD."reversed_at"
       OR NEW."reversed_by_id" IS DISTINCT FROM OLD."reversed_by_id"
       OR NEW."reversal_reason" IS DISTINCT FROM OLD."reversal_reason"
    THEN
      RAISE EXCEPTION 'Reversal metadata requires REVERSED status transition.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
