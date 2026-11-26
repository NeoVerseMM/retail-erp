-- ADR-0018: High-Precision Unit Conversions (6dp), Transaction Quantities (4dp), and Base Quantities (10dp)
-- All type alterations strictly widen existing DECIMAL(18, 1) columns.
-- Adds original entered unit/quantity tracking onto stock_adjustments.

ALTER TABLE "business"."products"
  ALTER COLUMN "reorder_level" TYPE DECIMAL(28, 10);

ALTER TABLE "business"."product_unit_conversions"
  ALTER COLUMN "factor_to_base" TYPE DECIMAL(24, 6);

ALTER TABLE "business"."inventory"
  ALTER COLUMN "quantity_on_hand" TYPE DECIMAL(28, 10),
  ALTER COLUMN "reserved_quantity" TYPE DECIMAL(28, 10);

ALTER TABLE "business"."inventory_movements"
  ALTER COLUMN "quantity_delta" TYPE DECIMAL(28, 10),
  ALTER COLUMN "balance_after" TYPE DECIMAL(28, 10);

ALTER TABLE "business"."stock_adjustments"
  ALTER COLUMN "quantity_delta" TYPE DECIMAL(28, 10),
  ADD COLUMN "unit_id" UUID,
  ADD COLUMN "entered_quantity" DECIMAL(22, 4),
  ADD COLUMN "conversion_factor" DECIMAL(24, 6);

ALTER TABLE "business"."stock_adjustments"
  ADD CONSTRAINT "stock_adjustments_tenant_id_unit_id_fkey"
    FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_adjustments"
  ADD CONSTRAINT "stock_adjustments_entered_unit_check"
    CHECK (
      ("unit_id" IS NULL AND "entered_quantity" IS NULL AND "conversion_factor" IS NULL)
      OR (
        "unit_id" IS NOT NULL
        AND "entered_quantity" IS NOT NULL
        AND "entered_quantity" <> 0
        AND "conversion_factor" IS NOT NULL
        AND "conversion_factor" > 0
      )
    );

CREATE INDEX "stock_adjustments_tenant_id_unit_id_idx"
  ON "business"."stock_adjustments" ("tenant_id", "unit_id");

ALTER TABLE "business"."purchase_items"
  ALTER COLUMN "ordered_quantity" TYPE DECIMAL(22, 4),
  ALTER COLUMN "received_quantity" TYPE DECIMAL(22, 4),
  ALTER COLUMN "returned_quantity" TYPE DECIMAL(22, 4),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(24, 6),
  ALTER COLUMN "base_quantity" TYPE DECIMAL(28, 10);

ALTER TABLE "business"."goods_receipt_items"
  ALTER COLUMN "received_quantity" TYPE DECIMAL(22, 4),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(24, 6),
  ALTER COLUMN "base_quantity" TYPE DECIMAL(28, 10);

ALTER TABLE "business"."purchase_return_items"
  ALTER COLUMN "quantity" TYPE DECIMAL(22, 4),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(24, 6),
  ALTER COLUMN "base_quantity" TYPE DECIMAL(28, 10);

ALTER TABLE "business"."sale_items"
  ALTER COLUMN "quantity" TYPE DECIMAL(22, 4),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(24, 6);

ALTER TABLE "business"."invoice_items"
  ALTER COLUMN "quantity" TYPE DECIMAL(22, 4),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(24, 6),
  ALTER COLUMN "base_quantity" TYPE DECIMAL(28, 10);

ALTER TABLE "business"."sales_return_items"
  ALTER COLUMN "quantity" TYPE DECIMAL(22, 4),
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(24, 6),
  ALTER COLUMN "base_quantity" TYPE DECIMAL(28, 10);
