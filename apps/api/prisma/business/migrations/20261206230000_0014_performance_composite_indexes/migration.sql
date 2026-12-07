-- Phase 4 (AUD-P1-06): Additive tenant-leading composite & partial performance indexes
-- Strictly non-destructive: preserves all composite FKs, immutability triggers, and FORCE ROW LEVEL SECURITY.

-- 1. Line-item product history & report aggregation indexes
CREATE INDEX IF NOT EXISTS "sale_items_tenant_id_product_id_idx"
  ON "business"."sale_items"("tenant_id", "product_id");

CREATE INDEX IF NOT EXISTS "invoice_items_tenant_id_product_id_idx"
  ON "business"."invoice_items"("tenant_id", "product_id");

CREATE INDEX IF NOT EXISTS "purchase_items_tenant_id_product_id_idx"
  ON "business"."purchase_items"("tenant_id", "product_id");

-- Note: goods_receipt_items_tenant_id_product_id_idx was introduced in 0003; retained idempotently.
CREATE INDEX IF NOT EXISTS "goods_receipt_items_tenant_id_product_id_idx"
  ON "business"."goods_receipt_items"("tenant_id", "product_id");

CREATE INDEX IF NOT EXISTS "purchase_return_items_tenant_id_product_id_idx"
  ON "business"."purchase_return_items"("tenant_id", "product_id");

CREATE INDEX IF NOT EXISTS "sales_return_items_tenant_id_product_id_idx"
  ON "business"."sales_return_items"("tenant_id", "product_id");

-- 2. Inventory, stock adjustments & stock movement history / dead-stock anti-join indexes
CREATE INDEX IF NOT EXISTS "inventory_tenant_id_branch_id_updated_at_idx"
  ON "business"."inventory"("tenant_id", "branch_id", "updated_at" DESC);

CREATE INDEX IF NOT EXISTS "inventory_movements_tenant_id_created_at_idx"
  ON "business"."inventory_movements"("tenant_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "inventory_movements_tenant_id_branch_id_created_at_idx"
  ON "business"."inventory_movements"("tenant_id", "branch_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "inventory_movements_tenant_id_product_id_movement_type_crea_idx"
  ON "business"."inventory_movements"("tenant_id", "product_id", "movement_type", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "stock_adjustments_tenant_id_branch_id_product_id_created_at_idx"
  ON "business"."stock_adjustments"("tenant_id", "branch_id", "product_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "stock_adjustments_tenant_id_created_at_idx"
  ON "business"."stock_adjustments"("tenant_id", "created_at" DESC);

-- 3. Sales, invoices, AR aging, payments, receipts & sales returns date-ordered / covering indexes
CREATE INDEX IF NOT EXISTS "sales_tenant_id_branch_id_sold_at_idx"
  ON "business"."sales"("tenant_id", "branch_id", "sold_at" DESC);

CREATE INDEX IF NOT EXISTS "sales_tenant_id_sold_at_idx"
  ON "business"."sales"("tenant_id", "sold_at" DESC);

CREATE INDEX IF NOT EXISTS "invoices_tenant_id_issued_at_idx"
  ON "business"."invoices"("tenant_id", "issued_at" DESC);

CREATE INDEX IF NOT EXISTS "invoices_tenant_id_branch_id_issued_at_idx"
  ON "business"."invoices"("tenant_id", "branch_id", "issued_at" DESC);

CREATE INDEX IF NOT EXISTS "invoices_tenant_branch_open_ar_due_idx"
  ON "business"."invoices" ("tenant_id", "branch_id", "due_at")
  INCLUDE ("customer_id", "outstanding_amount")
  WHERE "outstanding_amount" > 0 AND "status" IN ('FINALIZED', 'MIGRATED');

CREATE INDEX IF NOT EXISTS "payments_tenant_id_status_paid_at_idx"
  ON "business"."payments"("tenant_id", "status", "paid_at" DESC);

CREATE INDEX IF NOT EXISTS "receipts_tenant_id_issued_at_idx"
  ON "business"."receipts"("tenant_id", "issued_at" DESC);

CREATE INDEX IF NOT EXISTS "sales_returns_tenant_id_created_at_idx"
  ON "business"."sales_returns"("tenant_id", "created_at" DESC);

-- 4. Purchases, AP aging, purchase payments & branch-scoped expenses indexes
CREATE INDEX IF NOT EXISTS "purchases_tenant_id_purchased_at_idx"
  ON "business"."purchases"("tenant_id", "purchased_at" DESC);

CREATE INDEX IF NOT EXISTS "purchases_tenant_branch_open_ap_due_idx"
  ON "business"."purchases" ("tenant_id", "branch_id", "due_at")
  INCLUDE ("supplier_id", "outstanding_amount")
  WHERE "outstanding_amount" > 0;

CREATE INDEX IF NOT EXISTS "purchase_payments_tenant_id_paid_at_idx"
  ON "business"."purchase_payments"("tenant_id", "paid_at" DESC);

CREATE INDEX IF NOT EXISTS "expenses_tenant_id_branch_id_status_incurred_at_idx"
  ON "business"."expenses"("tenant_id", "branch_id", "status", "incurred_at" DESC);

-- 5. Loyalty active expiry sweep & customer refresh token maintenance indexes
CREATE INDEX IF NOT EXISTS "loyalty_point_lots_tenant_active_expiry_idx"
  ON "business"."loyalty_point_lots" ("tenant_id", "expires_at")
  WHERE "remaining_points" > 0 AND "expires_at" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "customer_refresh_tokens_tenant_id_expires_at_idx"
  ON "business"."customer_refresh_tokens"("tenant_id", "expires_at");
