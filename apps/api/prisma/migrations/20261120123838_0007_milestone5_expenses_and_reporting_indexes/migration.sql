-- CreateEnum
CREATE TYPE "business"."ExpenseStatus" AS ENUM ('POSTED', 'VOIDED');

-- CreateTable
CREATE TABLE "business"."expense_categories" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."expenses" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "expense_number" VARCHAR(64) NOT NULL,
    "status" "business"."ExpenseStatus" NOT NULL DEFAULT 'POSTED',
    "amount" DECIMAL(18,4) NOT NULL,
    "incurred_at" TIMESTAMPTZ(6) NOT NULL,
    "description" TEXT,
    "attachment_id" UUID,
    "idempotency_key" VARCHAR(128),
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_id" UUID,
    "void_reason" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expense_categories_tenant_id_is_active_idx" ON "business"."expense_categories"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_tenant_id_id_key" ON "business"."expense_categories"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_tenant_id_name_key" ON "business"."expense_categories"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "expenses_tenant_id_branch_id_incurred_at_idx" ON "business"."expenses"("tenant_id", "branch_id", "incurred_at" DESC);

-- CreateIndex
CREATE INDEX "expenses_tenant_id_category_id_incurred_at_idx" ON "business"."expenses"("tenant_id", "category_id", "incurred_at" DESC);

-- CreateIndex
CREATE INDEX "expenses_tenant_id_status_incurred_at_idx" ON "business"."expenses"("tenant_id", "status", "incurred_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "expenses_tenant_id_id_key" ON "business"."expenses"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_tenant_id_expense_number_key" ON "business"."expenses"("tenant_id", "expense_number");

-- CreateIndex
CREATE INDEX "inventory_movements_tenant_id_movement_type_created_at_idx" ON "business"."inventory_movements"("tenant_id", "movement_type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "loyalty_transactions_tenant_id_tx_type_created_at_idx" ON "business"."loyalty_transactions"("tenant_id", "tx_type", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "business"."expense_categories" ADD CONSTRAINT "expense_categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."expenses" ADD CONSTRAINT "expenses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."expenses" ADD CONSTRAINT "expenses_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."expenses" ADD CONSTRAINT "expenses_tenant_id_category_id_fkey" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "business"."expense_categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."expenses" ADD CONSTRAINT "expenses_tenant_id_attachment_id_fkey" FOREIGN KEY ("tenant_id", "attachment_id") REFERENCES "business"."file_attachments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Milestone 5 Hardening: CHECK constraints, partial indexes, RLS, immutability
-- =============================================================================

ALTER TABLE "business"."expenses"
  ADD CONSTRAINT "expenses_amount_positive_chk" CHECK ("amount" > 0),
  ADD CONSTRAINT "expenses_status_void_consistency_chk" CHECK (
    ("status" = 'POSTED' AND "voided_at" IS NULL AND "voided_by_id" IS NULL)
    OR (
      "status" = 'VOIDED'
      AND "voided_at" IS NOT NULL
      AND "voided_by_id" IS NOT NULL
      AND "void_reason" IS NOT NULL
      AND length(trim("void_reason")) > 0
    )
  );

CREATE UNIQUE INDEX "expenses_idempotency_key_idx"
  ON "business"."expenses"("tenant_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

-- Partial Reporting Indexes (AR / AP Aging)
CREATE INDEX "invoices_tenant_id_status_due_at_open_idx"
  ON "business"."invoices"("tenant_id", "status", "due_at")
  WHERE "outstanding_amount" > 0;

CREATE INDEX "purchases_tenant_id_status_due_at_open_idx"
  ON "business"."purchases"("tenant_id", "status", "due_at")
  WHERE "outstanding_amount" > 0;

-- Enable & Force Row Level Security (Pattern A: Staff/System Tenant Isolation)
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY['expense_categories', 'expenses'])
  LOOP
    EXECUTE format('ALTER TABLE "business".%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE "business".%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format($pol$
      CREATE POLICY staff_tenant_isolation ON "business".%I
        FOR ALL
        USING (
          "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
        )
        WITH CHECK (
          "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
        )
    $pol$, tbl);
  END LOOP;
END
$$;

-- Expense Immutability Trigger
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
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
    RAISE EXCEPTION 'Commercial expense fields cannot be modified after posting; void instead.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."attachment_id" IS NOT NULL AND NEW."attachment_id" IS DISTINCT FROM OLD."attachment_id" THEN
    RAISE EXCEPTION 'Existing expense attachment cannot be overwritten.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER "expenses_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."expenses"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_expense_immutability"();

-- Least-Privilege Revocation on Expenses
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    REVOKE DELETE ON TABLE "business"."expenses" FROM retail_erp_app;
  END IF;
END
$$;
