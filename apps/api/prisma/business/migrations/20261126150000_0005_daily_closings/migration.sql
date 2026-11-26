-- Phase 3: Daily Closings & Immutable Snapshots

-- CreateEnum
CREATE TYPE "business"."DailyClosingStatus" AS ENUM ('OPEN', 'CONFIRMED', 'REOPENED');

-- CreateTable
CREATE TABLE "business"."daily_closings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "closing_number" VARCHAR(64) NOT NULL,
    "business_date" DATE NOT NULL,
    "status" "business"."DailyClosingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "currency_code" VARCHAR(8) NOT NULL,
    "total_sales" DECIMAL(18,2) NOT NULL,
    "cash_sales" DECIMAL(18,2) NOT NULL,
    "mmqr_sales" DECIMAL(18,2) NOT NULL,
    "kpay_sales" DECIMAL(18,2) NOT NULL,
    "bank_card_sales" DECIMAL(18,2) NOT NULL,
    "other_sales" DECIMAL(18,2) NOT NULL,
    "credit_sales" DECIMAL(18,2) NOT NULL,
    "customer_collections" DECIMAL(18,2) NOT NULL,
    "customer_cash_collections" DECIMAL(18,2) NOT NULL,
    "refunds_total" DECIMAL(18,2) NOT NULL,
    "discounts_total" DECIMAL(18,2) NOT NULL,
    "expenses_total" DECIMAL(18,2) NOT NULL,
    "supplier_payments_total" DECIMAL(18,2) NOT NULL,
    "opening_cash_total" DECIMAL(18,2) NOT NULL,
    "expected_closing_cash" DECIMAL(18,2) NOT NULL,
    "actual_closing_cash" DECIMAL(18,2) NOT NULL,
    "cash_variance" DECIMAL(18,2) NOT NULL,
    "session_count" INTEGER NOT NULL DEFAULT 0,
    "confirmed_by_id" UUID NOT NULL,
    "confirmed_at" TIMESTAMPTZ(6) NOT NULL,
    "notes" TEXT,
    "reopen_count" INTEGER NOT NULL DEFAULT 0,
    "last_reopened_at" TIMESTAMPTZ(6),
    "last_reopened_by_id" UUID,
    "last_reopen_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "daily_closings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "daily_closings_reopen_count_chk" CHECK ("reopen_count" >= 0),
    CONSTRAINT "daily_closings_session_count_chk" CHECK ("session_count" >= 0),
    CONSTRAINT "daily_closings_version_chk" CHECK ("version" >= 1)
);

-- CreateTable
CREATE TABLE "business"."daily_closing_snapshots" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "daily_closing_id" UUID NOT NULL,
    "snapshot_version" INTEGER NOT NULL,
    "action" VARCHAR(24) NOT NULL,
    "reason" TEXT,
    "snapshot_data" JSONB NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_closing_snapshots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "daily_closing_snapshots_version_action_chk" CHECK ("snapshot_version" >= 1 AND "action" IN ('CONFIRMED', 'REOPENED'))
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_closings_tenant_id_id_key" ON "business"."daily_closings"("tenant_id", "id");
CREATE UNIQUE INDEX "daily_closings_tenant_id_closing_number_key" ON "business"."daily_closings"("tenant_id", "closing_number");
CREATE UNIQUE INDEX "daily_closings_tenant_id_branch_id_business_date_key" ON "business"."daily_closings"("tenant_id", "branch_id", "business_date");
CREATE INDEX "daily_closings_tenant_id_branch_id_business_date_idx" ON "business"."daily_closings"("tenant_id", "branch_id", "business_date" DESC);
CREATE INDEX "daily_closings_tenant_id_status_business_date_idx" ON "business"."daily_closings"("tenant_id", "status", "business_date" DESC);

CREATE UNIQUE INDEX "daily_closing_snapshots_tenant_id_id_key" ON "business"."daily_closing_snapshots"("tenant_id", "id");
CREATE UNIQUE INDEX "daily_closing_snapshots_tenant_id_daily_closing_id_snapshot_key" ON "business"."daily_closing_snapshots"("tenant_id", "daily_closing_id", "snapshot_version");
CREATE INDEX "daily_closing_snapshots_tenant_id_daily_closing_id_created__idx" ON "business"."daily_closing_snapshots"("tenant_id", "daily_closing_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "business"."daily_closings"
  ADD CONSTRAINT "daily_closings_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."daily_closing_snapshots"
  ADD CONSTRAINT "daily_closing_snapshots_tenant_id_daily_closing_id_fkey"
  FOREIGN KEY ("tenant_id", "daily_closing_id") REFERENCES "business"."daily_closings"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Row Level Security (FORCE ROW LEVEL SECURITY — Pattern A)
-- =============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'daily_closings',
      'daily_closing_snapshots'
    ])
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

-- =============================================================================
-- Immutability & State-Transition Triggers
-- =============================================================================

CREATE TRIGGER "daily_closing_snapshots_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."daily_closing_snapshots"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE OR REPLACE FUNCTION "business"."protect_daily_closing_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Daily closings cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."closing_number" IS DISTINCT FROM OLD."closing_number"
     OR NEW."business_date" IS DISTINCT FROM OLD."business_date"
     OR NEW."currency_code" IS DISTINCT FROM OLD."currency_code"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
  THEN
    RAISE EXCEPTION 'Identity fields on daily_closings are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'CONFIRMED' THEN
    IF NEW."status" IS DISTINCT FROM 'REOPENED'
       OR NEW."reopen_count" <> OLD."reopen_count" + 1
       OR NEW."last_reopened_at" IS NULL
       OR NEW."last_reopened_by_id" IS NULL
       OR NEW."last_reopen_reason" IS NULL
    THEN
      RAISE EXCEPTION 'Confirmed daily closings can only transition to REOPENED with reopen metadata.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW."total_sales" IS DISTINCT FROM OLD."total_sales"
       OR NEW."cash_sales" IS DISTINCT FROM OLD."cash_sales"
       OR NEW."mmqr_sales" IS DISTINCT FROM OLD."mmqr_sales"
       OR NEW."kpay_sales" IS DISTINCT FROM OLD."kpay_sales"
       OR NEW."bank_card_sales" IS DISTINCT FROM OLD."bank_card_sales"
       OR NEW."other_sales" IS DISTINCT FROM OLD."other_sales"
       OR NEW."credit_sales" IS DISTINCT FROM OLD."credit_sales"
       OR NEW."customer_collections" IS DISTINCT FROM OLD."customer_collections"
       OR NEW."customer_cash_collections" IS DISTINCT FROM OLD."customer_cash_collections"
       OR NEW."refunds_total" IS DISTINCT FROM OLD."refunds_total"
       OR NEW."discounts_total" IS DISTINCT FROM OLD."discounts_total"
       OR NEW."expenses_total" IS DISTINCT FROM OLD."expenses_total"
       OR NEW."supplier_payments_total" IS DISTINCT FROM OLD."supplier_payments_total"
       OR NEW."opening_cash_total" IS DISTINCT FROM OLD."opening_cash_total"
       OR NEW."expected_closing_cash" IS DISTINCT FROM OLD."expected_closing_cash"
       OR NEW."actual_closing_cash" IS DISTINCT FROM OLD."actual_closing_cash"
       OR NEW."cash_variance" IS DISTINCT FROM OLD."cash_variance"
       OR NEW."session_count" IS DISTINCT FROM OLD."session_count"
    THEN
      RAISE EXCEPTION 'Financial summary columns cannot be altered while reopening a confirmed daily closing.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF OLD."status" = 'REOPENED' THEN
    IF NEW."status" IS DISTINCT FROM 'CONFIRMED'
       OR NEW."reopen_count" <> OLD."reopen_count"
       OR NEW."confirmed_at" IS NULL
       OR NEW."confirmed_by_id" IS NULL
    THEN
      RAISE EXCEPTION 'Reopened daily closings can only transition back to CONFIRMED.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "daily_closings_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."daily_closings"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_daily_closing_immutability"();

-- =============================================================================
-- Least-Privilege Runtime Role Grants & Revocations (retail_erp_app)
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE
      "business"."daily_closings"
    TO retail_erp_app;

    REVOKE DELETE ON TABLE
      "business"."daily_closings"
    FROM retail_erp_app;

    GRANT SELECT, INSERT ON TABLE
      "business"."daily_closing_snapshots"
    TO retail_erp_app;

    REVOKE UPDATE, DELETE ON TABLE
      "business"."daily_closing_snapshots"
    FROM retail_erp_app;
  END IF;
END
$$;
