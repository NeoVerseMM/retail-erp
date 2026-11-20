-- CreateEnum
CREATE TYPE "business"."LoyaltyRuleType" AS ENUM ('EARN_ON_PAID', 'REDEEM_VALUE', 'BONUS');

-- CreateEnum
CREATE TYPE "business"."LoyaltyTxType" AS ENUM ('EARN', 'REDEEM', 'EXPIRE', 'REVERSE', 'ADJUST');

-- CreateEnum
CREATE TYPE "business"."ImportBatchType" AS ENUM ('PRODUCTS', 'OPENING_STOCK', 'CUSTOMERS', 'HISTORICAL_INVOICES');

-- CreateEnum
CREATE TYPE "business"."ImportBatchStatus" AS ENUM ('PREVIEWED', 'COMMITTED', 'FAILED');

-- AlterTable
ALTER TABLE "business"."sales_returns" ADD COLUMN     "loyalty_refund_deduction" DECIMAL(18,4) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "business"."loyalty_programs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "points_currency_ratio" DECIMAL(18,4) NOT NULL DEFAULT 1,
    "expiry_days" INTEGER,
    "allow_negative_clawback" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."loyalty_rules" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "rule_type" "business"."LoyaltyRuleType" NOT NULL,
    "min_eligible_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "points_per_unit" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "max_redeem_percent" DECIMAL(5,2) NOT NULL DEFAULT 100,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."loyalty_accounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "current_balance" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "lifetime_earned" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "lifetime_redeemed" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."loyalty_transactions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "tx_type" "business"."LoyaltyTxType" NOT NULL,
    "points_delta" DECIMAL(18,4) NOT NULL,
    "balance_after" DECIMAL(18,4) NOT NULL,
    "reference_type" VARCHAR(64) NOT NULL,
    "reference_id" UUID,
    "notes" TEXT,
    "idempotency_key" VARCHAR(128),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."loyalty_point_lots" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "earn_transaction_id" UUID NOT NULL,
    "earned_points" DECIMAL(18,4) NOT NULL,
    "remaining_points" DECIMAL(18,4) NOT NULL,
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_point_lots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."import_batches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "import_type" "business"."ImportBatchType" NOT NULL,
    "attachment_id" UUID,
    "filename" VARCHAR(255) NOT NULL,
    "status" "business"."ImportBatchStatus" NOT NULL DEFAULT 'PREVIEWED',
    "total_rows" INTEGER NOT NULL,
    "valid_rows" INTEGER NOT NULL,
    "error_summary" JSONB,
    "preview_data" JSONB,
    "imported_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committed_at" TIMESTAMPTZ(6),

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "loyalty_programs_tenant_id_is_active_idx" ON "business"."loyalty_programs"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_programs_tenant_id_id_key" ON "business"."loyalty_programs"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "loyalty_rules_tenant_id_program_id_is_active_idx" ON "business"."loyalty_rules"("tenant_id", "program_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_rules_tenant_id_id_key" ON "business"."loyalty_rules"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "loyalty_accounts_tenant_id_program_id_idx" ON "business"."loyalty_accounts"("tenant_id", "program_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_accounts_tenant_id_id_key" ON "business"."loyalty_accounts"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_accounts_tenant_id_customer_id_key" ON "business"."loyalty_accounts"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_accounts_tenant_id_id_customer_id_key" ON "business"."loyalty_accounts"("tenant_id", "id", "customer_id");

-- CreateIndex
CREATE INDEX "loyalty_transactions_tenant_id_customer_id_created_at_idx" ON "business"."loyalty_transactions"("tenant_id", "customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "loyalty_transactions_tenant_id_account_id_created_at_idx" ON "business"."loyalty_transactions"("tenant_id", "account_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "loyalty_transactions_tenant_id_reference_type_reference_id_idx" ON "business"."loyalty_transactions"("tenant_id", "reference_type", "reference_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_transactions_tenant_id_id_key" ON "business"."loyalty_transactions"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "loyalty_point_lots_tenant_id_account_id_expires_at_remainin_idx" ON "business"."loyalty_point_lots"("tenant_id", "account_id", "expires_at", "remaining_points");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_point_lots_tenant_id_id_key" ON "business"."loyalty_point_lots"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "import_batches_tenant_id_import_type_created_at_idx" ON "business"."import_batches"("tenant_id", "import_type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "import_batches_tenant_id_status_idx" ON "business"."import_batches"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "import_batches_tenant_id_id_key" ON "business"."import_batches"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_import_batch_id_fkey" FOREIGN KEY ("tenant_id", "import_batch_id") REFERENCES "business"."import_batches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_programs" ADD CONSTRAINT "loyalty_programs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_rules" ADD CONSTRAINT "loyalty_rules_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_rules" ADD CONSTRAINT "loyalty_rules_tenant_id_program_id_fkey" FOREIGN KEY ("tenant_id", "program_id") REFERENCES "business"."loyalty_programs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_tenant_id_program_id_fkey" FOREIGN KEY ("tenant_id", "program_id") REFERENCES "business"."loyalty_programs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_tenant_id_account_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "account_id", "customer_id") REFERENCES "business"."loyalty_accounts"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_point_lots" ADD CONSTRAINT "loyalty_point_lots_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_point_lots" ADD CONSTRAINT "loyalty_point_lots_tenant_id_account_id_fkey" FOREIGN KEY ("tenant_id", "account_id") REFERENCES "business"."loyalty_accounts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."loyalty_point_lots" ADD CONSTRAINT "loyalty_point_lots_tenant_id_earn_transaction_id_fkey" FOREIGN KEY ("tenant_id", "earn_transaction_id") REFERENCES "business"."loyalty_transactions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."import_batches" ADD CONSTRAINT "import_batches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."import_batches" ADD CONSTRAINT "import_batches_tenant_id_attachment_id_fkey" FOREIGN KEY ("tenant_id", "attachment_id") REFERENCES "business"."file_attachments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Milestone 4 Constraints, Partial Unique Indexes, RLS & Immutability Hardening
-- =============================================================================

ALTER TABLE "business"."sales_returns"
  ADD CONSTRAINT "sales_returns_loyalty_refund_deduction_check" CHECK (
    "loyalty_refund_deduction" >= 0
    AND "loyalty_refund_deduction" <= "net_settlement_amount"
  );

ALTER TABLE "business"."loyalty_programs"
  ADD CONSTRAINT "loyalty_programs_values_check" CHECK (
    "points_currency_ratio" > 0
    AND ("expiry_days" IS NULL OR "expiry_days" > 0)
  );

ALTER TABLE "business"."loyalty_rules"
  ADD CONSTRAINT "loyalty_rules_values_check" CHECK (
    "min_eligible_amount" >= 0
    AND "points_per_unit" >= 0
    AND "max_redeem_percent" BETWEEN 0 AND 100
  );

ALTER TABLE "business"."loyalty_accounts"
  ADD CONSTRAINT "loyalty_accounts_lifetimes_non_negative_check" CHECK (
    "lifetime_earned" >= 0
    AND "lifetime_redeemed" >= 0
  );

ALTER TABLE "business"."loyalty_transactions"
  ADD CONSTRAINT "loyalty_transactions_delta_nonzero_check" CHECK ("points_delta" <> 0);

ALTER TABLE "business"."loyalty_point_lots"
  ADD CONSTRAINT "loyalty_point_lots_points_check" CHECK (
    "earned_points" > 0
    AND "remaining_points" >= 0
    AND "remaining_points" <= "earned_points"
  );

ALTER TABLE "business"."import_batches"
  ADD CONSTRAINT "import_batches_row_counts_check" CHECK (
    "total_rows" >= 0
    AND "valid_rows" >= 0
    AND "valid_rows" <= "total_rows"
  );

CREATE UNIQUE INDEX "loyalty_programs_one_active_per_tenant_idx"
  ON "business"."loyalty_programs"("tenant_id")
  WHERE "is_active" = true;

CREATE UNIQUE INDEX "loyalty_transactions_idempotency_key_idx"
  ON "business"."loyalty_transactions"("tenant_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

-- Enable & Force Row Level Security
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'loyalty_programs',
      'loyalty_rules',
      'loyalty_accounts',
      'loyalty_transactions',
      'loyalty_point_lots',
      'import_batches'
    ])
  LOOP
    EXECUTE format('ALTER TABLE "business".%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE "business".%I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END
$$;

-- Pattern A: Staff / System Isolation
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'loyalty_programs',
      'loyalty_rules',
      'loyalty_point_lots',
      'import_batches'
    ])
  LOOP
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

-- Pattern C: Portal-Readable Loyalty Ledger & Balance (SELECT-only for CUSTOMER)
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'loyalty_accounts',
      'loyalty_transactions'
    ])
  LOOP
    EXECUTE format($pol$
      CREATE POLICY base_tenant_select ON "business".%I
        FOR SELECT
        USING (
          "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        );

      CREATE POLICY customer_restrictive_select ON "business".%I
        AS RESTRICTIVE
        FOR SELECT
        USING (
          NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
          OR (
            NULLIF(current_setting('app.actor_type', true), '') = 'CUSTOMER'
            AND "customer_id" = NULLIF(current_setting('app.current_customer_id', true), '')::uuid
          )
        );

      CREATE POLICY staff_insert_isolation ON "business".%I
        FOR INSERT
        WITH CHECK (
          "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
        );

      CREATE POLICY staff_update_isolation ON "business".%I
        FOR UPDATE
        USING (
          "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
        )
        WITH CHECK (
          "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
        );

      CREATE POLICY staff_delete_isolation ON "business".%I
        FOR DELETE
        USING (
          "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
          AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
        );
    $pol$, tbl, tbl, tbl, tbl, tbl);
  END LOOP;
END
$$;

-- Append-Only Loyalty Transactions Trigger
CREATE TRIGGER "loyalty_transactions_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."loyalty_transactions"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

-- Least-Privilege Revocations on Append-Only / Non-Deletable Loyalty Tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    REVOKE UPDATE, DELETE ON TABLE "business"."loyalty_transactions" FROM retail_erp_app;
    REVOKE DELETE ON TABLE "business"."loyalty_point_lots" FROM retail_erp_app;
  END IF;
END
$$;
