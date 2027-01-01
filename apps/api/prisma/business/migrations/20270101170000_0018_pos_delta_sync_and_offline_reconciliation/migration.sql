-- Migration 0018: POS Delta Sync Indexes & Offline Sale Reconciliation
-- Strictly additive and non-destructive: preserves all existing data, composite FKs,
-- immutability triggers, and FORCE ROW LEVEL SECURITY policies.
-- Note: business.inventory(tenant_id, branch_id, updated_at DESC) already exists from migration 0014.

-- CreateEnums
CREATE TYPE "business"."SaleReconciliationStatus" AS ENUM ('NONE', 'OVERSOLD_OFFLINE', 'RESOLVED');

CREATE TYPE "business"."OfflineSyncConflictStatus" AS ENUM ('OPEN', 'RESOLVED');

-- AlterTable: business.sales (additive offline sync metadata & reconciliation status)
ALTER TABLE "business"."sales"
  ADD COLUMN "offline_receipt_number" VARCHAR(64),
  ADD COLUMN "offline_sold_at" TIMESTAMPTZ(6),
  ADD COLUMN "is_late_offline_sync" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "reconciliation_status" "business"."SaleReconciliationStatus" NOT NULL DEFAULT 'NONE';

-- CreateTable: business.offline_sync_conflicts
CREATE TABLE "business"."offline_sync_conflicts" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "sale_id" UUID NOT NULL,
  "invoice_id" UUID,
  "product_id" UUID NOT NULL,
  "offline_receipt_number" VARCHAR(64) NOT NULL,
  "conflict_type" VARCHAR(32) NOT NULL DEFAULT 'OVERSOLD_OFFLINE',
  "status" "business"."OfflineSyncConflictStatus" NOT NULL DEFAULT 'OPEN',
  "requested_base_qty" DECIMAL(28,10) NOT NULL,
  "available_before_base_qty" DECIMAL(28,10) NOT NULL,
  "balance_after_base_qty" DECIMAL(28,10) NOT NULL,
  "shortfall_base_qty" DECIMAL(28,10) NOT NULL,
  "resolved_at" TIMESTAMPTZ(6),
  "resolved_by_id" UUID,
  "resolution_note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "offline_sync_conflicts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "offline_sync_conflicts_receipt_non_empty_chk" CHECK (length(btrim("offline_receipt_number")) > 0),
  CONSTRAINT "offline_sync_conflicts_type_non_empty_chk" CHECK (length(btrim("conflict_type")) > 0),
  CONSTRAINT "offline_sync_conflicts_requested_base_qty_pos_chk" CHECK ("requested_base_qty" > 0),
  CONSTRAINT "offline_sync_conflicts_shortfall_base_qty_pos_chk" CHECK ("shortfall_base_qty" > 0),
  CONSTRAINT "offline_sync_conflicts_resolution_state_chk" CHECK (
    ("status" = 'OPEN' AND "resolved_at" IS NULL AND "resolved_by_id" IS NULL)
    OR ("status" = 'RESOLVED' AND "resolved_at" IS NOT NULL AND "resolved_by_id" IS NOT NULL)
  )
);

-- CreateIndex: business.offline_sync_conflicts (all leading with tenant_id)
CREATE UNIQUE INDEX "offline_sync_conflicts_tenant_id_id_key"
  ON "business"."offline_sync_conflicts"("tenant_id", "id");

CREATE INDEX "offline_sync_conflicts_tenant_id_status_created_at_idx"
  ON "business"."offline_sync_conflicts"("tenant_id", "status", "created_at" DESC);

CREATE INDEX "offline_sync_conflicts_tenant_id_branch_id_status_created_a_idx"
  ON "business"."offline_sync_conflicts"("tenant_id", "branch_id", "status", "created_at" DESC);

CREATE INDEX "offline_sync_conflicts_tenant_id_sale_id_idx"
  ON "business"."offline_sync_conflicts"("tenant_id", "sale_id");

CREATE INDEX "offline_sync_conflicts_tenant_id_product_id_idx"
  ON "business"."offline_sync_conflicts"("tenant_id", "product_id");

-- CreateIndex: business.sales offline reconciliation & lookup indexes (leading with tenant_id)
CREATE INDEX "sales_tenant_id_reconciliation_status_sold_at_idx"
  ON "business"."sales"("tenant_id", "reconciliation_status", "sold_at" DESC);

CREATE INDEX "sales_tenant_id_branch_id_offline_receipt_number_idx"
  ON "business"."sales"("tenant_id", "branch_id", "offline_receipt_number");

-- CreateIndex: POS delta-sync indexes on products & customers (inventory already indexed in 0014)
CREATE INDEX IF NOT EXISTS "products_tenant_id_updated_at_idx"
  ON "business"."products"("tenant_id", "updated_at" DESC);

CREATE INDEX IF NOT EXISTS "customers_tenant_id_updated_at_idx"
  ON "business"."customers"("tenant_id", "updated_at" DESC);

-- AddForeignKey: intra-business composite tenant-scoped FKs
ALTER TABLE "business"."offline_sync_conflicts"
  ADD CONSTRAINT "offline_sync_conflicts_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."offline_sync_conflicts"
  ADD CONSTRAINT "offline_sync_conflicts_tenant_id_sale_id_fkey"
  FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "business"."sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."offline_sync_conflicts"
  ADD CONSTRAINT "offline_sync_conflicts_tenant_id_invoice_id_fkey"
  FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "business"."invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."offline_sync_conflicts"
  ADD CONSTRAINT "offline_sync_conflicts_tenant_id_product_id_fkey"
  FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row Level Security (FORCE ROW LEVEL SECURITY — Staff & System only)
ALTER TABLE "business"."offline_sync_conflicts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business"."offline_sync_conflicts" FORCE ROW LEVEL SECURITY;

CREATE POLICY staff_tenant_isolation ON "business"."offline_sync_conflicts"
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
    GRANT SELECT, INSERT, UPDATE ON TABLE "business"."offline_sync_conflicts" TO retail_erp_app;
    REVOKE DELETE ON TABLE "business"."offline_sync_conflicts" FROM retail_erp_app;
  END IF;
END
$$;
