-- CreateEnum
CREATE TYPE "business"."SaleChannel" AS ENUM ('POS', 'BACKOFFICE');

-- CreateEnum
CREATE TYPE "business"."SaleStatus" AS ENUM ('DRAFT', 'COMPLETED', 'VOIDED');

-- CreateEnum
CREATE TYPE "business"."InvoiceSourceType" AS ENUM ('LIVE_SALE', 'HISTORICAL_MANUAL', 'HISTORICAL_IMPORT');

-- CreateEnum
CREATE TYPE "business"."InvoiceStatus" AS ENUM ('DRAFT', 'FINALIZED', 'MIGRATED', 'VOIDED');

-- CreateEnum
CREATE TYPE "business"."DiscountType" AS ENUM ('FIXED', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "business"."CustomerPaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'CARD', 'CREDIT_NOTE', 'LOYALTY', 'OTHER');

-- CreateEnum
CREATE TYPE "business"."PaymentStatus" AS ENUM ('POSTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "business"."ReturnSettlementType" AS ENUM ('CASH_REFUND', 'CREDIT_NOTE');

-- CreateEnum
CREATE TYPE "business"."CustomerCreditSourceType" AS ENUM ('SALES_RETURN', 'OVERPAYMENT');

-- CreateTable
CREATE TABLE "business"."sales" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "sale_number" VARCHAR(64) NOT NULL,
    "channel" "business"."SaleChannel" NOT NULL DEFAULT 'POS',
    "status" "business"."SaleStatus" NOT NULL DEFAULT 'DRAFT',
    "sold_at" TIMESTAMPTZ(6) NOT NULL,
    "cashier_id" UUID NOT NULL,
    "discount_type" "business"."DiscountType",
    "discount_value" DECIMAL(18,4),
    "discount_reason" TEXT,
    "notes" TEXT,
    "idempotency_key" VARCHAR(128),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."sale_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "conversion_factor" DECIMAL(18,4) NOT NULL,
    "catalog_unit_price" DECIMAL(18,4) NOT NULL,
    "actual_unit_price" DECIMAL(18,4) NOT NULL,
    "line_total" DECIMAL(18,4) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."invoices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "sale_id" UUID,
    "invoice_number" VARCHAR(64),
    "original_invoice_number" VARCHAR(64),
    "source_type" "business"."InvoiceSourceType" NOT NULL DEFAULT 'LIVE_SALE',
    "status" "business"."InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "issued_at" TIMESTAMPTZ(6) NOT NULL,
    "due_at" TIMESTAMPTZ(6),
    "finalized_at" TIMESTAMPTZ(6),
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_id" UUID,
    "void_reason" TEXT,
    "subtotal" DECIMAL(18,4) NOT NULL,
    "discount_total" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(18,4) NOT NULL,
    "paid_total" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "credited_total" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "returned_total" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "outstanding_amount" DECIMAL(18,4) NOT NULL,
    "notes" TEXT,
    "import_batch_id" UUID,
    "import_source" VARCHAR(64),
    "imported_by_id" UUID,
    "attachment_id" UUID,
    "created_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."invoice_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "product_id" UUID,
    "description_snapshot" VARCHAR(255) NOT NULL,
    "unit_id" UUID NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "conversion_factor" DECIMAL(18,4) NOT NULL,
    "base_quantity" DECIMAL(18,4) NOT NULL,
    "catalog_unit_price" DECIMAL(18,4) NOT NULL,
    "actual_unit_price" DECIMAL(18,4) NOT NULL,
    "discount_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(18,4) NOT NULL,
    "price_override_approved_by_id" UUID,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."invoice_discounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "discount_type" "business"."DiscountType" NOT NULL,
    "discount_value" DECIMAL(18,4) NOT NULL,
    "computed_amount" DECIMAL(18,4) NOT NULL,
    "reason" TEXT,
    "applied_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."discount_override_approvals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_id" UUID,
    "token_hash" VARCHAR(64) NOT NULL,
    "cart_payload_hash" VARCHAR(64) NOT NULL,
    "effective_discount_percent" DECIMAL(5,2) NOT NULL,
    "approved_discount_total" DECIMAL(18,4) NOT NULL,
    "reason" TEXT NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "approved_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "consumed_by_invoice_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discount_override_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "payment_number" VARCHAR(64) NOT NULL,
    "payment_method" "business"."CustomerPaymentMethod" NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "unallocated_amount" DECIMAL(18,4) NOT NULL,
    "status" "business"."PaymentStatus" NOT NULL DEFAULT 'POSTED',
    "reversed_at" TIMESTAMPTZ(6),
    "reversed_by_id" UUID,
    "reversal_reason" TEXT,
    "credit_usages_json" JSONB,
    "paid_at" TIMESTAMPTZ(6) NOT NULL,
    "reference_no" VARCHAR(120),
    "notes" TEXT,
    "idempotency_key" VARCHAR(128),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."payment_allocations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "allocated_amount" DECIMAL(18,4) NOT NULL,
    "reversed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."receipts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "receipt_number" VARCHAR(64) NOT NULL,
    "issued_at" TIMESTAMPTZ(6) NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "notes" TEXT,
    "issued_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."sales_returns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "return_number" VARCHAR(64) NOT NULL,
    "reason" TEXT NOT NULL,
    "total_refund_amount" DECIMAL(18,4) NOT NULL,
    "ar_credit_applied" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "net_settlement_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "settlement_type" "business"."ReturnSettlementType" NOT NULL,
    "idempotency_key" VARCHAR(128),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."sales_return_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sales_return_id" UUID NOT NULL,
    "invoice_item_id" UUID NOT NULL,
    "product_id" UUID,
    "unit_id" UUID NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "conversion_factor" DECIMAL(18,4) NOT NULL,
    "base_quantity" DECIMAL(18,4) NOT NULL,
    "unit_price" DECIMAL(18,4) NOT NULL,
    "discount_refund_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "tax_refund_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "sales_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."customer_credits" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "source_type" "business"."CustomerCreditSourceType" NOT NULL,
    "source_id" UUID NOT NULL,
    "original_amount" DECIMAL(18,4) NOT NULL,
    "remaining_amount" DECIMAL(18,4) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_credits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_tenant_id_branch_id_status_created_at_idx" ON "business"."sales"("tenant_id", "branch_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "sales_tenant_id_customer_id_idx" ON "business"."sales"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_tenant_id_id_key" ON "business"."sales"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_tenant_id_sale_number_key" ON "business"."sales"("tenant_id", "sale_number");

-- CreateIndex
CREATE INDEX "sale_items_tenant_id_sale_id_idx" ON "business"."sale_items"("tenant_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_items_tenant_id_id_key" ON "business"."sale_items"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "invoices_tenant_id_branch_id_status_issued_at_idx" ON "business"."invoices"("tenant_id", "branch_id", "status", "issued_at" DESC);

-- CreateIndex
CREATE INDEX "invoices_tenant_id_customer_id_status_idx" ON "business"."invoices"("tenant_id", "customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_tenant_id_id_key" ON "business"."invoices"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_tenant_id_id_customer_id_key" ON "business"."invoices"("tenant_id", "id", "customer_id");

-- CreateIndex
CREATE INDEX "invoice_items_tenant_id_invoice_id_idx" ON "business"."invoice_items"("tenant_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_items_tenant_id_id_key" ON "business"."invoice_items"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "invoice_discounts_tenant_id_invoice_id_idx" ON "business"."invoice_discounts"("tenant_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_discounts_tenant_id_id_key" ON "business"."invoice_discounts"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "discount_override_approvals_token_hash_key" ON "business"."discount_override_approvals"("token_hash");

-- CreateIndex
CREATE INDEX "discount_override_approvals_tenant_id_expires_at_idx" ON "business"."discount_override_approvals"("tenant_id", "expires_at");

-- CreateIndex
CREATE INDEX "discount_override_approvals_tenant_id_sale_id_idx" ON "business"."discount_override_approvals"("tenant_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "discount_override_approvals_tenant_id_id_key" ON "business"."discount_override_approvals"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "payments_tenant_id_branch_id_paid_at_idx" ON "business"."payments"("tenant_id", "branch_id", "paid_at" DESC);

-- CreateIndex
CREATE INDEX "payments_tenant_id_customer_id_status_idx" ON "business"."payments"("tenant_id", "customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_id_key" ON "business"."payments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_id_customer_id_key" ON "business"."payments"("tenant_id", "id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_payment_number_key" ON "business"."payments"("tenant_id", "payment_number");

-- CreateIndex
CREATE INDEX "payment_allocations_tenant_id_payment_id_idx" ON "business"."payment_allocations"("tenant_id", "payment_id");

-- CreateIndex
CREATE INDEX "payment_allocations_tenant_id_invoice_id_idx" ON "business"."payment_allocations"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "payment_allocations_tenant_id_customer_id_idx" ON "business"."payment_allocations"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocations_tenant_id_id_key" ON "business"."payment_allocations"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "receipts_tenant_id_customer_id_issued_at_idx" ON "business"."receipts"("tenant_id", "customer_id", "issued_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "receipts_tenant_id_id_key" ON "business"."receipts"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_tenant_id_receipt_number_key" ON "business"."receipts"("tenant_id", "receipt_number");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_tenant_id_payment_id_key" ON "business"."receipts"("tenant_id", "payment_id");

-- CreateIndex
CREATE INDEX "sales_returns_tenant_id_branch_id_created_at_idx" ON "business"."sales_returns"("tenant_id", "branch_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "sales_returns_tenant_id_invoice_id_idx" ON "business"."sales_returns"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "sales_returns_tenant_id_customer_id_idx" ON "business"."sales_returns"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_returns_tenant_id_id_key" ON "business"."sales_returns"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_returns_tenant_id_return_number_key" ON "business"."sales_returns"("tenant_id", "return_number");

-- CreateIndex
CREATE INDEX "sales_return_items_tenant_id_sales_return_id_idx" ON "business"."sales_return_items"("tenant_id", "sales_return_id");

-- CreateIndex
CREATE INDEX "sales_return_items_tenant_id_invoice_item_id_idx" ON "business"."sales_return_items"("tenant_id", "invoice_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_return_items_tenant_id_id_key" ON "business"."sales_return_items"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "customer_credits_tenant_id_customer_id_remaining_amount_idx" ON "business"."customer_credits"("tenant_id", "customer_id", "remaining_amount");

-- CreateIndex
CREATE UNIQUE INDEX "customer_credits_tenant_id_id_key" ON "business"."customer_credits"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_credits_tenant_id_source_type_source_id_key" ON "business"."customer_credits"("tenant_id", "source_type", "source_id");

-- AddForeignKey
ALTER TABLE "business"."sales" ADD CONSTRAINT "sales_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales" ADD CONSTRAINT "sales_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales" ADD CONSTRAINT "sales_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sale_items" ADD CONSTRAINT "sale_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sale_items" ADD CONSTRAINT "sale_items_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "business"."sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sale_items" ADD CONSTRAINT "sale_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sale_items" ADD CONSTRAINT "sale_items_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "business"."sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_attachment_id_fkey" FOREIGN KEY ("tenant_id", "attachment_id") REFERENCES "business"."file_attachments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoice_items" ADD CONSTRAINT "invoice_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoice_items" ADD CONSTRAINT "invoice_items_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "business"."invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoice_items" ADD CONSTRAINT "invoice_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoice_items" ADD CONSTRAINT "invoice_items_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoice_discounts" ADD CONSTRAINT "invoice_discounts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."invoice_discounts" ADD CONSTRAINT "invoice_discounts_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "business"."invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."discount_override_approvals" ADD CONSTRAINT "discount_override_approvals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."discount_override_approvals" ADD CONSTRAINT "discount_override_approvals_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."discount_override_approvals" ADD CONSTRAINT "discount_override_approvals_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "business"."sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."discount_override_approvals" ADD CONSTRAINT "discount_override_approvals_tenant_id_consumed_by_invoice__fkey" FOREIGN KEY ("tenant_id", "consumed_by_invoice_id") REFERENCES "business"."invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payments" ADD CONSTRAINT "payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payments" ADD CONSTRAINT "payments_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payments" ADD CONSTRAINT "payments_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payment_allocations" ADD CONSTRAINT "payment_allocations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payment_allocations" ADD CONSTRAINT "payment_allocations_tenant_id_payment_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "payment_id", "customer_id") REFERENCES "business"."payments"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."payment_allocations" ADD CONSTRAINT "payment_allocations_tenant_id_invoice_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id", "customer_id") REFERENCES "business"."invoices"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."receipts" ADD CONSTRAINT "receipts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."receipts" ADD CONSTRAINT "receipts_tenant_id_payment_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "payment_id", "customer_id") REFERENCES "business"."payments"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_returns" ADD CONSTRAINT "sales_returns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_returns" ADD CONSTRAINT "sales_returns_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_returns" ADD CONSTRAINT "sales_returns_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_returns" ADD CONSTRAINT "sales_returns_tenant_id_invoice_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id", "customer_id") REFERENCES "business"."invoices"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_sales_return_id_fkey" FOREIGN KEY ("tenant_id", "sales_return_id") REFERENCES "business"."sales_returns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_invoice_item_id_fkey" FOREIGN KEY ("tenant_id", "invoice_item_id") REFERENCES "business"."invoice_items"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_credits" ADD CONSTRAINT "customer_credits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_credits" ADD CONSTRAINT "customer_credits_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Milestone 3 Hardening: Check Constraints, Partial Uniques, Pattern A/C RLS,
-- Immutability Triggers & Append-Only Privileges
-- =============================================================================

-- Check Constraints
ALTER TABLE "business"."sales"
  ADD CONSTRAINT "sales_discount_value_check" CHECK (
    "discount_value" IS NULL
    OR (
      "discount_value" >= 0
      AND ("discount_type" <> 'PERCENTAGE' OR "discount_value" <= 100)
    )
  );

ALTER TABLE "business"."sale_items"
  ADD CONSTRAINT "sale_items_quantities_prices_check" CHECK (
    "quantity" > 0
    AND "conversion_factor" > 0
    AND "catalog_unit_price" >= 0
    AND "actual_unit_price" >= 0
    AND "line_total" >= 0
  );

ALTER TABLE "business"."invoices"
  ADD CONSTRAINT "invoices_amounts_balance_check" CHECK (
    "subtotal" >= 0
    AND "discount_total" >= 0
    AND "tax_total" >= 0
    AND "grand_total" >= 0
    AND "paid_total" >= 0
    AND "credited_total" >= 0
    AND "returned_total" >= 0
    AND "outstanding_amount" >= 0
    AND "returned_total" <= "grand_total"
    AND "credited_total" <= "returned_total"
    AND "paid_total" >= ("returned_total" - "credited_total")
    AND (
      (
        "status" = 'VOIDED'
        AND "paid_total" = 0
        AND "returned_total" = 0
        AND "credited_total" = 0
        AND "outstanding_amount" = 0
      )
      OR (
        "status" <> 'VOIDED'
        AND "paid_total" + "credited_total" + "outstanding_amount" = "grand_total"
      )
    )
    AND ("status" = 'DRAFT' OR "invoice_number" IS NOT NULL)
  );

ALTER TABLE "business"."invoice_items"
  ADD CONSTRAINT "invoice_items_quantities_prices_check" CHECK (
    "quantity" > 0
    AND "conversion_factor" > 0
    AND "base_quantity" > 0
    AND "catalog_unit_price" >= 0
    AND "actual_unit_price" >= 0
    AND "discount_amount" >= 0
    AND "tax_rate" BETWEEN 0 AND 100
    AND "tax_amount" >= 0
    AND "line_total" >= 0
  );

ALTER TABLE "business"."invoice_discounts"
  ADD CONSTRAINT "invoice_discounts_values_check" CHECK (
    "discount_value" >= 0
    AND "computed_amount" >= 0
    AND ("discount_type" <> 'PERCENTAGE' OR "discount_value" <= 100)
  );

ALTER TABLE "business"."discount_override_approvals"
  ADD CONSTRAINT "discount_override_approvals_values_check" CHECK (
    "effective_discount_percent" BETWEEN 0 AND 100
    AND "approved_discount_total" >= 0
  );

ALTER TABLE "business"."payments"
  ADD CONSTRAINT "payments_amounts_status_check" CHECK (
    "amount" > 0
    AND "unallocated_amount" >= 0
    AND "unallocated_amount" <= "amount"
    AND ("status" <> 'REVERSED' OR "unallocated_amount" = 0)
  );

ALTER TABLE "business"."payment_allocations"
  ADD CONSTRAINT "payment_allocations_allocated_amount_positive_check" CHECK ("allocated_amount" > 0);

ALTER TABLE "business"."receipts"
  ADD CONSTRAINT "receipts_amount_positive_check" CHECK ("amount" > 0);

ALTER TABLE "business"."sales_returns"
  ADD CONSTRAINT "sales_returns_amounts_check" CHECK (
    "total_refund_amount" > 0
    AND "ar_credit_applied" >= 0
    AND "net_settlement_amount" >= 0
    AND "ar_credit_applied" + "net_settlement_amount" = "total_refund_amount"
  );

ALTER TABLE "business"."sales_return_items"
  ADD CONSTRAINT "sales_return_items_quantities_amounts_check" CHECK (
    "quantity" > 0
    AND "conversion_factor" > 0
    AND "base_quantity" > 0
    AND "unit_price" >= 0
    AND "discount_refund_amount" >= 0
    AND "tax_refund_amount" >= 0
    AND "line_total" >= 0
  );

ALTER TABLE "business"."customer_credits"
  ADD CONSTRAINT "customer_credits_amounts_check" CHECK (
    "original_amount" > 0
    AND "remaining_amount" >= 0
    AND "remaining_amount" <= "original_amount"
  );

-- Partial Unique Indexes
CREATE UNIQUE INDEX "sales_idempotency_key_idx"
  ON "business"."sales"("tenant_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

CREATE UNIQUE INDEX "invoices_tenant_id_invoice_number_key"
  ON "business"."invoices"("tenant_id", "invoice_number")
  WHERE "invoice_number" IS NOT NULL;

CREATE UNIQUE INDEX "invoices_tenant_id_sale_id_key"
  ON "business"."invoices"("tenant_id", "sale_id")
  WHERE "sale_id" IS NOT NULL;

CREATE UNIQUE INDEX "invoices_tenant_id_original_invoice_number_key"
  ON "business"."invoices"("tenant_id", "original_invoice_number")
  WHERE "original_invoice_number" IS NOT NULL;

CREATE UNIQUE INDEX "payments_idempotency_key_idx"
  ON "business"."payments"("tenant_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

CREATE UNIQUE INDEX "sales_returns_idempotency_key_idx"
  ON "business"."sales_returns"("tenant_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

-- Enable & Force Row Level Security on ALL 12 new tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'sales',
      'sale_items',
      'invoices',
      'invoice_items',
      'invoice_discounts',
      'discount_override_approvals',
      'payments',
      'payment_allocations',
      'receipts',
      'sales_returns',
      'sales_return_items',
      'customer_credits'
    ])
  LOOP
    EXECUTE format('ALTER TABLE "business".%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE "business".%I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END
$$;

-- Pattern A: Internal Staff / System Tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'sales',
      'sale_items',
      'discount_override_approvals',
      'sales_returns',
      'sales_return_items',
      'customer_credits'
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

-- Pattern C: Portal-Readable Commercial Tables with direct customer_id (SELECT-only for CUSTOMER)
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'invoices',
      'payments',
      'payment_allocations',
      'receipts'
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

-- Pattern C: Portal-Readable Invoice Child Tables via parent invoice customer_id (SELECT-only for CUSTOMER)
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'invoice_items',
      'invoice_discounts'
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
            AND EXISTS (
              SELECT 1
              FROM "business"."invoices" i
              WHERE i."tenant_id" = %I."tenant_id"
                AND i."id" = %I."invoice_id"
                AND i."customer_id" = NULLIF(current_setting('app.current_customer_id', true), '')::uuid
            )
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
    $pol$, tbl, tbl, tbl, tbl, tbl, tbl, tbl);
  END LOOP;
END
$$;

-- Immutability Triggers (OBD-06 & Financial Ledgers)
CREATE OR REPLACE FUNCTION "business"."enforce_invoice_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Only DRAFT invoices may be deleted (status=%).', OLD."status"
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD."status" = 'VOIDED' THEN
    RAISE EXCEPTION 'VOIDED invoices are strictly immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" IN ('FINALIZED', 'MIGRATED') THEN
    IF NEW."id" IS DISTINCT FROM OLD."id"
       OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
       OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
       OR NEW."customer_id" IS DISTINCT FROM OLD."customer_id"
       OR NEW."sale_id" IS DISTINCT FROM OLD."sale_id"
       OR NEW."invoice_number" IS DISTINCT FROM OLD."invoice_number"
       OR NEW."original_invoice_number" IS DISTINCT FROM OLD."original_invoice_number"
       OR NEW."source_type" IS DISTINCT FROM OLD."source_type"
       OR NEW."issued_at" IS DISTINCT FROM OLD."issued_at"
       OR NEW."due_at" IS DISTINCT FROM OLD."due_at"
       OR NEW."finalized_at" IS DISTINCT FROM OLD."finalized_at"
       OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal"
       OR NEW."discount_total" IS DISTINCT FROM OLD."discount_total"
       OR NEW."tax_total" IS DISTINCT FROM OLD."tax_total"
       OR NEW."grand_total" IS DISTINCT FROM OLD."grand_total"
       OR NEW."import_batch_id" IS DISTINCT FROM OLD."import_batch_id"
       OR NEW."import_source" IS DISTINCT FROM OLD."import_source"
       OR NEW."imported_by_id" IS DISTINCT FROM OLD."imported_by_id"
       OR NEW."attachment_id" IS DISTINCT FROM OLD."attachment_id"
       OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
       OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
    THEN
      RAISE EXCEPTION 'Commercial fields on finalized/migrated invoices are immutable.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW."status" IS DISTINCT FROM OLD."status" THEN
      IF NOT (
        OLD."status" = 'FINALIZED'
        AND NEW."status" = 'VOIDED'
        AND OLD."paid_total" = 0
        AND OLD."returned_total" = 0
        AND NEW."paid_total" = 0
        AND NEW."returned_total" = 0
        AND NEW."credited_total" = 0
        AND NEW."outstanding_amount" = 0
        AND NEW."voided_at" IS NOT NULL
        AND NEW."voided_by_id" IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'Invalid status transition on finalized/migrated invoice.'
          USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NEW."voided_at" IS DISTINCT FROM OLD."voided_at"
         OR NEW."voided_by_id" IS DISTINCT FROM OLD."voided_by_id"
         OR NEW."void_reason" IS DISTINCT FROM OLD."void_reason"
      THEN
        RAISE EXCEPTION 'Void metadata cannot be modified without VOIDED transition.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "invoices_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."invoices"
  FOR EACH ROW EXECUTE FUNCTION "business"."enforce_invoice_immutability"();

CREATE OR REPLACE FUNCTION "business"."enforce_invoice_child_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status "business"."InvoiceStatus";
  v_tenant_id uuid;
  v_invoice_id uuid;
BEGIN
  v_tenant_id := COALESCE(NEW."tenant_id", OLD."tenant_id");
  v_invoice_id := COALESCE(NEW."invoice_id", OLD."invoice_id");

  SELECT "status"
  INTO v_status
  FROM "business"."invoices"
  WHERE "tenant_id" = v_tenant_id
    AND "id" = v_invoice_id;

  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Invoice lines and discounts are immutable once the invoice leaves DRAFT status.'
      USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER "invoice_items_immutability_trg"
  BEFORE INSERT OR UPDATE OR DELETE ON "business"."invoice_items"
  FOR EACH ROW EXECUTE FUNCTION "business"."enforce_invoice_child_immutability"();

CREATE TRIGGER "invoice_discounts_immutability_trg"
  BEFORE INSERT OR UPDATE OR DELETE ON "business"."invoice_discounts"
  FOR EACH ROW EXECUTE FUNCTION "business"."enforce_invoice_child_immutability"();

CREATE OR REPLACE FUNCTION "business"."enforce_payment_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Records in business.payments cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'REVERSED' THEN
    RAISE EXCEPTION 'REVERSED payments are strictly immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."customer_id" IS DISTINCT FROM OLD."customer_id"
     OR NEW."payment_number" IS DISTINCT FROM OLD."payment_number"
     OR NEW."payment_method" IS DISTINCT FROM OLD."payment_method"
     OR NEW."amount" IS DISTINCT FROM OLD."amount"
     OR NEW."credit_usages_json" IS DISTINCT FROM OLD."credit_usages_json"
     OR NEW."paid_at" IS DISTINCT FROM OLD."paid_at"
     OR NEW."reference_no" IS DISTINCT FROM OLD."reference_no"
     OR NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
  THEN
    RAISE EXCEPTION 'Commercial fields on business.payments are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    IF NOT (
      OLD."status" = 'POSTED'
      AND NEW."status" = 'REVERSED'
      AND NEW."unallocated_amount" = 0
      AND NEW."reversed_at" IS NOT NULL
      AND NEW."reversed_by_id" IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Invalid payment status transition.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW."reversed_at" IS DISTINCT FROM OLD."reversed_at"
       OR NEW."reversed_by_id" IS DISTINCT FROM OLD."reversed_by_id"
       OR NEW."reversal_reason" IS DISTINCT FROM OLD."reversal_reason"
    THEN
      RAISE EXCEPTION 'Reversal metadata requires REVERSED status transition.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "payments_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."payments"
  FOR EACH ROW EXECUTE FUNCTION "business"."enforce_payment_immutability"();

CREATE OR REPLACE FUNCTION "business"."enforce_payment_allocation_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Records in business.payment_allocations cannot be deleted.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."reversed_at" IS NOT NULL THEN
    RAISE EXCEPTION 'Reversed payment allocations are strictly immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."payment_id" IS DISTINCT FROM OLD."payment_id"
     OR NEW."invoice_id" IS DISTINCT FROM OLD."invoice_id"
     OR NEW."customer_id" IS DISTINCT FROM OLD."customer_id"
     OR NEW."allocated_amount" IS DISTINCT FROM OLD."allocated_amount"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
     OR NEW."reversed_at" IS NULL
  THEN
    RAISE EXCEPTION 'Payment allocations only support one-way reversed_at marking.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "payment_allocations_immutability_trg"
  BEFORE UPDATE OR DELETE ON "business"."payment_allocations"
  FOR EACH ROW EXECUTE FUNCTION "business"."enforce_payment_allocation_immutability"();

CREATE TRIGGER "receipts_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."receipts"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "sales_returns_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."sales_returns"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "sales_return_items_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."sales_return_items"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

-- Runtime Least-Privilege Append-Only Revocations
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    REVOKE UPDATE, DELETE ON TABLE
      "business"."receipts",
      "business"."sales_returns",
      "business"."sales_return_items"
    FROM retail_erp_app;

    REVOKE DELETE ON TABLE
      "business"."payments",
      "business"."payment_allocations"
    FROM retail_erp_app;
  END IF;
END
$$;
