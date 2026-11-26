-- Phase 2A: POS Terminals, Staff POS PINs, Cash Float, Cashier Sessions & Manager Approvals

-- CreateEnum
CREATE TYPE "business"."ExpensePaymentMethod" AS ENUM ('CASH', 'MMQR', 'KPAY', 'BANK_TRANSFER', 'OTHER');

-- CreateEnum
CREATE TYPE "business"."CashierSessionStatus" AS ENUM ('OPEN', 'CLOSED', 'REVIEWED');

-- CreateEnum
CREATE TYPE "business"."CashierCloseReason" AS ENUM ('HANDOVER', 'END_OF_DAY');

-- CreateEnum
CREATE TYPE "business"."CashCountType" AS ENUM ('OPENING', 'CLOSING', 'CLOSING_CORRECTION');

-- CreateEnum
CREATE TYPE "business"."CashMovementType" AS ENUM (
  'CASH_SALE',
  'CUSTOMER_COLLECTION',
  'OTHER_CASH_IN',
  'CASH_REFUND',
  'CASH_EXPENSE',
  'SUPPLIER_PAYMENT',
  'CASH_DROP',
  'CASH_PAYMENT_REVERSAL'
);

-- CreateEnum
CREATE TYPE "business"."CashDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "business"."PaymentSource" AS ENUM ('CHECKOUT', 'COLLECTION');

-- AlterEnum
ALTER TYPE "business"."CustomerPaymentMethod" ADD VALUE IF NOT EXISTS 'MMQR';
ALTER TYPE "business"."CustomerPaymentMethod" ADD VALUE IF NOT EXISTS 'KPAY';

-- AlterEnum
ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'CASHIER_SESSION';
ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'DAILY_CLOSING';
ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'STOCK_COUNT';
ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'SUPPLIER_PAYMENT';

-- AlterEnum
ALTER TYPE "business"."SupplierPaymentMethod" ADD VALUE IF NOT EXISTS 'MMQR';
ALTER TYPE "business"."SupplierPaymentMethod" ADD VALUE IF NOT EXISTS 'KPAY';

-- AlterTable
ALTER TABLE "business"."expenses"
  ADD COLUMN "cashier_session_id" UUID,
  ADD COLUMN "payment_method" "business"."ExpensePaymentMethod";

-- AlterTable
ALTER TABLE "business"."invoices"
  ADD COLUMN "cashier_session_id" UUID;

-- AlterTable
ALTER TABLE "business"."payments"
  ADD COLUMN "cashier_session_id" UUID,
  ADD COLUMN "source" "business"."PaymentSource" NOT NULL DEFAULT 'COLLECTION';

-- AlterTable
ALTER TABLE "business"."purchase_payments"
  ADD COLUMN "cashier_session_id" UUID;

-- AlterTable
ALTER TABLE "business"."sales"
  ADD COLUMN "cashier_session_id" UUID;

-- AlterTable
ALTER TABLE "business"."sales_returns"
  ADD COLUMN "cashier_session_id" UUID,
  ADD COLUMN "refund_payment_method" "business"."CustomerPaymentMethod";

-- CreateTable
CREATE TABLE "business"."cash_denominations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "currency_code" VARCHAR(8) NOT NULL,
    "value" DECIMAL(18,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cash_denominations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cash_denominations_value_positive_chk" CHECK ("value" > 0)
);

-- CreateTable
CREATE TABLE "business"."cash_drawers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cash_drawers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."pos_terminals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "cash_drawer_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "device_token_hash" VARCHAR(64) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "registered_by_id" UUID NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by_id" UUID,
    "last_seen_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pos_terminals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."staff_pos_credentials" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "pin_hash" TEXT NOT NULL,
    "pin_set_at" TIMESTAMPTZ(6) NOT NULL,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_pos_credentials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_pos_credentials_failed_attempts_chk" CHECK ("failed_attempts" >= 0)
);

-- CreateTable
CREATE TABLE "business"."cashier_sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "cash_drawer_id" UUID NOT NULL,
    "pos_terminal_id" UUID,
    "session_number" VARCHAR(64) NOT NULL,
    "business_date" DATE NOT NULL,
    "status" "business"."CashierSessionStatus" NOT NULL DEFAULT 'OPEN',
    "cashier_user_id" UUID NOT NULL,
    "cashier_membership_id" UUID NOT NULL,
    "opened_at" TIMESTAMPTZ(6) NOT NULL,
    "opening_count_id" UUID,
    "opening_float" DECIMAL(18,2) NOT NULL,
    "handover_from_session_id" UUID,
    "handover_difference" DECIMAL(18,2),
    "handover_note" TEXT,
    "close_reason" "business"."CashierCloseReason",
    "closed_at" TIMESTAMPTZ(6),
    "closed_by_id" UUID,
    "closing_count_id" UUID,
    "expected_closing_cash" DECIMAL(18,2),
    "actual_closing_cash" DECIMAL(18,2),
    "cash_variance" DECIMAL(18,2),
    "variance_reason" TEXT,
    "reviewed_at" TIMESTAMPTZ(6),
    "reviewed_by_id" UUID,
    "review_notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cashier_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cashier_sessions_opening_float_chk" CHECK ("opening_float" >= 0)
);

-- CreateTable
CREATE TABLE "business"."cash_counts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "cashier_session_id" UUID NOT NULL,
    "count_type" "business"."CashCountType" NOT NULL,
    "currency_code" VARCHAR(8) NOT NULL,
    "total_amount" DECIMAL(18,2) NOT NULL,
    "counted_by_id" UUID NOT NULL,
    "counted_at" TIMESTAMPTZ(6) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_counts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cash_counts_total_amount_chk" CHECK ("total_amount" >= 0)
);

-- CreateTable
CREATE TABLE "business"."cash_count_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "cash_count_id" UUID NOT NULL,
    "denomination_value" DECIMAL(18,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "cash_count_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cash_count_lines_values_chk" CHECK ("denomination_value" > 0 AND "quantity" >= 0 AND "line_total" >= 0)
);

-- CreateTable
CREATE TABLE "business"."cash_movements" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "cashier_session_id" UUID NOT NULL,
    "movement_type" "business"."CashMovementType" NOT NULL,
    "direction" "business"."CashDirection" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "source_type" VARCHAR(48) NOT NULL,
    "source_id" UUID NOT NULL,
    "reason" TEXT,
    "actor_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_movements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cash_movements_amount_chk" CHECK ("amount" > 0)
);

-- CreateTable
CREATE TABLE "business"."manager_approvals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "action" VARCHAR(48) NOT NULL,
    "binding_hash" VARCHAR(64) NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "reason" TEXT NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "approved_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "consumed_entity_type" VARCHAR(48),
    "consumed_entity_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manager_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cash_denominations_tenant_id_currency_code_is_active_idx" ON "business"."cash_denominations"("tenant_id", "currency_code", "is_active");
CREATE UNIQUE INDEX "cash_denominations_tenant_id_id_key" ON "business"."cash_denominations"("tenant_id", "id");
CREATE UNIQUE INDEX "cash_denominations_tenant_id_currency_code_value_key" ON "business"."cash_denominations"("tenant_id", "currency_code", "value");

CREATE INDEX "cash_drawers_tenant_id_branch_id_is_active_idx" ON "business"."cash_drawers"("tenant_id", "branch_id", "is_active");
CREATE UNIQUE INDEX "cash_drawers_tenant_id_id_key" ON "business"."cash_drawers"("tenant_id", "id");
CREATE UNIQUE INDEX "cash_drawers_tenant_id_branch_id_code_key" ON "business"."cash_drawers"("tenant_id", "branch_id", "code");

CREATE UNIQUE INDEX "pos_terminals_device_token_hash_key" ON "business"."pos_terminals"("device_token_hash");
CREATE INDEX "pos_terminals_tenant_id_branch_id_is_active_idx" ON "business"."pos_terminals"("tenant_id", "branch_id", "is_active");
CREATE UNIQUE INDEX "pos_terminals_tenant_id_id_key" ON "business"."pos_terminals"("tenant_id", "id");

CREATE INDEX "staff_pos_credentials_tenant_id_user_id_idx" ON "business"."staff_pos_credentials"("tenant_id", "user_id");
CREATE INDEX "staff_pos_credentials_tenant_id_is_active_idx" ON "business"."staff_pos_credentials"("tenant_id", "is_active");
CREATE UNIQUE INDEX "staff_pos_credentials_tenant_id_id_key" ON "business"."staff_pos_credentials"("tenant_id", "id");
CREATE UNIQUE INDEX "staff_pos_credentials_tenant_id_membership_id_key" ON "business"."staff_pos_credentials"("tenant_id", "membership_id");

CREATE INDEX "cashier_sessions_tenant_id_branch_id_business_date_status_idx" ON "business"."cashier_sessions"("tenant_id", "branch_id", "business_date", "status");
CREATE INDEX "cashier_sessions_tenant_id_cash_drawer_id_status_idx" ON "business"."cashier_sessions"("tenant_id", "cash_drawer_id", "status");
CREATE INDEX "cashier_sessions_tenant_id_cashier_user_id_status_idx" ON "business"."cashier_sessions"("tenant_id", "cashier_user_id", "status");
CREATE UNIQUE INDEX "cashier_sessions_tenant_id_id_key" ON "business"."cashier_sessions"("tenant_id", "id");
CREATE UNIQUE INDEX "cashier_sessions_tenant_id_session_number_key" ON "business"."cashier_sessions"("tenant_id", "session_number");
CREATE UNIQUE INDEX "cashier_sessions_one_open_per_drawer_idx"
  ON "business"."cashier_sessions"("tenant_id", "cash_drawer_id")
  WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "cashier_sessions_one_open_per_cashier_branch_idx"
  ON "business"."cashier_sessions"("tenant_id", "branch_id", "cashier_user_id")
  WHERE "status" = 'OPEN';

CREATE INDEX "cash_counts_tenant_id_cashier_session_id_count_type_idx" ON "business"."cash_counts"("tenant_id", "cashier_session_id", "count_type");
CREATE UNIQUE INDEX "cash_counts_tenant_id_id_key" ON "business"."cash_counts"("tenant_id", "id");

CREATE INDEX "cash_count_lines_tenant_id_cash_count_id_idx" ON "business"."cash_count_lines"("tenant_id", "cash_count_id");
CREATE UNIQUE INDEX "cash_count_lines_tenant_id_id_key" ON "business"."cash_count_lines"("tenant_id", "id");

CREATE INDEX "cash_movements_tenant_id_cashier_session_id_occurred_at_idx" ON "business"."cash_movements"("tenant_id", "cashier_session_id", "occurred_at" DESC);
CREATE INDEX "cash_movements_tenant_id_branch_id_occurred_at_idx" ON "business"."cash_movements"("tenant_id", "branch_id", "occurred_at" DESC);
CREATE UNIQUE INDEX "cash_movements_tenant_id_id_key" ON "business"."cash_movements"("tenant_id", "id");
CREATE UNIQUE INDEX "cash_movements_tenant_id_source_type_source_id_movement_typ_key" ON "business"."cash_movements"("tenant_id", "source_type", "source_id", "movement_type");

CREATE UNIQUE INDEX "manager_approvals_token_hash_key" ON "business"."manager_approvals"("token_hash");
CREATE INDEX "manager_approvals_tenant_id_expires_at_idx" ON "business"."manager_approvals"("tenant_id", "expires_at");
CREATE INDEX "manager_approvals_tenant_id_branch_id_created_at_idx" ON "business"."manager_approvals"("tenant_id", "branch_id", "created_at" DESC);
CREATE UNIQUE INDEX "manager_approvals_tenant_id_id_key" ON "business"."manager_approvals"("tenant_id", "id");

CREATE INDEX "expenses_tenant_id_cashier_session_id_idx" ON "business"."expenses"("tenant_id", "cashier_session_id");
CREATE INDEX "invoices_tenant_id_cashier_session_id_idx" ON "business"."invoices"("tenant_id", "cashier_session_id");
CREATE INDEX "payments_tenant_id_cashier_session_id_idx" ON "business"."payments"("tenant_id", "cashier_session_id");
CREATE INDEX "purchase_payments_tenant_id_cashier_session_id_idx" ON "business"."purchase_payments"("tenant_id", "cashier_session_id");
CREATE INDEX "sales_tenant_id_cashier_session_id_idx" ON "business"."sales"("tenant_id", "cashier_session_id");
CREATE INDEX "sales_returns_tenant_id_cashier_session_id_idx" ON "business"."sales_returns"("tenant_id", "cashier_session_id");

-- AddForeignKey
ALTER TABLE "business"."purchase_payments" ADD CONSTRAINT "purchase_payments_tenant_id_cashier_session_id_fkey" FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sales" ADD CONSTRAINT "sales_tenant_id_cashier_session_id_fkey" FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_cashier_session_id_fkey" FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."payments" ADD CONSTRAINT "payments_tenant_id_cashier_session_id_fkey" FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sales_returns" ADD CONSTRAINT "sales_returns_tenant_id_cashier_session_id_fkey" FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."expenses" ADD CONSTRAINT "expenses_tenant_id_cashier_session_id_fkey" FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."cash_drawers" ADD CONSTRAINT "cash_drawers_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."pos_terminals" ADD CONSTRAINT "pos_terminals_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."pos_terminals" ADD CONSTRAINT "pos_terminals_tenant_id_cash_drawer_id_fkey" FOREIGN KEY ("tenant_id", "cash_drawer_id") REFERENCES "business"."cash_drawers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."cashier_sessions" ADD CONSTRAINT "cashier_sessions_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."cashier_sessions" ADD CONSTRAINT "cashier_sessions_tenant_id_cash_drawer_id_fkey" FOREIGN KEY ("tenant_id", "cash_drawer_id") REFERENCES "business"."cash_drawers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."cashier_sessions" ADD CONSTRAINT "cashier_sessions_tenant_id_pos_terminal_id_fkey" FOREIGN KEY ("tenant_id", "pos_terminal_id") REFERENCES "business"."pos_terminals"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."cashier_sessions" ADD CONSTRAINT "cashier_sessions_tenant_id_handover_from_session_id_fkey" FOREIGN KEY ("tenant_id", "handover_from_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."cash_counts" ADD CONSTRAINT "cash_counts_tenant_id_cashier_session_id_fkey" FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."cash_count_lines" ADD CONSTRAINT "cash_count_lines_tenant_id_cash_count_id_fkey" FOREIGN KEY ("tenant_id", "cash_count_id") REFERENCES "business"."cash_counts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."cash_movements" ADD CONSTRAINT "cash_movements_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."cash_movements" ADD CONSTRAINT "cash_movements_tenant_id_cashier_session_id_fkey" FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."manager_approvals" ADD CONSTRAINT "manager_approvals_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Row Level Security (FORCE ROW LEVEL SECURITY — Pattern A)
-- =============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'cash_denominations',
      'cash_drawers',
      'pos_terminals',
      'staff_pos_credentials',
      'cashier_sessions',
      'cash_counts',
      'cash_count_lines',
      'cash_movements',
      'manager_approvals'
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
-- Immutability & Guard Triggers
-- =============================================================================

CREATE TRIGGER "cash_counts_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."cash_counts"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "cash_count_lines_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."cash_count_lines"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "cash_movements_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."cash_movements"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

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
     OR NEW."handover_from_session_id" IS DISTINCT FROM OLD."handover_from_session_id"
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

  IF OLD."status" IN ('CLOSED', 'REVIEWED') AND NEW."status" = 'OPEN' THEN
    RAISE EXCEPTION 'Closed cashier sessions cannot transition back to OPEN.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."closed_at" IS NOT NULL THEN
    IF NEW."close_reason" IS DISTINCT FROM OLD."close_reason"
       OR NEW."closed_at" IS DISTINCT FROM OLD."closed_at"
       OR NEW."closed_by_id" IS DISTINCT FROM OLD."closed_by_id"
    THEN
      RAISE EXCEPTION 'Close metadata on cashier_sessions cannot be modified once closed.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "cashier_sessions_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."cashier_sessions"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_cashier_session_immutability"();

CREATE OR REPLACE FUNCTION "business"."protect_manager_approval_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Manager approvals cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."consumed_at" IS NOT NULL THEN
    RAISE EXCEPTION 'Consumed manager approvals are strictly immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."action" IS DISTINCT FROM OLD."action"
     OR NEW."binding_hash" IS DISTINCT FROM OLD."binding_hash"
     OR NEW."token_hash" IS DISTINCT FROM OLD."token_hash"
     OR NEW."reason" IS DISTINCT FROM OLD."reason"
     OR NEW."requested_by_id" IS DISTINCT FROM OLD."requested_by_id"
     OR NEW."approved_by_id" IS DISTINCT FROM OLD."approved_by_id"
     OR NEW."expires_at" IS DISTINCT FROM OLD."expires_at"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
     OR NEW."consumed_at" IS NULL
     OR NEW."consumed_entity_type" IS NULL
     OR NEW."consumed_entity_id" IS NULL
  THEN
    RAISE EXCEPTION 'Manager approvals only allow single-use consumption updates.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "manager_approvals_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."manager_approvals"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_manager_approval_immutability"();

-- =============================================================================
-- Least-Privilege Runtime Role Grants & Revocations (retail_erp_app)
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE
      "business"."cash_denominations",
      "business"."cash_drawers",
      "business"."pos_terminals",
      "business"."staff_pos_credentials",
      "business"."cashier_sessions",
      "business"."manager_approvals"
    TO retail_erp_app;

    REVOKE DELETE ON TABLE
      "business"."cash_denominations",
      "business"."cash_drawers",
      "business"."pos_terminals",
      "business"."staff_pos_credentials",
      "business"."cashier_sessions",
      "business"."manager_approvals"
    FROM retail_erp_app;

    GRANT SELECT, INSERT ON TABLE
      "business"."cash_counts",
      "business"."cash_count_lines",
      "business"."cash_movements"
    TO retail_erp_app;

    REVOKE UPDATE, DELETE ON TABLE
      "business"."cash_counts",
      "business"."cash_count_lines",
      "business"."cash_movements"
    FROM retail_erp_app;
  END IF;
END
$$;
