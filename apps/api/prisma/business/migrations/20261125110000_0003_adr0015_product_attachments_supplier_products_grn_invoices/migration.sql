-- ADR-0015: Product Attachments, Supplier Products (M:N), Normalized GRN, Supplier Invoices & Purchase Returns

-- =============================================================================
-- 1. Business Enums
-- =============================================================================

ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'GOODS_RECEIPT';
ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'SUPPLIER_INVOICE';
ALTER TYPE "business"."SequenceEntityType" ADD VALUE IF NOT EXISTS 'PURCHASE_RETURN';

ALTER TYPE "business"."AttachmentPurpose" ADD VALUE IF NOT EXISTS 'PRODUCT';

ALTER TYPE "business"."InventoryMovementType" ADD VALUE IF NOT EXISTS 'PURCHASE_RETURN';

CREATE TYPE "business"."SupplierInvoiceStatus" AS ENUM (
  'OPEN',
  'PARTIALLY_PAID',
  'PAID',
  'VOIDED'
);

-- =============================================================================
-- 2. Alter Existing Tables
-- =============================================================================

-- 2a. products.attachment_id (optional composite FK with ON DELETE SET NULL)
ALTER TABLE "business"."products"
  ADD COLUMN "attachment_id" UUID;

CREATE INDEX "products_tenant_id_attachment_id_idx"
  ON "business"."products"("tenant_id", "attachment_id");

ALTER TABLE "business"."products"
  ADD CONSTRAINT "products_tenant_id_attachment_id_fkey"
  FOREIGN KEY ("tenant_id", "attachment_id")
  REFERENCES "business"."file_attachments"("tenant_id", "id")
  ON DELETE SET NULL ("attachment_id") ON UPDATE CASCADE;

-- 2b. purchases returned/credited balances
ALTER TABLE "business"."purchases"
  ADD COLUMN "returned_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  ADD COLUMN "credited_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0;

ALTER TABLE "business"."purchases"
  DROP CONSTRAINT IF EXISTS "purchases_amounts_balance_check";

ALTER TABLE "business"."purchases"
  ADD CONSTRAINT "purchases_amounts_balance_check" CHECK (
    "subtotal" >= 0
    AND "discount_amount" >= 0
    AND "tax_total" >= 0
    AND "total_amount" >= 0
    AND "paid_amount" >= 0
    AND "returned_amount" >= 0
    AND "credited_amount" >= 0
    AND "outstanding_amount" >= 0
    AND "returned_amount" <= "total_amount"
    AND "credited_amount" <= "returned_amount"
    AND "paid_amount" + "credited_amount" + "outstanding_amount" = "total_amount"
  );

-- 2c. purchase_items returned_quantity
ALTER TABLE "business"."purchase_items"
  ADD COLUMN "returned_quantity" DECIMAL(18, 1) NOT NULL DEFAULT 0;

ALTER TABLE "business"."purchase_items"
  DROP CONSTRAINT IF EXISTS "purchase_items_quantities_amounts_check";

ALTER TABLE "business"."purchase_items"
  ADD CONSTRAINT "purchase_items_quantities_amounts_check" CHECK (
    "ordered_quantity" > 0
    AND "received_quantity" >= 0
    AND "received_quantity" <= "ordered_quantity"
    AND "returned_quantity" >= 0
    AND "returned_quantity" <= "received_quantity"
    AND "conversion_factor" > 0
    AND "base_quantity" > 0
    AND "unit_cost" >= 0
    AND "tax_amount" >= 0
    AND "line_total" >= 0
  );

-- =============================================================================
-- 3. New Normalized Tables
-- =============================================================================

-- 3a. supplier_products (M:N)
CREATE TABLE "business"."supplier_products" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "supplier_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "supplier_product_code" VARCHAR(64),
  "last_purchase_price" DECIMAL(18, 4),
  "is_preferred" BOOLEAN NOT NULL DEFAULT false,
  "lead_time_days" INTEGER,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "supplier_products_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplier_products_values_check" CHECK (
    ("last_purchase_price" IS NULL OR "last_purchase_price" >= 0)
    AND ("lead_time_days" IS NULL OR "lead_time_days" >= 0)
  )
);

CREATE UNIQUE INDEX "supplier_products_tenant_id_id_key"
  ON "business"."supplier_products"("tenant_id", "id");
CREATE UNIQUE INDEX "supplier_products_tenant_id_supplier_id_product_id_key"
  ON "business"."supplier_products"("tenant_id", "supplier_id", "product_id");
CREATE UNIQUE INDEX "supplier_products_tenant_product_preferred_key"
  ON "business"."supplier_products"("tenant_id", "product_id")
  WHERE "is_preferred" = true;
CREATE INDEX "supplier_products_tenant_id_product_id_is_preferred_idx"
  ON "business"."supplier_products"("tenant_id", "product_id", "is_preferred");
CREATE INDEX "supplier_products_tenant_id_supplier_id_is_active_idx"
  ON "business"."supplier_products"("tenant_id", "supplier_id", "is_active");

ALTER TABLE "business"."supplier_products"
  ADD CONSTRAINT "supplier_products_tenant_id_supplier_id_fkey"
  FOREIGN KEY ("tenant_id", "supplier_id")
  REFERENCES "business"."suppliers"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."supplier_products"
  ADD CONSTRAINT "supplier_products_tenant_id_product_id_fkey"
  FOREIGN KEY ("tenant_id", "product_id")
  REFERENCES "business"."products"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3b. goods_receipts (GRN header)
CREATE TABLE "business"."goods_receipts" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "purchase_id" UUID NOT NULL,
  "supplier_id" UUID NOT NULL,
  "receipt_number" VARCHAR(64) NOT NULL,
  "received_at" TIMESTAMPTZ(6) NOT NULL,
  "received_by_id" UUID NOT NULL,
  "notes" TEXT,
  "idempotency_key" VARCHAR(128),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "goods_receipts_tenant_id_id_key"
  ON "business"."goods_receipts"("tenant_id", "id");
CREATE UNIQUE INDEX "goods_receipts_tenant_id_receipt_number_key"
  ON "business"."goods_receipts"("tenant_id", "receipt_number");
CREATE UNIQUE INDEX "goods_receipts_idempotency_key_idx"
  ON "business"."goods_receipts"("tenant_id", "purchase_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX "goods_receipts_tenant_id_purchase_id_received_at_idx"
  ON "business"."goods_receipts"("tenant_id", "purchase_id", "received_at" DESC);
CREATE INDEX "goods_receipts_tenant_id_branch_id_received_at_idx"
  ON "business"."goods_receipts"("tenant_id", "branch_id", "received_at" DESC);
CREATE INDEX "goods_receipts_tenant_id_supplier_id_received_at_idx"
  ON "business"."goods_receipts"("tenant_id", "supplier_id", "received_at" DESC);

ALTER TABLE "business"."goods_receipts"
  ADD CONSTRAINT "goods_receipts_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id")
  REFERENCES "business"."branches"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."goods_receipts"
  ADD CONSTRAINT "goods_receipts_tenant_id_purchase_id_fkey"
  FOREIGN KEY ("tenant_id", "purchase_id")
  REFERENCES "business"."purchases"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."goods_receipts"
  ADD CONSTRAINT "goods_receipts_tenant_id_supplier_id_fkey"
  FOREIGN KEY ("tenant_id", "supplier_id")
  REFERENCES "business"."suppliers"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3c. goods_receipt_items (GRN lines)
CREATE TABLE "business"."goods_receipt_items" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "goods_receipt_id" UUID NOT NULL,
  "purchase_item_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "unit_id" UUID NOT NULL,
  "received_quantity" DECIMAL(18, 1) NOT NULL,
  "conversion_factor" DECIMAL(18, 1) NOT NULL,
  "base_quantity" DECIMAL(18, 1) NOT NULL,
  "unit_cost" DECIMAL(18, 2) NOT NULL,
  "base_unit_cost" DECIMAL(18, 4) NOT NULL,
  "line_total" DECIMAL(18, 2) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "goods_receipt_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "goods_receipt_items_values_check" CHECK (
    "received_quantity" > 0
    AND "conversion_factor" > 0
    AND "base_quantity" > 0
    AND "unit_cost" >= 0
    AND "base_unit_cost" >= 0
    AND "line_total" >= 0
  )
);

CREATE UNIQUE INDEX "goods_receipt_items_tenant_id_id_key"
  ON "business"."goods_receipt_items"("tenant_id", "id");
CREATE INDEX "goods_receipt_items_tenant_id_goods_receipt_id_idx"
  ON "business"."goods_receipt_items"("tenant_id", "goods_receipt_id");
CREATE INDEX "goods_receipt_items_tenant_id_purchase_item_id_idx"
  ON "business"."goods_receipt_items"("tenant_id", "purchase_item_id");
CREATE INDEX "goods_receipt_items_tenant_id_product_id_idx"
  ON "business"."goods_receipt_items"("tenant_id", "product_id");

ALTER TABLE "business"."goods_receipt_items"
  ADD CONSTRAINT "goods_receipt_items_tenant_id_goods_receipt_id_fkey"
  FOREIGN KEY ("tenant_id", "goods_receipt_id")
  REFERENCES "business"."goods_receipts"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."goods_receipt_items"
  ADD CONSTRAINT "goods_receipt_items_tenant_id_purchase_item_id_fkey"
  FOREIGN KEY ("tenant_id", "purchase_item_id")
  REFERENCES "business"."purchase_items"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."goods_receipt_items"
  ADD CONSTRAINT "goods_receipt_items_tenant_id_product_id_fkey"
  FOREIGN KEY ("tenant_id", "product_id")
  REFERENCES "business"."products"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."goods_receipt_items"
  ADD CONSTRAINT "goods_receipt_items_tenant_id_unit_id_fkey"
  FOREIGN KEY ("tenant_id", "unit_id")
  REFERENCES "business"."units"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3d. supplier_invoices
CREATE TABLE "business"."supplier_invoices" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "supplier_id" UUID NOT NULL,
  "purchase_id" UUID NOT NULL,
  "goods_receipt_id" UUID,
  "invoice_number" VARCHAR(64) NOT NULL,
  "supplier_reference_no" VARCHAR(120),
  "status" "business"."SupplierInvoiceStatus" NOT NULL DEFAULT 'OPEN',
  "invoice_date" TIMESTAMPTZ(6) NOT NULL,
  "due_date" TIMESTAMPTZ(6),
  "subtotal" DECIMAL(18, 2) NOT NULL,
  "discount_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  "tax_total" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  "total_amount" DECIMAL(18, 2) NOT NULL,
  "paid_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  "credited_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  "outstanding_amount" DECIMAL(18, 2) NOT NULL,
  "notes" TEXT,
  "idempotency_key" VARCHAR(128),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "supplier_invoices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplier_invoices_amounts_balance_check" CHECK (
    "subtotal" >= 0
    AND "discount_amount" >= 0
    AND "tax_total" >= 0
    AND "total_amount" > 0
    AND "paid_amount" >= 0
    AND "credited_amount" >= 0
    AND "outstanding_amount" >= 0
    AND (
      (
        "status" = 'VOIDED'
        AND "paid_amount" = 0
        AND "credited_amount" = 0
        AND "outstanding_amount" = 0
      )
      OR (
        "status" <> 'VOIDED'
        AND "paid_amount" + "credited_amount" + "outstanding_amount" = "total_amount"
      )
    )
  )
);

CREATE UNIQUE INDEX "supplier_invoices_tenant_id_id_key"
  ON "business"."supplier_invoices"("tenant_id", "id");
CREATE UNIQUE INDEX "supplier_invoices_tenant_id_invoice_number_key"
  ON "business"."supplier_invoices"("tenant_id", "invoice_number");
CREATE UNIQUE INDEX "supplier_invoices_idempotency_key_idx"
  ON "business"."supplier_invoices"("tenant_id", "purchase_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX "supplier_invoices_tenant_id_supplier_id_status_invoice_date_idx"
  ON "business"."supplier_invoices"("tenant_id", "supplier_id", "status", "invoice_date" DESC);
CREATE INDEX "supplier_invoices_tenant_id_purchase_id_created_at_idx"
  ON "business"."supplier_invoices"("tenant_id", "purchase_id", "created_at" DESC);
CREATE INDEX "supplier_invoices_tenant_id_branch_id_status_idx"
  ON "business"."supplier_invoices"("tenant_id", "branch_id", "status");

ALTER TABLE "business"."supplier_invoices"
  ADD CONSTRAINT "supplier_invoices_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id")
  REFERENCES "business"."branches"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."supplier_invoices"
  ADD CONSTRAINT "supplier_invoices_tenant_id_supplier_id_fkey"
  FOREIGN KEY ("tenant_id", "supplier_id")
  REFERENCES "business"."suppliers"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."supplier_invoices"
  ADD CONSTRAINT "supplier_invoices_tenant_id_purchase_id_fkey"
  FOREIGN KEY ("tenant_id", "purchase_id")
  REFERENCES "business"."purchases"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."supplier_invoices"
  ADD CONSTRAINT "supplier_invoices_tenant_id_goods_receipt_id_fkey"
  FOREIGN KEY ("tenant_id", "goods_receipt_id")
  REFERENCES "business"."goods_receipts"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3e. purchase_payments.supplier_invoice_id link
ALTER TABLE "business"."purchase_payments"
  ADD COLUMN "supplier_invoice_id" UUID;

CREATE INDEX "purchase_payments_tenant_id_supplier_invoice_id_idx"
  ON "business"."purchase_payments"("tenant_id", "supplier_invoice_id");

ALTER TABLE "business"."purchase_payments"
  ADD CONSTRAINT "purchase_payments_tenant_id_supplier_invoice_id_fkey"
  FOREIGN KEY ("tenant_id", "supplier_invoice_id")
  REFERENCES "business"."supplier_invoices"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3f. purchase_returns
CREATE TABLE "business"."purchase_returns" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "purchase_id" UUID NOT NULL,
  "supplier_id" UUID NOT NULL,
  "supplier_invoice_id" UUID,
  "return_number" VARCHAR(64) NOT NULL,
  "reason" TEXT NOT NULL,
  "returned_at" TIMESTAMPTZ(6) NOT NULL,
  "total_return_amount" DECIMAL(18, 2) NOT NULL,
  "ap_credit_applied" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  "refund_due_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  "idempotency_key" VARCHAR(128),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchase_returns_amounts_check" CHECK (
    "total_return_amount" > 0
    AND "ap_credit_applied" >= 0
    AND "refund_due_amount" >= 0
    AND "ap_credit_applied" + "refund_due_amount" = "total_return_amount"
  )
);

CREATE UNIQUE INDEX "purchase_returns_tenant_id_id_key"
  ON "business"."purchase_returns"("tenant_id", "id");
CREATE UNIQUE INDEX "purchase_returns_tenant_id_return_number_key"
  ON "business"."purchase_returns"("tenant_id", "return_number");
CREATE UNIQUE INDEX "purchase_returns_idempotency_key_idx"
  ON "business"."purchase_returns"("tenant_id", "purchase_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX "purchase_returns_tenant_id_purchase_id_created_at_idx"
  ON "business"."purchase_returns"("tenant_id", "purchase_id", "created_at" DESC);
CREATE INDEX "purchase_returns_tenant_id_supplier_id_created_at_idx"
  ON "business"."purchase_returns"("tenant_id", "supplier_id", "created_at" DESC);

ALTER TABLE "business"."purchase_returns"
  ADD CONSTRAINT "purchase_returns_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id")
  REFERENCES "business"."branches"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchase_returns"
  ADD CONSTRAINT "purchase_returns_tenant_id_purchase_id_fkey"
  FOREIGN KEY ("tenant_id", "purchase_id")
  REFERENCES "business"."purchases"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchase_returns"
  ADD CONSTRAINT "purchase_returns_tenant_id_supplier_id_fkey"
  FOREIGN KEY ("tenant_id", "supplier_id")
  REFERENCES "business"."suppliers"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchase_returns"
  ADD CONSTRAINT "purchase_returns_tenant_id_supplier_invoice_id_fkey"
  FOREIGN KEY ("tenant_id", "supplier_invoice_id")
  REFERENCES "business"."supplier_invoices"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3g. purchase_return_items
CREATE TABLE "business"."purchase_return_items" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "purchase_return_id" UUID NOT NULL,
  "purchase_item_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "unit_id" UUID NOT NULL,
  "quantity" DECIMAL(18, 1) NOT NULL,
  "conversion_factor" DECIMAL(18, 1) NOT NULL,
  "base_quantity" DECIMAL(18, 1) NOT NULL,
  "unit_cost" DECIMAL(18, 2) NOT NULL,
  "base_unit_cost" DECIMAL(18, 4) NOT NULL,
  "tax_refund_amount" DECIMAL(18, 2) NOT NULL DEFAULT 0,
  "line_total" DECIMAL(18, 2) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "purchase_return_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchase_return_items_values_check" CHECK (
    "quantity" > 0
    AND "conversion_factor" > 0
    AND "base_quantity" > 0
    AND "unit_cost" >= 0
    AND "base_unit_cost" >= 0
    AND "tax_refund_amount" >= 0
    AND "line_total" >= 0
  )
);

CREATE UNIQUE INDEX "purchase_return_items_tenant_id_id_key"
  ON "business"."purchase_return_items"("tenant_id", "id");
CREATE INDEX "purchase_return_items_tenant_id_purchase_return_id_idx"
  ON "business"."purchase_return_items"("tenant_id", "purchase_return_id");
CREATE INDEX "purchase_return_items_tenant_id_purchase_item_id_idx"
  ON "business"."purchase_return_items"("tenant_id", "purchase_item_id");

ALTER TABLE "business"."purchase_return_items"
  ADD CONSTRAINT "purchase_return_items_tenant_id_purchase_return_id_fkey"
  FOREIGN KEY ("tenant_id", "purchase_return_id")
  REFERENCES "business"."purchase_returns"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchase_return_items"
  ADD CONSTRAINT "purchase_return_items_tenant_id_purchase_item_id_fkey"
  FOREIGN KEY ("tenant_id", "purchase_item_id")
  REFERENCES "business"."purchase_items"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchase_return_items"
  ADD CONSTRAINT "purchase_return_items_tenant_id_product_id_fkey"
  FOREIGN KEY ("tenant_id", "product_id")
  REFERENCES "business"."products"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchase_return_items"
  ADD CONSTRAINT "purchase_return_items_tenant_id_unit_id_fkey"
  FOREIGN KEY ("tenant_id", "unit_id")
  REFERENCES "business"."units"("tenant_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- 4. FORCE ROW LEVEL SECURITY + Staff/System Isolation Policies
-- =============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'supplier_products',
      'goods_receipts',
      'goods_receipt_items',
      'supplier_invoices',
      'purchase_returns',
      'purchase_return_items'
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
-- 5. Immutability Triggers & Runtime Role Grants (retail_erp_app)
-- =============================================================================

CREATE TRIGGER "goods_receipts_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."goods_receipts"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "goods_receipt_items_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."goods_receipt_items"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "purchase_returns_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."purchase_returns"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "purchase_return_items_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."purchase_return_items"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE OR REPLACE FUNCTION "business"."protect_supplier_invoice_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Records in business.supplier_invoices cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'VOIDED' THEN
    RAISE EXCEPTION 'VOIDED supplier invoices are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."supplier_id" IS DISTINCT FROM OLD."supplier_id"
     OR NEW."purchase_id" IS DISTINCT FROM OLD."purchase_id"
     OR NEW."goods_receipt_id" IS DISTINCT FROM OLD."goods_receipt_id"
     OR NEW."invoice_number" IS DISTINCT FROM OLD."invoice_number"
     OR NEW."supplier_reference_no" IS DISTINCT FROM OLD."supplier_reference_no"
     OR NEW."invoice_date" IS DISTINCT FROM OLD."invoice_date"
     OR NEW."due_date" IS DISTINCT FROM OLD."due_date"
     OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal"
     OR NEW."discount_amount" IS DISTINCT FROM OLD."discount_amount"
     OR NEW."tax_total" IS DISTINCT FROM OLD."tax_total"
     OR NEW."total_amount" IS DISTINCT FROM OLD."total_amount"
     OR NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
    RAISE EXCEPTION 'Commercial header/total fields on business.supplier_invoices are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" = 'VOIDED' THEN
    IF OLD."paid_amount" <> 0 OR OLD."credited_amount" <> 0 THEN
      RAISE EXCEPTION 'Cannot void supplier invoice with recorded payments or credits.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW."paid_amount" <> 0 OR NEW."credited_amount" <> 0 OR NEW."outstanding_amount" <> 0 THEN
      RAISE EXCEPTION 'Voided supplier invoice must zero paid, credited, and outstanding amounts.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "supplier_invoices_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."supplier_invoices"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_supplier_invoice_immutability"();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "business"."supplier_products"
    TO retail_erp_app;

    GRANT SELECT, INSERT, UPDATE ON TABLE
      "business"."supplier_invoices"
    TO retail_erp_app;

    GRANT SELECT, INSERT ON TABLE
      "business"."goods_receipts",
      "business"."goods_receipt_items",
      "business"."purchase_returns",
      "business"."purchase_return_items"
    TO retail_erp_app;

    REVOKE UPDATE, DELETE ON TABLE
      "business"."goods_receipts",
      "business"."goods_receipt_items",
      "business"."purchase_returns",
      "business"."purchase_return_items"
    FROM retail_erp_app;

    REVOKE DELETE ON TABLE
      "business"."supplier_invoices"
    FROM retail_erp_app;
  END IF;
END
$$;
