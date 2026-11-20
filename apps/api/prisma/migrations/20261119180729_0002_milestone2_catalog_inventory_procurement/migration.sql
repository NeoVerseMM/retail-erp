-- CreateEnum
CREATE TYPE "business"."InventoryMovementType" AS ENUM ('PURCHASE_IN', 'SALE_OUT', 'RETURN_IN', 'ADJUSTMENT', 'OPENING_BALANCE', 'TRANSFER_OUT', 'TRANSFER_IN');

-- CreateEnum
CREATE TYPE "business"."StockAdjustmentReason" AS ENUM ('DAMAGE', 'SHRINKAGE', 'COUNT_CORRECTION', 'OPENING');

-- CreateEnum
CREATE TYPE "business"."PurchaseStatus" AS ENUM ('DRAFT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "business"."SupplierPaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'CARD', 'OTHER');

-- CreateTable
CREATE TABLE "business"."categories" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "parent_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."brands" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."units" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "allows_decimal" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."products" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "barcode" VARCHAR(128),
    "name" VARCHAR(200) NOT NULL,
    "category_id" UUID,
    "brand_id" UUID,
    "base_unit_id" UUID NOT NULL,
    "default_selling_price" DECIMAL(18,4) NOT NULL,
    "average_cost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "is_tax_exempt" BOOLEAN NOT NULL DEFAULT false,
    "reorder_level" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."product_unit_conversions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "factor_to_base" DECIMAL(18,4) NOT NULL,
    "default_unit_price" DECIMAL(18,4),
    "is_default_sale_unit" BOOLEAN NOT NULL DEFAULT false,
    "is_default_purchase_unit" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_unit_conversions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."inventory" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity_on_hand" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "reserved_quantity" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."inventory_movements" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "movement_type" "business"."InventoryMovementType" NOT NULL,
    "quantity_delta" DECIMAL(18,4) NOT NULL,
    "balance_after" DECIMAL(18,4) NOT NULL,
    "unit_cost" DECIMAL(18,4) NOT NULL,
    "reference_type" VARCHAR(48) NOT NULL,
    "reference_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."stock_adjustments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "adjustment_number" VARCHAR(64) NOT NULL,
    "reason_code" "business"."StockAdjustmentReason" NOT NULL,
    "quantity_delta" DECIMAL(18,4) NOT NULL,
    "unit_cost" DECIMAL(18,4),
    "notes" TEXT,
    "approved_by_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."suppliers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(32),
    "email" VARCHAR(255),
    "address" TEXT,
    "payment_terms_days" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."purchases" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_number" VARCHAR(64) NOT NULL,
    "status" "business"."PurchaseStatus" NOT NULL DEFAULT 'DRAFT',
    "purchased_at" TIMESTAMPTZ(6) NOT NULL,
    "due_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6),
    "received_by_id" UUID,
    "subtotal" DECIMAL(18,4) NOT NULL,
    "discount_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(18,4) NOT NULL,
    "paid_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "outstanding_amount" DECIMAL(18,4) NOT NULL,
    "notes" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."purchase_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "ordered_quantity" DECIMAL(18,4) NOT NULL,
    "received_quantity" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "conversion_factor" DECIMAL(18,4) NOT NULL,
    "base_quantity" DECIMAL(18,4) NOT NULL,
    "unit_cost" DECIMAL(18,4) NOT NULL,
    "tax_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "purchase_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."purchase_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "payment_method" "business"."SupplierPaymentMethod" NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "paid_at" TIMESTAMPTZ(6) NOT NULL,
    "reference_no" VARCHAR(120),
    "notes" TEXT,
    "idempotency_key" VARCHAR(128),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "categories_tenant_id_parent_id_idx" ON "business"."categories"("tenant_id", "parent_id");

-- CreateIndex
CREATE INDEX "categories_tenant_id_is_active_idx" ON "business"."categories"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "categories_tenant_id_id_key" ON "business"."categories"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "brands_tenant_id_is_active_idx" ON "business"."brands"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "brands_tenant_id_id_key" ON "business"."brands"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "brands_tenant_id_name_key" ON "business"."brands"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "units_tenant_id_idx" ON "business"."units"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "units_tenant_id_id_key" ON "business"."units"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "units_tenant_id_code_key" ON "business"."units"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "products_tenant_id_name_idx" ON "business"."products"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "products_tenant_id_category_id_idx" ON "business"."products"("tenant_id", "category_id");

-- CreateIndex
CREATE INDEX "products_tenant_id_brand_id_idx" ON "business"."products"("tenant_id", "brand_id");

-- CreateIndex
CREATE INDEX "products_tenant_id_is_active_idx" ON "business"."products"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "products_tenant_id_id_key" ON "business"."products"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "products_tenant_id_sku_key" ON "business"."products"("tenant_id", "sku");

-- CreateIndex
CREATE INDEX "product_unit_conversions_tenant_id_product_id_idx" ON "business"."product_unit_conversions"("tenant_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_unit_conversions_tenant_id_id_key" ON "business"."product_unit_conversions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "product_unit_conversions_tenant_id_product_id_unit_id_key" ON "business"."product_unit_conversions"("tenant_id", "product_id", "unit_id");

-- CreateIndex
CREATE INDEX "inventory_tenant_id_product_id_idx" ON "business"."inventory"("tenant_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_tenant_id_id_key" ON "business"."inventory"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_tenant_id_branch_id_product_id_key" ON "business"."inventory"("tenant_id", "branch_id", "product_id");

-- CreateIndex
CREATE INDEX "inventory_movements_tenant_id_branch_id_product_id_created__idx" ON "business"."inventory_movements"("tenant_id", "branch_id", "product_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_movements_tenant_id_reference_type_reference_id_idx" ON "business"."inventory_movements"("tenant_id", "reference_type", "reference_id");

-- CreateIndex
CREATE INDEX "stock_adjustments_tenant_id_branch_id_created_at_idx" ON "business"."stock_adjustments"("tenant_id", "branch_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_tenant_id_id_key" ON "business"."stock_adjustments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_tenant_id_adjustment_number_key" ON "business"."stock_adjustments"("tenant_id", "adjustment_number");

-- CreateIndex
CREATE INDEX "suppliers_tenant_id_name_idx" ON "business"."suppliers"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "suppliers_tenant_id_is_active_idx" ON "business"."suppliers"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_tenant_id_id_key" ON "business"."suppliers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_tenant_id_code_key" ON "business"."suppliers"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "purchases_tenant_id_branch_id_status_created_at_idx" ON "business"."purchases"("tenant_id", "branch_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "purchases_tenant_id_supplier_id_status_idx" ON "business"."purchases"("tenant_id", "supplier_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_tenant_id_id_key" ON "business"."purchases"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_tenant_id_purchase_number_key" ON "business"."purchases"("tenant_id", "purchase_number");

-- CreateIndex
CREATE INDEX "purchase_items_tenant_id_purchase_id_idx" ON "business"."purchase_items"("tenant_id", "purchase_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_items_tenant_id_id_key" ON "business"."purchase_items"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "purchase_payments_tenant_id_purchase_id_paid_at_idx" ON "business"."purchase_payments"("tenant_id", "purchase_id", "paid_at" DESC);

-- CreateIndex
CREATE INDEX "purchase_payments_tenant_id_supplier_id_idx" ON "business"."purchase_payments"("tenant_id", "supplier_id");

-- AddForeignKey
ALTER TABLE "business"."categories" ADD CONSTRAINT "categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."categories" ADD CONSTRAINT "categories_tenant_id_parent_id_fkey" FOREIGN KEY ("tenant_id", "parent_id") REFERENCES "business"."categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."brands" ADD CONSTRAINT "brands_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."units" ADD CONSTRAINT "units_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."products" ADD CONSTRAINT "products_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."products" ADD CONSTRAINT "products_tenant_id_category_id_fkey" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "business"."categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."products" ADD CONSTRAINT "products_tenant_id_brand_id_fkey" FOREIGN KEY ("tenant_id", "brand_id") REFERENCES "business"."brands"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."products" ADD CONSTRAINT "products_tenant_id_base_unit_id_fkey" FOREIGN KEY ("tenant_id", "base_unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."product_unit_conversions" ADD CONSTRAINT "product_unit_conversions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."product_unit_conversions" ADD CONSTRAINT "product_unit_conversions_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."product_unit_conversions" ADD CONSTRAINT "product_unit_conversions_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."inventory" ADD CONSTRAINT "inventory_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."inventory" ADD CONSTRAINT "inventory_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."inventory" ADD CONSTRAINT "inventory_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."inventory_movements" ADD CONSTRAINT "inventory_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."inventory_movements" ADD CONSTRAINT "inventory_movements_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."inventory_movements" ADD CONSTRAINT "inventory_movements_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."stock_adjustments" ADD CONSTRAINT "stock_adjustments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."stock_adjustments" ADD CONSTRAINT "stock_adjustments_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."stock_adjustments" ADD CONSTRAINT "stock_adjustments_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."suppliers" ADD CONSTRAINT "suppliers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchases" ADD CONSTRAINT "purchases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchases" ADD CONSTRAINT "purchases_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchases" ADD CONSTRAINT "purchases_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "business"."suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_items" ADD CONSTRAINT "purchase_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_items" ADD CONSTRAINT "purchase_items_tenant_id_purchase_id_fkey" FOREIGN KEY ("tenant_id", "purchase_id") REFERENCES "business"."purchases"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_items" ADD CONSTRAINT "purchase_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_items" ADD CONSTRAINT "purchase_items_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_payments" ADD CONSTRAINT "purchase_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_payments" ADD CONSTRAINT "purchase_payments_tenant_id_purchase_id_fkey" FOREIGN KEY ("tenant_id", "purchase_id") REFERENCES "business"."purchases"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."purchase_payments" ADD CONSTRAINT "purchase_payments_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "business"."suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Milestone 2 Hardening: Constraints, Partial Uniques, FORCE RLS & Immutability
-- =============================================================================

-- Check Constraints
ALTER TABLE "business"."units"
  ADD CONSTRAINT "units_code_uppercase_check" CHECK ("code" = UPPER("code"));

ALTER TABLE "business"."products"
  ADD CONSTRAINT "products_pricing_non_negative_check" CHECK (
    "default_selling_price" >= 0
    AND "average_cost" >= 0
    AND "reorder_level" >= 0
    AND "tax_rate" BETWEEN 0 AND 100
  );

ALTER TABLE "business"."product_unit_conversions"
  ADD CONSTRAINT "product_unit_conversions_factor_price_check" CHECK (
    "factor_to_base" > 0
    AND ("default_unit_price" IS NULL OR "default_unit_price" >= 0)
  );

ALTER TABLE "business"."inventory"
  ADD CONSTRAINT "inventory_reserved_non_negative_check" CHECK ("reserved_quantity" >= 0);

ALTER TABLE "business"."inventory_movements"
  ADD CONSTRAINT "inventory_movements_delta_cost_check" CHECK ("quantity_delta" <> 0 AND "unit_cost" >= 0);

ALTER TABLE "business"."stock_adjustments"
  ADD CONSTRAINT "stock_adjustments_delta_cost_check" CHECK (
    "quantity_delta" <> 0
    AND ("unit_cost" IS NULL OR "unit_cost" >= 0)
    AND ("quantity_delta" < 0 OR "unit_cost" IS NOT NULL)
  );

ALTER TABLE "business"."suppliers"
  ADD CONSTRAINT "suppliers_terms_email_check" CHECK (
    "payment_terms_days" >= 0
    AND ("email" IS NULL OR "email" = LOWER("email"))
  );

ALTER TABLE "business"."purchases"
  ADD CONSTRAINT "purchases_amounts_balance_check" CHECK (
    "subtotal" >= 0
    AND "discount_amount" >= 0
    AND "tax_total" >= 0
    AND "total_amount" >= 0
    AND "paid_amount" >= 0
    AND "outstanding_amount" >= 0
    AND "paid_amount" + "outstanding_amount" = "total_amount"
  );

ALTER TABLE "business"."purchase_items"
  ADD CONSTRAINT "purchase_items_quantities_amounts_check" CHECK (
    "ordered_quantity" > 0
    AND "received_quantity" >= 0
    AND "received_quantity" <= "ordered_quantity"
    AND "conversion_factor" > 0
    AND "base_quantity" > 0
    AND "unit_cost" >= 0
    AND "tax_amount" >= 0
    AND "line_total" >= 0
  );

ALTER TABLE "business"."purchase_payments"
  ADD CONSTRAINT "purchase_payments_amount_positive_check" CHECK ("amount" > 0);

-- Partial & NULLS NOT DISTINCT Unique Indexes
CREATE UNIQUE INDEX "categories_unique_parent_name_key"
  ON "business"."categories" ("tenant_id", "parent_id", "name")
  NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "products_tenant_id_barcode_key"
  ON "business"."products"("tenant_id", "barcode")
  WHERE "barcode" IS NOT NULL;

CREATE UNIQUE INDEX "product_unit_conversions_default_sale_idx"
  ON "business"."product_unit_conversions"("tenant_id", "product_id")
  WHERE "is_default_sale_unit" = true;

CREATE UNIQUE INDEX "product_unit_conversions_default_purchase_idx"
  ON "business"."product_unit_conversions"("tenant_id", "product_id")
  WHERE "is_default_purchase_unit" = true;

CREATE UNIQUE INDEX "purchase_payments_idempotency_key_idx"
  ON "business"."purchase_payments"("tenant_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

-- Enable & Force Row Level Security + Pattern A Isolation Policies on ALL 12 new tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'categories',
      'brands',
      'units',
      'products',
      'product_unit_conversions',
      'inventory',
      'inventory_movements',
      'stock_adjustments',
      'suppliers',
      'purchases',
      'purchase_items',
      'purchase_payments'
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

-- Append-Only Ledger & Financial Record Immutability (Trigger + Role Privilege Revocation)
CREATE OR REPLACE FUNCTION "business"."prevent_immutable_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Records in %.% are append-only and immutable.', TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER "inventory_movements_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."inventory_movements"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "stock_adjustments_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."stock_adjustments"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "purchase_payments_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."purchase_payments"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    REVOKE UPDATE, DELETE ON TABLE
      "business"."inventory_movements",
      "business"."stock_adjustments",
      "business"."purchase_payments"
    FROM retail_erp_app;
  END IF;
END
$$;
