-- Migration 0016: ADR-0024 Double-Entry General Ledger (Chart of Accounts, Journal Entries & Journal Lines)

-- Add JOURNAL_ENTRY to SequenceEntityType
ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'JOURNAL_ENTRY';

-- CreateEnums
CREATE TYPE "business"."GlAccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');

CREATE TYPE "business"."GlNormalBalance" AS ENUM ('DEBIT', 'CREDIT');

CREATE TYPE "business"."GlCashFlowCategory" AS ENUM ('NONE', 'OPERATING', 'INVESTING', 'FINANCING', 'CASH_EQUIVALENT');

CREATE TYPE "business"."JournalEntryStatus" AS ENUM ('POSTED', 'REVERSED');

CREATE TYPE "business"."JournalSourceType" AS ENUM (
  'MANUAL',
  'INVOICE',
  'INVOICE_VOID',
  'SALES_RETURN',
  'CUSTOMER_PAYMENT',
  'CUSTOMER_PAYMENT_REVERSAL',
  'GOODS_RECEIPT',
  'PURCHASE_PAYMENT',
  'SUPPLIER_PAYMENT',
  'PURCHASE_RETURN',
  'EXPENSE',
  'EXPENSE_VOID',
  'STOCK_ADJUSTMENT',
  'REVERSAL'
);

-- CreateTable: business.gl_accounts
CREATE TABLE "business"."gl_accounts" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "code" VARCHAR(24) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "name_secondary" VARCHAR(120),
  "account_type" "business"."GlAccountType" NOT NULL,
  "normal_balance" "business"."GlNormalBalance" NOT NULL,
  "cash_flow_category" "business"."GlCashFlowCategory" NOT NULL DEFAULT 'NONE',
  "system_role" VARCHAR(48),
  "parent_id" UUID,
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "description" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "gl_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "gl_accounts_code_non_empty_chk" CHECK (length(btrim("code")) > 0),
  CONSTRAINT "gl_accounts_name_non_empty_chk" CHECK (length(btrim("name")) > 0),
  CONSTRAINT "gl_accounts_not_self_parent_chk" CHECK ("parent_id" IS NULL OR "parent_id" <> "id")
);

CREATE UNIQUE INDEX "gl_accounts_tenant_id_id_key" ON "business"."gl_accounts"("tenant_id", "id");
CREATE UNIQUE INDEX "gl_accounts_tenant_id_code_key" ON "business"."gl_accounts"("tenant_id", "code");
CREATE UNIQUE INDEX "gl_accounts_tenant_system_role_idx"
  ON "business"."gl_accounts"("tenant_id", "system_role")
  WHERE "system_role" IS NOT NULL;
CREATE INDEX "gl_accounts_tenant_id_account_type_code_idx" ON "business"."gl_accounts"("tenant_id", "account_type", "code");
CREATE INDEX "gl_accounts_tenant_id_is_active_code_idx" ON "business"."gl_accounts"("tenant_id", "is_active", "code");
CREATE INDEX "gl_accounts_tenant_id_parent_id_idx" ON "business"."gl_accounts"("tenant_id", "parent_id");

ALTER TABLE "business"."gl_accounts"
  ADD CONSTRAINT "gl_accounts_tenant_id_parent_id_fkey"
  FOREIGN KEY ("tenant_id", "parent_id") REFERENCES "business"."gl_accounts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable: business.journal_entries
CREATE TABLE "business"."journal_entries" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID,
  "entry_number" VARCHAR(64) NOT NULL,
  "entry_date" TIMESTAMPTZ(6) NOT NULL,
  "status" "business"."JournalEntryStatus" NOT NULL DEFAULT 'POSTED',
  "source_type" "business"."JournalSourceType" NOT NULL,
  "source_id" UUID,
  "reference_no" VARCHAR(120),
  "memo" TEXT NOT NULL,
  "total_debit" DECIMAL(18,2) NOT NULL,
  "total_credit" DECIMAL(18,2) NOT NULL,
  "reversed_entry_id" UUID,
  "reversed_by_entry_id" UUID,
  "reversed_at" TIMESTAMPTZ(6),
  "reversed_by_id" UUID,
  "idempotency_key" VARCHAR(128),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "journal_entries_balanced_positive_chk" CHECK ("total_debit" > 0 AND "total_debit" = "total_credit"),
  CONSTRAINT "journal_entries_reversal_state_chk" CHECK (
    ("status" = 'POSTED' AND "reversed_by_entry_id" IS NULL AND "reversed_at" IS NULL AND "reversed_by_id" IS NULL)
    OR ("status" = 'REVERSED' AND "reversed_by_entry_id" IS NOT NULL AND "reversed_at" IS NOT NULL AND "reversed_by_id" IS NOT NULL)
  )
);

CREATE UNIQUE INDEX "journal_entries_tenant_id_id_key" ON "business"."journal_entries"("tenant_id", "id");
CREATE UNIQUE INDEX "journal_entries_tenant_id_entry_number_key" ON "business"."journal_entries"("tenant_id", "entry_number");
CREATE UNIQUE INDEX "journal_entries_tenant_idempotency_key_idx"
  ON "business"."journal_entries"("tenant_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX "journal_entries_tenant_id_entry_date_created_at_idx"
  ON "business"."journal_entries"("tenant_id", "entry_date" DESC, "created_at" DESC);
CREATE INDEX "journal_entries_tenant_id_branch_id_entry_date_idx"
  ON "business"."journal_entries"("tenant_id", "branch_id", "entry_date" DESC);
CREATE INDEX "journal_entries_tenant_id_source_type_source_id_idx"
  ON "business"."journal_entries"("tenant_id", "source_type", "source_id");
CREATE INDEX "journal_entries_tenant_id_status_entry_date_idx"
  ON "business"."journal_entries"("tenant_id", "status", "entry_date" DESC);

ALTER TABLE "business"."journal_entries"
  ADD CONSTRAINT "journal_entries_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."journal_entries"
  ADD CONSTRAINT "journal_entries_tenant_id_reversed_entry_id_fkey"
  FOREIGN KEY ("tenant_id", "reversed_entry_id") REFERENCES "business"."journal_entries"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable: business.journal_lines
CREATE TABLE "business"."journal_lines" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "journal_entry_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "branch_id" UUID,
  "line_no" INTEGER NOT NULL,
  "debit" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "credit" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "description" VARCHAR(240),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "journal_lines_line_no_positive_chk" CHECK ("line_no" >= 1),
  CONSTRAINT "journal_lines_one_sided_positive_chk" CHECK (
    "debit" >= 0 AND "credit" >= 0
    AND (("debit" > 0 AND "credit" = 0) OR ("credit" > 0 AND "debit" = 0))
  )
);

CREATE UNIQUE INDEX "journal_lines_tenant_id_id_key" ON "business"."journal_lines"("tenant_id", "id");
CREATE UNIQUE INDEX "journal_lines_tenant_id_journal_entry_id_line_no_key"
  ON "business"."journal_lines"("tenant_id", "journal_entry_id", "line_no");
CREATE INDEX "journal_lines_tenant_id_account_id_created_at_idx"
  ON "business"."journal_lines"("tenant_id", "account_id", "created_at" DESC);
CREATE INDEX "journal_lines_tenant_id_branch_id_account_id_idx"
  ON "business"."journal_lines"("tenant_id", "branch_id", "account_id");
CREATE INDEX "journal_lines_tenant_id_journal_entry_id_idx"
  ON "business"."journal_lines"("tenant_id", "journal_entry_id");

ALTER TABLE "business"."journal_lines"
  ADD CONSTRAINT "journal_lines_tenant_id_journal_entry_id_fkey"
  FOREIGN KEY ("tenant_id", "journal_entry_id") REFERENCES "business"."journal_entries"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."journal_lines"
  ADD CONSTRAINT "journal_lines_tenant_id_account_id_fkey"
  FOREIGN KEY ("tenant_id", "account_id") REFERENCES "business"."gl_accounts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."journal_lines"
  ADD CONSTRAINT "journal_lines_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Immutability Triggers (ADR-0004 & ADR-0024)
CREATE OR REPLACE FUNCTION "business"."enforce_journal_entry_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Records in business.journal_entries cannot be deleted; create a reversing journal entry.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'REVERSED' THEN
    RAISE EXCEPTION 'REVERSED journal entries are strictly immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."entry_number" IS DISTINCT FROM OLD."entry_number"
     OR NEW."entry_date" IS DISTINCT FROM OLD."entry_date"
     OR NEW."source_type" IS DISTINCT FROM OLD."source_type"
     OR NEW."source_id" IS DISTINCT FROM OLD."source_id"
     OR NEW."reference_no" IS DISTINCT FROM OLD."reference_no"
     OR NEW."memo" IS DISTINCT FROM OLD."memo"
     OR NEW."total_debit" IS DISTINCT FROM OLD."total_debit"
     OR NEW."total_credit" IS DISTINCT FROM OLD."total_credit"
     OR NEW."reversed_entry_id" IS DISTINCT FROM OLD."reversed_entry_id"
     OR NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
  THEN
    RAISE EXCEPTION 'Posted journal entry financial and identity fields are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" <> 'REVERSED' THEN
    RAISE EXCEPTION 'Posted journal entries may only transition to REVERSED.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "journal_entries_immutable_trg" ON "business"."journal_entries";
CREATE TRIGGER "journal_entries_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."journal_entries"
  FOR EACH ROW EXECUTE FUNCTION "business"."enforce_journal_entry_immutability"();

DROP TRIGGER IF EXISTS "journal_lines_immutable_trg" ON "business"."journal_lines";
CREATE TRIGGER "journal_lines_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."journal_lines"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

-- Row Level Security (FORCE ROW LEVEL SECURITY — Staff & System only)
ALTER TABLE "business"."gl_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business"."gl_accounts" FORCE ROW LEVEL SECURITY;

CREATE POLICY staff_tenant_isolation ON "business"."gl_accounts"
  FOR ALL
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  )
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

ALTER TABLE "business"."journal_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business"."journal_entries" FORCE ROW LEVEL SECURITY;

CREATE POLICY staff_tenant_isolation ON "business"."journal_entries"
  FOR ALL
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  )
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

ALTER TABLE "business"."journal_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business"."journal_lines" FORCE ROW LEVEL SECURITY;

CREATE POLICY staff_tenant_isolation ON "business"."journal_lines"
  FOR ALL
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  )
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

-- Least-Privilege Runtime Role Grants & Revocations (retail_erp_app)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "business"."gl_accounts" TO retail_erp_app;
    REVOKE DELETE ON TABLE "business"."gl_accounts" FROM retail_erp_app;

    GRANT SELECT, INSERT, UPDATE ON TABLE "business"."journal_entries" TO retail_erp_app;
    REVOKE DELETE ON TABLE "business"."journal_entries" FROM retail_erp_app;

    GRANT SELECT, INSERT ON TABLE "business"."journal_lines" TO retail_erp_app;
    REVOKE UPDATE, DELETE ON TABLE "business"."journal_lines" FROM retail_erp_app;
  END IF;
END
$$;
