-- Phase 4: Physical Stock Counts (Cycle/Blind Counting) & Stock Adjustment Approval

-- CreateEnum
CREATE TYPE "business"."StockAdjustmentStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED');
CREATE TYPE "business"."StockCountType" AS ENUM ('FULL', 'CYCLE', 'CATEGORY', 'SPOT');
CREATE TYPE "business"."StockCountStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'APPROVED', 'CANCELLED');
CREATE TYPE "business"."StockCountLineStatus" AS ENUM ('PENDING', 'COUNTED', 'RECOUNT_REQUIRED', 'SKIPPED', 'ADJUSTED');

-- CreateTable stock_counts
CREATE TABLE "business"."stock_counts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "count_number" VARCHAR(64) NOT NULL,
    "count_type" "business"."StockCountType" NOT NULL,
    "status" "business"."StockCountStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "is_blind" BOOLEAN NOT NULL DEFAULT true,
    "category_id" UUID,
    "title" VARCHAR(160),
    "notes" TEXT,
    "created_by_id" UUID NOT NULL,
    "submitted_by_id" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "approval_notes" TEXT,
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable stock_count_lines
CREATE TABLE "business"."stock_count_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "stock_count_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "base_unit_id" UUID NOT NULL,
    "status" "business"."StockCountLineStatus" NOT NULL DEFAULT 'PENDING',
    "system_quantity_snapshot" DECIMAL(28,10) NOT NULL,
    "unit_cost_snapshot" DECIMAL(18,4) NOT NULL,
    "counted_unit_id" UUID,
    "entered_quantity" DECIMAL(22,4),
    "conversion_factor" DECIMAL(24,6),
    "counted_base_quantity" DECIMAL(28,10),
    "variance_base_quantity" DECIMAL(28,10),
    "recount_count" INTEGER NOT NULL DEFAULT 0,
    "recount_reason" TEXT,
    "counted_by_id" UUID,
    "counted_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "stock_count_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_count_lines_recount_chk" CHECK ("recount_count" >= 0),
    CONSTRAINT "stock_count_lines_count_fields_chk" CHECK (
      (
        "counted_unit_id" IS NULL
        AND "entered_quantity" IS NULL
        AND "conversion_factor" IS NULL
        AND "counted_base_quantity" IS NULL
        AND "variance_base_quantity" IS NULL
      )
      OR (
        "counted_unit_id" IS NOT NULL
        AND "entered_quantity" IS NOT NULL
        AND "entered_quantity" >= 0
        AND "conversion_factor" IS NOT NULL
        AND "conversion_factor" > 0
        AND "counted_base_quantity" IS NOT NULL
        AND "counted_base_quantity" >= 0
        AND "variance_base_quantity" IS NOT NULL
        AND "counted_by_id" IS NOT NULL
        AND "counted_at" IS NOT NULL
      )
    )
);

-- CreateTable stock_count_entries
CREATE TABLE "business"."stock_count_entries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "stock_count_id" UUID NOT NULL,
    "stock_count_line_id" UUID NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "unit_id" UUID NOT NULL,
    "entered_quantity" DECIMAL(22,4) NOT NULL,
    "conversion_factor" DECIMAL(24,6) NOT NULL,
    "counted_base_quantity" DECIMAL(28,10) NOT NULL,
    "system_quantity_at_count" DECIMAL(28,10) NOT NULL,
    "variance_base_quantity" DECIMAL(28,10) NOT NULL,
    "counted_by_id" UUID NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_count_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_count_entries_positive_attempt_chk" CHECK (
      "attempt_number" >= 1
      AND "entered_quantity" >= 0
      AND "conversion_factor" > 0
      AND "counted_base_quantity" >= 0
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_tenant_id_id_key" ON "business"."stock_counts"("tenant_id", "id");
CREATE UNIQUE INDEX "stock_counts_tenant_id_count_number_key" ON "business"."stock_counts"("tenant_id", "count_number");
CREATE INDEX "stock_counts_tenant_id_branch_id_status_created_at_idx" ON "business"."stock_counts"("tenant_id", "branch_id", "status", "created_at" DESC);
CREATE INDEX "stock_counts_tenant_id_category_id_idx" ON "business"."stock_counts"("tenant_id", "category_id");

CREATE UNIQUE INDEX "stock_count_lines_tenant_id_id_key" ON "business"."stock_count_lines"("tenant_id", "id");
CREATE UNIQUE INDEX "stock_count_lines_tenant_id_stock_count_id_product_id_key" ON "business"."stock_count_lines"("tenant_id", "stock_count_id", "product_id");
CREATE INDEX "stock_count_lines_tenant_id_stock_count_id_status_idx" ON "business"."stock_count_lines"("tenant_id", "stock_count_id", "status");
CREATE INDEX "stock_count_lines_tenant_id_product_id_idx" ON "business"."stock_count_lines"("tenant_id", "product_id");

CREATE UNIQUE INDEX "stock_count_entries_tenant_id_id_key" ON "business"."stock_count_entries"("tenant_id", "id");
CREATE UNIQUE INDEX "stock_count_entries_tenant_id_stock_count_line_id_attempt_n_key" ON "business"."stock_count_entries"("tenant_id", "stock_count_line_id", "attempt_number");
CREATE INDEX "stock_count_entries_tenant_id_stock_count_id_created_at_idx" ON "business"."stock_count_entries"("tenant_id", "stock_count_id", "created_at" DESC);

-- Alter stock_adjustments
ALTER TABLE "business"."stock_adjustments"
  ADD COLUMN "stock_count_id" UUID,
  ADD COLUMN "stock_count_line_id" UUID,
  ADD COLUMN "status" "business"."StockAdjustmentStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "approved_at" TIMESTAMPTZ(6),
  ADD COLUMN "rejected_by_id" UUID,
  ADD COLUMN "rejected_at" TIMESTAMPTZ(6),
  ADD COLUMN "rejection_reason" TEXT;

ALTER TABLE "business"."stock_adjustments"
  ADD CONSTRAINT "stock_adjustments_status_meta_chk" CHECK (
    (
      "status" = 'PENDING_APPROVAL'
      AND "approved_by_id" IS NULL
      AND "approved_at" IS NULL
      AND "rejected_by_id" IS NULL
      AND "rejected_at" IS NULL
    )
    OR (
      "status" = 'APPROVED'
      AND "approved_by_id" IS NOT NULL
      AND "rejected_by_id" IS NULL
      AND "rejected_at" IS NULL
    )
    OR (
      "status" = 'REJECTED'
      AND "approved_by_id" IS NULL
      AND "approved_at" IS NULL
      AND "rejected_by_id" IS NOT NULL
      AND "rejected_at" IS NOT NULL
    )
  );

CREATE INDEX "stock_adjustments_tenant_id_status_created_at_idx"
  ON "business"."stock_adjustments"("tenant_id", "status", "created_at" DESC);
CREATE INDEX "stock_adjustments_tenant_id_stock_count_id_idx"
  ON "business"."stock_adjustments"("tenant_id", "stock_count_id");
CREATE INDEX "stock_adjustments_tenant_id_stock_count_line_id_idx"
  ON "business"."stock_adjustments"("tenant_id", "stock_count_line_id");

-- AddForeignKey
ALTER TABLE "business"."stock_counts"
  ADD CONSTRAINT "stock_counts_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_counts"
  ADD CONSTRAINT "stock_counts_tenant_id_category_id_fkey"
  FOREIGN KEY ("tenant_id", "category_id") REFERENCES "business"."categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_count_lines"
  ADD CONSTRAINT "stock_count_lines_tenant_id_stock_count_id_fkey"
  FOREIGN KEY ("tenant_id", "stock_count_id") REFERENCES "business"."stock_counts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_count_lines"
  ADD CONSTRAINT "stock_count_lines_tenant_id_product_id_fkey"
  FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_count_lines"
  ADD CONSTRAINT "stock_count_lines_tenant_id_base_unit_id_fkey"
  FOREIGN KEY ("tenant_id", "base_unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_count_lines"
  ADD CONSTRAINT "stock_count_lines_tenant_id_counted_unit_id_fkey"
  FOREIGN KEY ("tenant_id", "counted_unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_count_entries"
  ADD CONSTRAINT "stock_count_entries_tenant_id_stock_count_id_fkey"
  FOREIGN KEY ("tenant_id", "stock_count_id") REFERENCES "business"."stock_counts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_count_entries"
  ADD CONSTRAINT "stock_count_entries_tenant_id_stock_count_line_id_fkey"
  FOREIGN KEY ("tenant_id", "stock_count_line_id") REFERENCES "business"."stock_count_lines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_count_entries"
  ADD CONSTRAINT "stock_count_entries_tenant_id_unit_id_fkey"
  FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_adjustments"
  ADD CONSTRAINT "stock_adjustments_tenant_id_stock_count_id_fkey"
  FOREIGN KEY ("tenant_id", "stock_count_id") REFERENCES "business"."stock_counts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_adjustments"
  ADD CONSTRAINT "stock_adjustments_tenant_id_stock_count_line_id_fkey"
  FOREIGN KEY ("tenant_id", "stock_count_line_id") REFERENCES "business"."stock_count_lines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Row Level Security (FORCE ROW LEVEL SECURITY — Pattern A)
-- =============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'stock_counts',
      'stock_count_lines',
      'stock_count_entries'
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

DROP TRIGGER IF EXISTS "stock_adjustments_immutable_trg" ON "business"."stock_adjustments";

CREATE OR REPLACE FUNCTION "business"."protect_stock_adjustment_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Stock adjustments cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'Finalized stock adjustments (%s) are immutable.', OLD."status"
      USING ERRCODE = '42501';
  END IF;

  -- PENDING_APPROVAL: freeze all identity and payload columns; only decision fields can transition
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."product_id" IS DISTINCT FROM OLD."product_id"
     OR NEW."unit_id" IS DISTINCT FROM OLD."unit_id"
     OR NEW."stock_count_id" IS DISTINCT FROM OLD."stock_count_id"
     OR NEW."stock_count_line_id" IS DISTINCT FROM OLD."stock_count_line_id"
     OR NEW."adjustment_number" IS DISTINCT FROM OLD."adjustment_number"
     OR NEW."reason_code" IS DISTINCT FROM OLD."reason_code"
     OR NEW."entered_quantity" IS DISTINCT FROM OLD."entered_quantity"
     OR NEW."conversion_factor" IS DISTINCT FROM OLD."conversion_factor"
     OR NEW."quantity_delta" IS DISTINCT FROM OLD."quantity_delta"
     OR NEW."unit_cost" IS DISTINCT FROM OLD."unit_cost"
     OR NEW."notes" IS DISTINCT FROM OLD."notes"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
  THEN
    RAISE EXCEPTION 'Payload columns of pending stock adjustments are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" = 'APPROVED' THEN
    IF NEW."approved_by_id" IS NULL
       OR NEW."approved_at" IS NULL
       OR NEW."rejected_by_id" IS NOT NULL
       OR NEW."rejected_at" IS NOT NULL
       OR NEW."rejection_reason" IS NOT NULL
    THEN
      RAISE EXCEPTION 'Approving a stock adjustment requires approver metadata without rejection fields.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW."status" = 'REJECTED' THEN
    IF NEW."rejected_by_id" IS NULL
       OR NEW."rejected_at" IS NULL
       OR length(btrim(COALESCE(NEW."rejection_reason", ''))) = 0
       OR NEW."approved_by_id" IS NOT NULL
       OR NEW."approved_at" IS NOT NULL
    THEN
      RAISE EXCEPTION 'Rejecting a stock adjustment requires rejection reason and metadata.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'Pending stock adjustments can only transition to APPROVED or REJECTED.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_adjustments_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."stock_adjustments"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_stock_adjustment_immutability"();

CREATE TRIGGER "stock_count_entries_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."stock_count_entries"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE OR REPLACE FUNCTION "business"."protect_stock_count_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Stock count sessions cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" IN ('APPROVED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Completed stock count sessions (%s) are immutable.', OLD."status"
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."count_number" IS DISTINCT FROM OLD."count_number"
     OR NEW."count_type" IS DISTINCT FROM OLD."count_type"
     OR NEW."is_blind" IS DISTINCT FROM OLD."is_blind"
     OR NEW."category_id" IS DISTINCT FROM OLD."category_id"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
  THEN
    RAISE EXCEPTION 'Identity fields on stock_counts are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'IN_PROGRESS' THEN
    IF NEW."status" NOT IN ('IN_PROGRESS', 'SUBMITTED', 'CANCELLED') THEN
      RAISE EXCEPTION 'IN_PROGRESS stock counts can only transition to SUBMITTED or CANCELLED.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF OLD."status" = 'SUBMITTED' THEN
    IF NEW."status" NOT IN ('SUBMITTED', 'IN_PROGRESS', 'APPROVED', 'CANCELLED') THEN
      RAISE EXCEPTION 'Invalid state transition from SUBMITTED stock count.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW."status" = 'APPROVED' AND (NEW."approved_by_id" IS NULL OR NEW."approved_at" IS NULL) THEN
    RAISE EXCEPTION 'Approved stock counts require approved_by_id and approved_at.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" = 'CANCELLED' AND (NEW."cancelled_by_id" IS NULL OR NEW."cancelled_at" IS NULL) THEN
    RAISE EXCEPTION 'Cancelled stock counts require cancelled_by_id and cancelled_at.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_counts_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."stock_counts"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_stock_count_immutability"();

CREATE OR REPLACE FUNCTION "business"."protect_stock_count_line_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent_status "business"."StockCountStatus";
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Stock count lines cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."stock_count_id" IS DISTINCT FROM OLD."stock_count_id"
     OR NEW."product_id" IS DISTINCT FROM OLD."product_id"
     OR NEW."base_unit_id" IS DISTINCT FROM OLD."base_unit_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
  THEN
    RAISE EXCEPTION 'Identity fields on stock_count_lines are immutable.'
      USING ERRCODE = '42501';
  END IF;

  SELECT "status" INTO parent_status
  FROM "business"."stock_counts"
  WHERE "tenant_id" = OLD."tenant_id" AND "id" = OLD."stock_count_id";

  IF parent_status IN ('APPROVED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Stock count lines are immutable once session is %s.', parent_status
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_count_lines_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."stock_count_lines"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_stock_count_line_immutability"();

-- =============================================================================
-- Least-Privilege Runtime Role Grants & Revocations (retail_erp_app)
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE
      "business"."stock_adjustments",
      "business"."stock_counts",
      "business"."stock_count_lines"
    TO retail_erp_app;

    REVOKE DELETE ON TABLE
      "business"."stock_adjustments",
      "business"."stock_counts",
      "business"."stock_count_lines"
    FROM retail_erp_app;

    GRANT SELECT, INSERT ON TABLE
      "business"."stock_count_entries"
    TO retail_erp_app;

    REVOKE UPDATE, DELETE ON TABLE
      "business"."stock_count_entries"
    FROM retail_erp_app;
  END IF;
END
$$;
