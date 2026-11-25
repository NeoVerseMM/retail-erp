-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "business";

-- CreateEnum
CREATE TYPE "business"."ThemePreference" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');

-- CreateEnum
CREATE TYPE "business"."AppLocale" AS ENUM ('EN', 'MY');

-- CreateEnum
CREATE TYPE "business"."SequenceEntityType" AS ENUM ('INVOICE', 'RECEIPT', 'PAYMENT', 'SALE', 'PURCHASE', 'RETURN', 'ADJUSTMENT', 'EXPENSE');

-- CreateEnum
CREATE TYPE "business"."SequenceResetPeriod" AS ENUM ('NONE', 'YEARLY');

-- CreateEnum
CREATE TYPE "business"."AttachmentPurpose" AS ENUM ('IMPORT', 'EXPENSE', 'RECEIPT');

-- CreateEnum
CREATE TYPE "business"."AttachmentStatus" AS ENUM ('PENDING', 'VERIFIED', 'FAILED');

-- CreateEnum
CREATE TYPE "business"."IdempotencyStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "business"."ActorType" AS ENUM ('STAFF', 'CUSTOMER', 'SYSTEM', 'AUTH_LOOKUP');

-- CreateEnum
CREATE TYPE "business"."InventoryMovementType" AS ENUM ('PURCHASE_IN', 'SALE_OUT', 'RETURN_IN', 'ADJUSTMENT', 'OPENING_BALANCE', 'TRANSFER_OUT', 'TRANSFER_IN');

-- CreateEnum
CREATE TYPE "business"."StockAdjustmentReason" AS ENUM ('DAMAGE', 'SHRINKAGE', 'COUNT_CORRECTION', 'OPENING');

-- CreateEnum
CREATE TYPE "business"."PurchaseStatus" AS ENUM ('DRAFT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "business"."SupplierPaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'CARD', 'OTHER');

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

-- CreateEnum
CREATE TYPE "business"."LoyaltyRuleType" AS ENUM ('EARN_ON_PAID', 'REDEEM_VALUE', 'BONUS');

-- CreateEnum
CREATE TYPE "business"."LoyaltyTxType" AS ENUM ('EARN', 'REDEEM', 'EXPIRE', 'REVERSE', 'ADJUST');

-- CreateEnum
CREATE TYPE "business"."ImportBatchType" AS ENUM ('PRODUCTS', 'OPENING_STOCK', 'CUSTOMERS', 'HISTORICAL_INVOICES');

-- CreateEnum
CREATE TYPE "business"."ImportBatchStatus" AS ENUM ('PREVIEWED', 'COMMITTED', 'FAILED');

-- CreateEnum
CREATE TYPE "business"."ExpenseStatus" AS ENUM ('POSTED', 'VOIDED');

-- =============================================================================
-- Core Business Tables (46 tables)
-- =============================================================================

CREATE TABLE "business"."branches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "name_secondary" VARCHAR(160),
    "address" TEXT,
    "phone" VARCHAR(32),
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."roles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(255),
    "max_discount_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."permissions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(96) NOT NULL,
    "module" VARCHAR(48) NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."role_permissions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."membership_role_assignments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "branch_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_role_assignments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."settings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key" VARCHAR(96) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."number_sequences" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID,
    "entity_type" "business"."SequenceEntityType" NOT NULL,
    "prefix" VARCHAR(24) NOT NULL,
    "next_value" BIGINT NOT NULL DEFAULT 1,
    "reset_period" "business"."SequenceResetPeriod" NOT NULL DEFAULT 'YEARLY',
    "current_period_key" VARCHAR(16) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "number_sequences_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."file_attachments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "bucket" VARCHAR(128) NOT NULL,
    "object_key" VARCHAR(512) NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(128) NOT NULL,
    "byte_size" BIGINT NOT NULL,
    "purpose" "business"."AttachmentPurpose" NOT NULL,
    "status" "business"."AttachmentStatus" NOT NULL DEFAULT 'PENDING',
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_attachments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."idempotency_records" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "endpoint" VARCHAR(128) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" VARCHAR(128) NOT NULL,
    "status" "business"."IdempotencyStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "response_status" SMALLINT,
    "response_body" JSONB,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."audit_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "actor_type" "business"."ActorType" NOT NULL,
    "action" VARCHAR(120) NOT NULL,
    "entity_type" VARCHAR(64) NOT NULL,
    "entity_id" UUID NOT NULL,
    "old_values" JSONB,
    "new_values" JSONB,
    "request_id" VARCHAR(64) NOT NULL,
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."customers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "name_secondary" VARCHAR(160),
    "phone" VARCHAR(32),
    "email" VARCHAR(255),
    "address" TEXT,
    "credit_limit" DECIMAL(18,4),
    "is_walk_in" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."customer_users" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "phone" VARCHAR(32) NOT NULL,
    "email" VARCHAR(255),
    "passcode_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."customer_user_preferences" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "theme_mode" "business"."ThemePreference" NOT NULL DEFAULT 'LIGHT',
    "locale" "business"."AppLocale" NOT NULL DEFAULT 'EN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_user_preferences_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."customer_refresh_tokens" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "token_family_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."categories" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "parent_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "name_secondary" VARCHAR(120),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."brands" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "name_secondary" VARCHAR(120),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."units" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "name_secondary" VARCHAR(80),
    "allows_decimal" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."products" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "barcode" VARCHAR(128),
    "name" VARCHAR(200) NOT NULL,
    "name_secondary" VARCHAR(200),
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

CREATE TABLE "business"."suppliers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "name_secondary" VARCHAR(160),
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
    "loyalty_refund_deduction" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "settlement_type" "business"."ReturnSettlementType" NOT NULL,
    "idempotency_key" VARCHAR(128),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_returns_pkey" PRIMARY KEY ("id")
);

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

CREATE TABLE "business"."loyalty_programs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "points_currency_ratio" DECIMAL(18,4) NOT NULL DEFAULT 1,
    "expiry_days" INTEGER,
    "allow_negative_clawback" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_programs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."loyalty_rules" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "rule_type" "business"."LoyaltyRuleType" NOT NULL,
    "min_eligible_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "points_per_unit" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "max_redeem_percent" DECIMAL(5,2) NOT NULL DEFAULT 100,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."loyalty_accounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "current_balance" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "lifetime_earned" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "lifetime_redeemed" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."loyalty_transactions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "tx_type" "business"."LoyaltyTxType" NOT NULL,
    "points_delta" DECIMAL(18,4) NOT NULL,
    "balance_after" DECIMAL(18,4) NOT NULL,
    "reference_type" VARCHAR(64) NOT NULL,
    "reference_id" UUID,
    "notes" TEXT,
    "idempotency_key" VARCHAR(128),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."loyalty_point_lots" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "earn_transaction_id" UUID NOT NULL,
    "earned_points" DECIMAL(18,4) NOT NULL,
    "remaining_points" DECIMAL(18,4) NOT NULL,
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_point_lots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."import_batches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "import_type" "business"."ImportBatchType" NOT NULL,
    "attachment_id" UUID,
    "filename" VARCHAR(255) NOT NULL,
    "status" "business"."ImportBatchStatus" NOT NULL DEFAULT 'PREVIEWED',
    "total_rows" INTEGER NOT NULL,
    "valid_rows" INTEGER NOT NULL,
    "error_summary" JSONB,
    "preview_data" JSONB,
    "imported_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committed_at" TIMESTAMPTZ(6),

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."expense_categories" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "name_secondary" VARCHAR(120),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "business"."expenses" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "expense_number" VARCHAR(64) NOT NULL,
    "status" "business"."ExpenseStatus" NOT NULL DEFAULT 'POSTED',
    "amount" DECIMAL(18,4) NOT NULL,
    "incurred_at" TIMESTAMPTZ(6) NOT NULL,
    "description" TEXT,
    "attachment_id" UUID,
    "idempotency_key" VARCHAR(128),
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_id" UUID,
    "void_reason" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- Indexes & Unique Constraints
-- =============================================================================

CREATE INDEX "branches_tenant_id_is_active_idx" ON "business"."branches"("tenant_id", "is_active");
CREATE UNIQUE INDEX "branches_tenant_id_id_key" ON "business"."branches"("tenant_id", "id");
CREATE UNIQUE INDEX "branches_tenant_id_code_key" ON "business"."branches"("tenant_id", "code");
CREATE UNIQUE INDEX "branches_one_default_per_tenant_idx" ON "business"."branches"("tenant_id") WHERE "is_default" = true;

CREATE INDEX "roles_tenant_id_idx" ON "business"."roles"("tenant_id");
CREATE UNIQUE INDEX "roles_tenant_id_id_key" ON "business"."roles"("tenant_id", "id");
CREATE UNIQUE INDEX "roles_tenant_id_name_key" ON "business"."roles"("tenant_id", "name");

CREATE INDEX "permissions_tenant_id_module_idx" ON "business"."permissions"("tenant_id", "module");
CREATE UNIQUE INDEX "permissions_tenant_id_id_key" ON "business"."permissions"("tenant_id", "id");
CREATE UNIQUE INDEX "permissions_tenant_id_code_key" ON "business"."permissions"("tenant_id", "code");

CREATE INDEX "role_permissions_tenant_id_permission_id_idx" ON "business"."role_permissions"("tenant_id", "permission_id");
CREATE UNIQUE INDEX "role_permissions_tenant_id_role_id_permission_id_key" ON "business"."role_permissions"("tenant_id", "role_id", "permission_id");

CREATE INDEX "membership_role_assignments_tenant_id_membership_id_idx" ON "business"."membership_role_assignments"("tenant_id", "membership_id");
CREATE INDEX "membership_role_assignments_tenant_id_role_id_idx" ON "business"."membership_role_assignments"("tenant_id", "role_id");
CREATE UNIQUE INDEX "membership_role_assignments_unique_scope_key" ON "business"."membership_role_assignments"("tenant_id", "membership_id", "role_id", "branch_id") NULLS NOT DISTINCT;

CREATE INDEX "settings_tenant_id_idx" ON "business"."settings"("tenant_id");
CREATE UNIQUE INDEX "settings_tenant_id_key_key" ON "business"."settings"("tenant_id", "key");

CREATE INDEX "number_sequences_tenant_id_entity_type_idx" ON "business"."number_sequences"("tenant_id", "entity_type");
CREATE UNIQUE INDEX "number_sequences_unique_scope_key" ON "business"."number_sequences"("tenant_id", "branch_id", "entity_type", "current_period_key") NULLS NOT DISTINCT;

CREATE INDEX "file_attachments_tenant_id_purpose_idx" ON "business"."file_attachments"("tenant_id", "purpose");
CREATE UNIQUE INDEX "file_attachments_tenant_id_id_key" ON "business"."file_attachments"("tenant_id", "id");

CREATE INDEX "idempotency_records_tenant_id_expires_at_idx" ON "business"."idempotency_records"("tenant_id", "expires_at");
CREATE UNIQUE INDEX "idempotency_records_tenant_id_endpoint_idempotency_key_key" ON "business"."idempotency_records"("tenant_id", "endpoint", "idempotency_key");

CREATE INDEX "audit_logs_tenant_id_created_at_idx" ON "business"."audit_logs"("tenant_id", "created_at" DESC);
CREATE INDEX "audit_logs_tenant_id_entity_type_entity_id_idx" ON "business"."audit_logs"("tenant_id", "entity_type", "entity_id");

CREATE INDEX "customers_tenant_id_phone_idx" ON "business"."customers"("tenant_id", "phone");
CREATE INDEX "customers_tenant_id_name_secondary_idx" ON "business"."customers"("tenant_id", "name_secondary");
CREATE INDEX "customers_tenant_id_is_active_idx" ON "business"."customers"("tenant_id", "is_active");
CREATE UNIQUE INDEX "customers_tenant_id_id_key" ON "business"."customers"("tenant_id", "id");
CREATE UNIQUE INDEX "customers_tenant_id_code_key" ON "business"."customers"("tenant_id", "code");
CREATE UNIQUE INDEX "customers_one_walk_in_per_tenant_idx" ON "business"."customers"("tenant_id") WHERE "is_walk_in" = true;

CREATE INDEX "customer_users_tenant_id_customer_id_idx" ON "business"."customer_users"("tenant_id", "customer_id");
CREATE UNIQUE INDEX "customer_users_tenant_id_id_key" ON "business"."customer_users"("tenant_id", "id");
CREATE UNIQUE INDEX "customer_users_tenant_id_id_customer_id_key" ON "business"."customer_users"("tenant_id", "id", "customer_id");
CREATE UNIQUE INDEX "customer_users_tenant_id_phone_key" ON "business"."customer_users"("tenant_id", "phone");
CREATE UNIQUE INDEX "customer_users_tenant_id_email_key" ON "business"."customer_users"("tenant_id", "email") WHERE "email" IS NOT NULL;

CREATE INDEX "customer_user_preferences_tenant_id_customer_id_idx" ON "business"."customer_user_preferences"("tenant_id", "customer_id");
CREATE UNIQUE INDEX "customer_user_preferences_tenant_id_id_key" ON "business"."customer_user_preferences"("tenant_id", "id");
CREATE UNIQUE INDEX "customer_user_preferences_tenant_id_customer_user_id_key" ON "business"."customer_user_preferences"("tenant_id", "customer_user_id");
CREATE UNIQUE INDEX "customer_user_preferences_tenant_id_customer_user_id_custom_key" ON "business"."customer_user_preferences"("tenant_id", "customer_user_id", "customer_id");

CREATE UNIQUE INDEX "customer_refresh_tokens_token_hash_key" ON "business"."customer_refresh_tokens"("token_hash");
CREATE INDEX "customer_refresh_tokens_tenant_id_customer_user_id_idx" ON "business"."customer_refresh_tokens"("tenant_id", "customer_user_id");
CREATE INDEX "customer_refresh_tokens_tenant_id_token_family_id_idx" ON "business"."customer_refresh_tokens"("tenant_id", "token_family_id");

CREATE INDEX "categories_tenant_id_parent_id_idx" ON "business"."categories"("tenant_id", "parent_id");
CREATE INDEX "categories_tenant_id_is_active_idx" ON "business"."categories"("tenant_id", "is_active");
CREATE UNIQUE INDEX "categories_tenant_id_id_key" ON "business"."categories"("tenant_id", "id");
CREATE UNIQUE INDEX "categories_unique_parent_name_key" ON "business"."categories"("tenant_id", "parent_id", "name") NULLS NOT DISTINCT;

CREATE INDEX "brands_tenant_id_is_active_idx" ON "business"."brands"("tenant_id", "is_active");
CREATE UNIQUE INDEX "brands_tenant_id_id_key" ON "business"."brands"("tenant_id", "id");
CREATE UNIQUE INDEX "brands_tenant_id_name_key" ON "business"."brands"("tenant_id", "name");

CREATE INDEX "units_tenant_id_idx" ON "business"."units"("tenant_id");
CREATE UNIQUE INDEX "units_tenant_id_id_key" ON "business"."units"("tenant_id", "id");
CREATE UNIQUE INDEX "units_tenant_id_code_key" ON "business"."units"("tenant_id", "code");

CREATE INDEX "products_tenant_id_name_idx" ON "business"."products"("tenant_id", "name");
CREATE INDEX "products_tenant_id_name_secondary_idx" ON "business"."products"("tenant_id", "name_secondary");
CREATE INDEX "products_tenant_id_category_id_idx" ON "business"."products"("tenant_id", "category_id");
CREATE INDEX "products_tenant_id_brand_id_idx" ON "business"."products"("tenant_id", "brand_id");
CREATE INDEX "products_tenant_id_is_active_idx" ON "business"."products"("tenant_id", "is_active");
CREATE UNIQUE INDEX "products_tenant_id_id_key" ON "business"."products"("tenant_id", "id");
CREATE UNIQUE INDEX "products_tenant_id_sku_key" ON "business"."products"("tenant_id", "sku");
CREATE UNIQUE INDEX "products_tenant_id_barcode_key" ON "business"."products"("tenant_id", "barcode") WHERE "barcode" IS NOT NULL;

CREATE INDEX "product_unit_conversions_tenant_id_product_id_idx" ON "business"."product_unit_conversions"("tenant_id", "product_id");
CREATE UNIQUE INDEX "product_unit_conversions_tenant_id_id_key" ON "business"."product_unit_conversions"("tenant_id", "id");
CREATE UNIQUE INDEX "product_unit_conversions_tenant_id_product_id_unit_id_key" ON "business"."product_unit_conversions"("tenant_id", "product_id", "unit_id");
CREATE UNIQUE INDEX "product_unit_conversions_default_sale_idx" ON "business"."product_unit_conversions"("tenant_id", "product_id") WHERE "is_default_sale_unit" = true;
CREATE UNIQUE INDEX "product_unit_conversions_default_purchase_idx" ON "business"."product_unit_conversions"("tenant_id", "product_id") WHERE "is_default_purchase_unit" = true;

CREATE INDEX "inventory_tenant_id_product_id_idx" ON "business"."inventory"("tenant_id", "product_id");
CREATE UNIQUE INDEX "inventory_tenant_id_id_key" ON "business"."inventory"("tenant_id", "id");
CREATE UNIQUE INDEX "inventory_tenant_id_branch_id_product_id_key" ON "business"."inventory"("tenant_id", "branch_id", "product_id");

CREATE INDEX "inventory_movements_tenant_id_branch_id_product_id_created__idx" ON "business"."inventory_movements"("tenant_id", "branch_id", "product_id", "created_at" DESC);
CREATE INDEX "inventory_movements_tenant_id_movement_type_created_at_idx" ON "business"."inventory_movements"("tenant_id", "movement_type", "created_at" DESC);
CREATE INDEX "inventory_movements_tenant_id_reference_type_reference_id_idx" ON "business"."inventory_movements"("tenant_id", "reference_type", "reference_id");

CREATE INDEX "stock_adjustments_tenant_id_branch_id_created_at_idx" ON "business"."stock_adjustments"("tenant_id", "branch_id", "created_at" DESC);
CREATE UNIQUE INDEX "stock_adjustments_tenant_id_id_key" ON "business"."stock_adjustments"("tenant_id", "id");
CREATE UNIQUE INDEX "stock_adjustments_tenant_id_adjustment_number_key" ON "business"."stock_adjustments"("tenant_id", "adjustment_number");

CREATE INDEX "suppliers_tenant_id_name_idx" ON "business"."suppliers"("tenant_id", "name");
CREATE INDEX "suppliers_tenant_id_is_active_idx" ON "business"."suppliers"("tenant_id", "is_active");
CREATE UNIQUE INDEX "suppliers_tenant_id_id_key" ON "business"."suppliers"("tenant_id", "id");
CREATE UNIQUE INDEX "suppliers_tenant_id_code_key" ON "business"."suppliers"("tenant_id", "code");

CREATE INDEX "purchases_tenant_id_branch_id_status_created_at_idx" ON "business"."purchases"("tenant_id", "branch_id", "status", "created_at" DESC);
CREATE INDEX "purchases_tenant_id_supplier_id_status_idx" ON "business"."purchases"("tenant_id", "supplier_id", "status");
CREATE INDEX "purchases_tenant_id_status_due_at_open_idx" ON "business"."purchases"("tenant_id", "status", "due_at") WHERE "outstanding_amount" > 0;
CREATE UNIQUE INDEX "purchases_tenant_id_id_key" ON "business"."purchases"("tenant_id", "id");
CREATE UNIQUE INDEX "purchases_tenant_id_purchase_number_key" ON "business"."purchases"("tenant_id", "purchase_number");

CREATE INDEX "purchase_items_tenant_id_purchase_id_idx" ON "business"."purchase_items"("tenant_id", "purchase_id");
CREATE UNIQUE INDEX "purchase_items_tenant_id_id_key" ON "business"."purchase_items"("tenant_id", "id");

CREATE INDEX "purchase_payments_tenant_id_purchase_id_paid_at_idx" ON "business"."purchase_payments"("tenant_id", "purchase_id", "paid_at" DESC);
CREATE INDEX "purchase_payments_tenant_id_supplier_id_idx" ON "business"."purchase_payments"("tenant_id", "supplier_id");
CREATE UNIQUE INDEX "purchase_payments_idempotency_key_idx" ON "business"."purchase_payments"("tenant_id", "purchase_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;

CREATE INDEX "sales_tenant_id_branch_id_status_created_at_idx" ON "business"."sales"("tenant_id", "branch_id", "status", "created_at" DESC);
CREATE INDEX "sales_tenant_id_customer_id_idx" ON "business"."sales"("tenant_id", "customer_id");
CREATE UNIQUE INDEX "sales_tenant_id_id_key" ON "business"."sales"("tenant_id", "id");
CREATE UNIQUE INDEX "sales_tenant_id_sale_number_key" ON "business"."sales"("tenant_id", "sale_number");
CREATE UNIQUE INDEX "sales_idempotency_key_idx" ON "business"."sales"("tenant_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;

CREATE INDEX "sale_items_tenant_id_sale_id_idx" ON "business"."sale_items"("tenant_id", "sale_id");
CREATE UNIQUE INDEX "sale_items_tenant_id_id_key" ON "business"."sale_items"("tenant_id", "id");

CREATE INDEX "invoices_tenant_id_branch_id_status_issued_at_idx" ON "business"."invoices"("tenant_id", "branch_id", "status", "issued_at" DESC);
CREATE INDEX "invoices_tenant_id_customer_id_status_idx" ON "business"."invoices"("tenant_id", "customer_id", "status");
CREATE INDEX "invoices_tenant_id_status_due_at_open_idx" ON "business"."invoices"("tenant_id", "status", "due_at") WHERE "outstanding_amount" > 0;
CREATE UNIQUE INDEX "invoices_tenant_id_id_key" ON "business"."invoices"("tenant_id", "id");
CREATE UNIQUE INDEX "invoices_tenant_id_id_customer_id_key" ON "business"."invoices"("tenant_id", "id", "customer_id");
CREATE UNIQUE INDEX "invoices_tenant_id_invoice_number_key" ON "business"."invoices"("tenant_id", "invoice_number") WHERE "invoice_number" IS NOT NULL;
CREATE UNIQUE INDEX "invoices_tenant_id_sale_id_key" ON "business"."invoices"("tenant_id", "sale_id") WHERE "sale_id" IS NOT NULL;
CREATE UNIQUE INDEX "invoices_tenant_id_original_invoice_number_key" ON "business"."invoices"("tenant_id", "original_invoice_number") WHERE "original_invoice_number" IS NOT NULL;

CREATE INDEX "invoice_items_tenant_id_invoice_id_idx" ON "business"."invoice_items"("tenant_id", "invoice_id");
CREATE UNIQUE INDEX "invoice_items_tenant_id_id_key" ON "business"."invoice_items"("tenant_id", "id");

CREATE INDEX "invoice_discounts_tenant_id_invoice_id_idx" ON "business"."invoice_discounts"("tenant_id", "invoice_id");
CREATE UNIQUE INDEX "invoice_discounts_tenant_id_id_key" ON "business"."invoice_discounts"("tenant_id", "id");

CREATE UNIQUE INDEX "discount_override_approvals_token_hash_key" ON "business"."discount_override_approvals"("token_hash");
CREATE INDEX "discount_override_approvals_tenant_id_expires_at_idx" ON "business"."discount_override_approvals"("tenant_id", "expires_at");
CREATE INDEX "discount_override_approvals_tenant_id_sale_id_idx" ON "business"."discount_override_approvals"("tenant_id", "sale_id");
CREATE UNIQUE INDEX "discount_override_approvals_tenant_id_id_key" ON "business"."discount_override_approvals"("tenant_id", "id");

CREATE INDEX "payments_tenant_id_branch_id_paid_at_idx" ON "business"."payments"("tenant_id", "branch_id", "paid_at" DESC);
CREATE INDEX "payments_tenant_id_customer_id_status_idx" ON "business"."payments"("tenant_id", "customer_id", "status");
CREATE UNIQUE INDEX "payments_tenant_id_id_key" ON "business"."payments"("tenant_id", "id");
CREATE UNIQUE INDEX "payments_tenant_id_id_customer_id_key" ON "business"."payments"("tenant_id", "id", "customer_id");
CREATE UNIQUE INDEX "payments_tenant_id_payment_number_key" ON "business"."payments"("tenant_id", "payment_number");
CREATE UNIQUE INDEX "payments_idempotency_key_idx" ON "business"."payments"("tenant_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;

CREATE INDEX "payment_allocations_tenant_id_payment_id_idx" ON "business"."payment_allocations"("tenant_id", "payment_id");
CREATE INDEX "payment_allocations_tenant_id_invoice_id_idx" ON "business"."payment_allocations"("tenant_id", "invoice_id");
CREATE INDEX "payment_allocations_tenant_id_customer_id_idx" ON "business"."payment_allocations"("tenant_id", "customer_id");
CREATE UNIQUE INDEX "payment_allocations_tenant_id_id_key" ON "business"."payment_allocations"("tenant_id", "id");

CREATE INDEX "receipts_tenant_id_customer_id_issued_at_idx" ON "business"."receipts"("tenant_id", "customer_id", "issued_at" DESC);
CREATE UNIQUE INDEX "receipts_tenant_id_id_key" ON "business"."receipts"("tenant_id", "id");
CREATE UNIQUE INDEX "receipts_tenant_id_receipt_number_key" ON "business"."receipts"("tenant_id", "receipt_number");
CREATE UNIQUE INDEX "receipts_tenant_id_payment_id_key" ON "business"."receipts"("tenant_id", "payment_id");

CREATE INDEX "sales_returns_tenant_id_branch_id_created_at_idx" ON "business"."sales_returns"("tenant_id", "branch_id", "created_at" DESC);
CREATE INDEX "sales_returns_tenant_id_invoice_id_idx" ON "business"."sales_returns"("tenant_id", "invoice_id");
CREATE INDEX "sales_returns_tenant_id_customer_id_idx" ON "business"."sales_returns"("tenant_id", "customer_id");
CREATE UNIQUE INDEX "sales_returns_tenant_id_id_key" ON "business"."sales_returns"("tenant_id", "id");
CREATE UNIQUE INDEX "sales_returns_tenant_id_return_number_key" ON "business"."sales_returns"("tenant_id", "return_number");
CREATE UNIQUE INDEX "sales_returns_idempotency_key_idx" ON "business"."sales_returns"("tenant_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;

CREATE INDEX "sales_return_items_tenant_id_sales_return_id_idx" ON "business"."sales_return_items"("tenant_id", "sales_return_id");
CREATE INDEX "sales_return_items_tenant_id_invoice_item_id_idx" ON "business"."sales_return_items"("tenant_id", "invoice_item_id");
CREATE UNIQUE INDEX "sales_return_items_tenant_id_id_key" ON "business"."sales_return_items"("tenant_id", "id");

CREATE INDEX "customer_credits_tenant_id_customer_id_remaining_amount_idx" ON "business"."customer_credits"("tenant_id", "customer_id", "remaining_amount");
CREATE UNIQUE INDEX "customer_credits_tenant_id_id_key" ON "business"."customer_credits"("tenant_id", "id");
CREATE UNIQUE INDEX "customer_credits_tenant_id_source_type_source_id_key" ON "business"."customer_credits"("tenant_id", "source_type", "source_id");

CREATE INDEX "loyalty_programs_tenant_id_is_active_idx" ON "business"."loyalty_programs"("tenant_id", "is_active");
CREATE UNIQUE INDEX "loyalty_programs_tenant_id_id_key" ON "business"."loyalty_programs"("tenant_id", "id");
CREATE UNIQUE INDEX "loyalty_programs_one_active_per_tenant_idx" ON "business"."loyalty_programs"("tenant_id") WHERE "is_active" = true;

CREATE INDEX "loyalty_rules_tenant_id_program_id_is_active_idx" ON "business"."loyalty_rules"("tenant_id", "program_id", "is_active");
CREATE UNIQUE INDEX "loyalty_rules_tenant_id_id_key" ON "business"."loyalty_rules"("tenant_id", "id");

CREATE INDEX "loyalty_accounts_tenant_id_program_id_idx" ON "business"."loyalty_accounts"("tenant_id", "program_id");
CREATE UNIQUE INDEX "loyalty_accounts_tenant_id_id_key" ON "business"."loyalty_accounts"("tenant_id", "id");
CREATE UNIQUE INDEX "loyalty_accounts_tenant_id_customer_id_key" ON "business"."loyalty_accounts"("tenant_id", "customer_id");
CREATE UNIQUE INDEX "loyalty_accounts_tenant_id_id_customer_id_key" ON "business"."loyalty_accounts"("tenant_id", "id", "customer_id");

CREATE INDEX "loyalty_transactions_tenant_id_customer_id_created_at_idx" ON "business"."loyalty_transactions"("tenant_id", "customer_id", "created_at" DESC);
CREATE INDEX "loyalty_transactions_tenant_id_account_id_created_at_idx" ON "business"."loyalty_transactions"("tenant_id", "account_id", "created_at" DESC);
CREATE INDEX "loyalty_transactions_tenant_id_tx_type_created_at_idx" ON "business"."loyalty_transactions"("tenant_id", "tx_type", "created_at" DESC);
CREATE INDEX "loyalty_transactions_tenant_id_reference_type_reference_id_idx" ON "business"."loyalty_transactions"("tenant_id", "reference_type", "reference_id");
CREATE UNIQUE INDEX "loyalty_transactions_tenant_id_id_key" ON "business"."loyalty_transactions"("tenant_id", "id");
CREATE UNIQUE INDEX "loyalty_transactions_idempotency_key_idx" ON "business"."loyalty_transactions"("tenant_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;

CREATE INDEX "loyalty_point_lots_tenant_id_account_id_expires_at_remainin_idx" ON "business"."loyalty_point_lots"("tenant_id", "account_id", "expires_at", "remaining_points");
CREATE UNIQUE INDEX "loyalty_point_lots_tenant_id_id_key" ON "business"."loyalty_point_lots"("tenant_id", "id");

CREATE INDEX "import_batches_tenant_id_import_type_created_at_idx" ON "business"."import_batches"("tenant_id", "import_type", "created_at" DESC);
CREATE INDEX "import_batches_tenant_id_status_idx" ON "business"."import_batches"("tenant_id", "status");
CREATE UNIQUE INDEX "import_batches_tenant_id_id_key" ON "business"."import_batches"("tenant_id", "id");

CREATE INDEX "expense_categories_tenant_id_is_active_idx" ON "business"."expense_categories"("tenant_id", "is_active");
CREATE UNIQUE INDEX "expense_categories_tenant_id_id_key" ON "business"."expense_categories"("tenant_id", "id");
CREATE UNIQUE INDEX "expense_categories_tenant_id_name_key" ON "business"."expense_categories"("tenant_id", "name");

CREATE INDEX "expenses_tenant_id_branch_id_incurred_at_idx" ON "business"."expenses"("tenant_id", "branch_id", "incurred_at" DESC);
CREATE INDEX "expenses_tenant_id_category_id_incurred_at_idx" ON "business"."expenses"("tenant_id", "category_id", "incurred_at" DESC);
CREATE INDEX "expenses_tenant_id_status_incurred_at_idx" ON "business"."expenses"("tenant_id", "status", "incurred_at" DESC);
CREATE UNIQUE INDEX "expenses_tenant_id_id_key" ON "business"."expenses"("tenant_id", "id");
CREATE UNIQUE INDEX "expenses_tenant_id_expense_number_key" ON "business"."expenses"("tenant_id", "expense_number");
CREATE UNIQUE INDEX "expenses_idempotency_key_idx" ON "business"."expenses"("tenant_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;

-- =============================================================================
-- Intra-Business Composite Foreign Keys (Zero cross-DB FKs)
-- =============================================================================

ALTER TABLE "business"."role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_role_id_fkey" FOREIGN KEY ("tenant_id", "role_id") REFERENCES "business"."roles"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_permission_id_fkey" FOREIGN KEY ("tenant_id", "permission_id") REFERENCES "business"."permissions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_role_id_fkey" FOREIGN KEY ("tenant_id", "role_id") REFERENCES "business"."roles"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."number_sequences" ADD CONSTRAINT "number_sequences_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."customer_users" ADD CONSTRAINT "customer_users_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."customer_user_preferences" ADD CONSTRAINT "customer_user_preferences_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."customer_user_preferences" ADD CONSTRAINT "customer_user_preferences_tenant_id_customer_user_id_custo_fkey" FOREIGN KEY ("tenant_id", "customer_user_id", "customer_id") REFERENCES "business"."customer_users"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."customer_refresh_tokens" ADD CONSTRAINT "customer_refresh_tokens_tenant_id_customer_user_id_fkey" FOREIGN KEY ("tenant_id", "customer_user_id") REFERENCES "business"."customer_users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."categories" ADD CONSTRAINT "categories_tenant_id_parent_id_fkey" FOREIGN KEY ("tenant_id", "parent_id") REFERENCES "business"."categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."products" ADD CONSTRAINT "products_tenant_id_category_id_fkey" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "business"."categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."products" ADD CONSTRAINT "products_tenant_id_brand_id_fkey" FOREIGN KEY ("tenant_id", "brand_id") REFERENCES "business"."brands"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."products" ADD CONSTRAINT "products_tenant_id_base_unit_id_fkey" FOREIGN KEY ("tenant_id", "base_unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."product_unit_conversions" ADD CONSTRAINT "product_unit_conversions_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."product_unit_conversions" ADD CONSTRAINT "product_unit_conversions_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."inventory" ADD CONSTRAINT "inventory_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."inventory" ADD CONSTRAINT "inventory_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."inventory_movements" ADD CONSTRAINT "inventory_movements_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."inventory_movements" ADD CONSTRAINT "inventory_movements_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."stock_adjustments" ADD CONSTRAINT "stock_adjustments_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."stock_adjustments" ADD CONSTRAINT "stock_adjustments_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchases" ADD CONSTRAINT "purchases_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."purchases" ADD CONSTRAINT "purchases_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "business"."suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchase_items" ADD CONSTRAINT "purchase_items_tenant_id_purchase_id_fkey" FOREIGN KEY ("tenant_id", "purchase_id") REFERENCES "business"."purchases"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."purchase_items" ADD CONSTRAINT "purchase_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."purchase_items" ADD CONSTRAINT "purchase_items_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."purchase_payments" ADD CONSTRAINT "purchase_payments_tenant_id_purchase_id_fkey" FOREIGN KEY ("tenant_id", "purchase_id") REFERENCES "business"."purchases"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."purchase_payments" ADD CONSTRAINT "purchase_payments_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "business"."suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."sales" ADD CONSTRAINT "sales_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sales" ADD CONSTRAINT "sales_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."sale_items" ADD CONSTRAINT "sale_items_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "business"."sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sale_items" ADD CONSTRAINT "sale_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sale_items" ADD CONSTRAINT "sale_items_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "business"."sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_import_batch_id_fkey" FOREIGN KEY ("tenant_id", "import_batch_id") REFERENCES "business"."import_batches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."invoices" ADD CONSTRAINT "invoices_tenant_id_attachment_id_fkey" FOREIGN KEY ("tenant_id", "attachment_id") REFERENCES "business"."file_attachments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."invoice_items" ADD CONSTRAINT "invoice_items_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "business"."invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."invoice_items" ADD CONSTRAINT "invoice_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."invoice_items" ADD CONSTRAINT "invoice_items_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."invoice_discounts" ADD CONSTRAINT "invoice_discounts_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "business"."invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."discount_override_approvals" ADD CONSTRAINT "discount_override_approvals_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."discount_override_approvals" ADD CONSTRAINT "discount_override_approvals_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "business"."sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."discount_override_approvals" ADD CONSTRAINT "discount_override_approvals_tenant_id_consumed_by_invoice__fkey" FOREIGN KEY ("tenant_id", "consumed_by_invoice_id") REFERENCES "business"."invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."payments" ADD CONSTRAINT "payments_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."payments" ADD CONSTRAINT "payments_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."payment_allocations" ADD CONSTRAINT "payment_allocations_tenant_id_payment_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "payment_id", "customer_id") REFERENCES "business"."payments"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."payment_allocations" ADD CONSTRAINT "payment_allocations_tenant_id_invoice_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id", "customer_id") REFERENCES "business"."invoices"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."receipts" ADD CONSTRAINT "receipts_tenant_id_payment_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "payment_id", "customer_id") REFERENCES "business"."payments"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."sales_returns" ADD CONSTRAINT "sales_returns_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sales_returns" ADD CONSTRAINT "sales_returns_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sales_returns" ADD CONSTRAINT "sales_returns_tenant_id_invoice_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id", "customer_id") REFERENCES "business"."invoices"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_sales_return_id_fkey" FOREIGN KEY ("tenant_id", "sales_return_id") REFERENCES "business"."sales_returns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_invoice_item_id_fkey" FOREIGN KEY ("tenant_id", "invoice_item_id") REFERENCES "business"."invoice_items"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "business"."products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."sales_return_items" ADD CONSTRAINT "sales_return_items_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "business"."units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."customer_credits" ADD CONSTRAINT "customer_credits_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."loyalty_rules" ADD CONSTRAINT "loyalty_rules_tenant_id_program_id_fkey" FOREIGN KEY ("tenant_id", "program_id") REFERENCES "business"."loyalty_programs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_tenant_id_program_id_fkey" FOREIGN KEY ("tenant_id", "program_id") REFERENCES "business"."loyalty_programs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_tenant_id_account_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "account_id", "customer_id") REFERENCES "business"."loyalty_accounts"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."loyalty_point_lots" ADD CONSTRAINT "loyalty_point_lots_tenant_id_account_id_fkey" FOREIGN KEY ("tenant_id", "account_id") REFERENCES "business"."loyalty_accounts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."loyalty_point_lots" ADD CONSTRAINT "loyalty_point_lots_tenant_id_earn_transaction_id_fkey" FOREIGN KEY ("tenant_id", "earn_transaction_id") REFERENCES "business"."loyalty_transactions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."import_batches" ADD CONSTRAINT "import_batches_tenant_id_attachment_id_fkey" FOREIGN KEY ("tenant_id", "attachment_id") REFERENCES "business"."file_attachments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."expenses" ADD CONSTRAINT "expenses_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."expenses" ADD CONSTRAINT "expenses_tenant_id_category_id_fkey" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "business"."expense_categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business"."expenses" ADD CONSTRAINT "expenses_tenant_id_attachment_id_fkey" FOREIGN KEY ("tenant_id", "attachment_id") REFERENCES "business"."file_attachments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Check Constraints
-- =============================================================================

ALTER TABLE "business"."roles"
  ADD CONSTRAINT "roles_max_discount_percent_check" CHECK ("max_discount_percent" BETWEEN 0 AND 100);

ALTER TABLE "business"."number_sequences"
  ADD CONSTRAINT "number_sequences_next_value_check" CHECK ("next_value" >= 1);

ALTER TABLE "business"."file_attachments"
  ADD CONSTRAINT "file_attachments_byte_size_check" CHECK ("byte_size" > 0),
  ADD CONSTRAINT "file_attachments_object_key_prefix_check" CHECK ("object_key" LIKE 'tenants/' || "tenant_id"::text || '/%');

ALTER TABLE "business"."customers"
  ADD CONSTRAINT "customers_credit_limit_check" CHECK ("credit_limit" IS NULL OR "credit_limit" >= 0),
  ADD CONSTRAINT "customers_email_lowercase_check" CHECK ("email" IS NULL OR "email" = LOWER("email"));

ALTER TABLE "business"."customer_users"
  ADD CONSTRAINT "customer_users_email_lowercase_check" CHECK ("email" IS NULL OR "email" = LOWER("email"));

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
  ),
  ADD CONSTRAINT "sales_returns_loyalty_refund_deduction_check" CHECK (
    "loyalty_refund_deduction" >= 0
    AND "loyalty_refund_deduction" <= "net_settlement_amount"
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

ALTER TABLE "business"."loyalty_programs"
  ADD CONSTRAINT "loyalty_programs_values_check" CHECK (
    "points_currency_ratio" > 0
    AND ("expiry_days" IS NULL OR "expiry_days" > 0)
  );

ALTER TABLE "business"."loyalty_rules"
  ADD CONSTRAINT "loyalty_rules_values_check" CHECK (
    "min_eligible_amount" >= 0
    AND "points_per_unit" >= 0
    AND "max_redeem_percent" BETWEEN 0 AND 100
  );

ALTER TABLE "business"."loyalty_accounts"
  ADD CONSTRAINT "loyalty_accounts_lifetimes_non_negative_check" CHECK (
    "lifetime_earned" >= 0
    AND "lifetime_redeemed" >= 0
  );

ALTER TABLE "business"."loyalty_transactions"
  ADD CONSTRAINT "loyalty_transactions_delta_nonzero_check" CHECK ("points_delta" <> 0);

ALTER TABLE "business"."loyalty_point_lots"
  ADD CONSTRAINT "loyalty_point_lots_points_check" CHECK (
    "earned_points" > 0
    AND "remaining_points" >= 0
    AND "remaining_points" <= "earned_points"
  );

ALTER TABLE "business"."import_batches"
  ADD CONSTRAINT "import_batches_row_counts_check" CHECK (
    "total_rows" >= 0
    AND "valid_rows" >= 0
    AND "valid_rows" <= "total_rows"
  );

ALTER TABLE "business"."expenses"
  ADD CONSTRAINT "expenses_amount_positive_chk" CHECK ("amount" > 0),
  ADD CONSTRAINT "expenses_status_void_consistency_chk" CHECK (
    (
      "status" = 'POSTED'
      AND "voided_at" IS NULL
      AND "voided_by_id" IS NULL
      AND "void_reason" IS NULL
    )
    OR (
      "status" = 'VOIDED'
      AND "voided_at" IS NOT NULL
      AND "voided_by_id" IS NOT NULL
      AND "void_reason" IS NOT NULL
      AND length(trim("void_reason")) > 0
    )
  );

-- =============================================================================
-- Enable and Force Row Level Security on ALL 46 Business Tables
-- =============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'branches',
      'roles',
      'permissions',
      'role_permissions',
      'membership_role_assignments',
      'settings',
      'number_sequences',
      'file_attachments',
      'idempotency_records',
      'audit_logs',
      'customers',
      'customer_users',
      'customer_user_preferences',
      'customer_refresh_tokens',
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
      'purchase_payments',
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
      'customer_credits',
      'loyalty_programs',
      'loyalty_rules',
      'loyalty_accounts',
      'loyalty_transactions',
      'loyalty_point_lots',
      'import_batches',
      'expense_categories',
      'expenses'
    ])
  LOOP
    EXECUTE format('ALTER TABLE "business".%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE "business".%I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END
$$;

-- Pattern A: Internal Staff / System tables (34 tables)
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'branches',
      'roles',
      'permissions',
      'role_permissions',
      'membership_role_assignments',
      'settings',
      'number_sequences',
      'file_attachments',
      'idempotency_records',
      'audit_logs',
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
      'purchase_payments',
      'sales',
      'sale_items',
      'discount_override_approvals',
      'sales_returns',
      'sales_return_items',
      'customer_credits',
      'loyalty_programs',
      'loyalty_rules',
      'loyalty_point_lots',
      'import_batches',
      'expense_categories',
      'expenses'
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

-- Pattern B: Portal Credential & Refresh Tables
CREATE POLICY customer_users_select_isolation ON "business"."customer_users"
  FOR SELECT
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND (
      NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM', 'AUTH_LOOKUP')
      OR (
        NULLIF(current_setting('app.actor_type', true), '') = 'CUSTOMER'
        AND "customer_id" = NULLIF(current_setting('app.current_customer_id', true), '')::uuid
      )
    )
  );

CREATE POLICY customer_users_insert_isolation ON "business"."customer_users"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

CREATE POLICY customer_users_update_isolation ON "business"."customer_users"
  FOR UPDATE
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM', 'AUTH_LOOKUP')
  )
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM', 'AUTH_LOOKUP')
  );

CREATE POLICY customer_users_delete_isolation ON "business"."customer_users"
  FOR DELETE
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

CREATE POLICY customer_refresh_tokens_isolation ON "business"."customer_refresh_tokens"
  FOR ALL
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM', 'AUTH_LOOKUP')
  )
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM', 'AUTH_LOOKUP')
  );

-- Customer User Preferences: CUSTOMER scoped to tenant_id + customer_id for SELECT/INSERT/UPDATE
CREATE POLICY customer_user_preferences_select_isolation ON "business"."customer_user_preferences"
  FOR SELECT
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND (
      NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
      OR (
        NULLIF(current_setting('app.actor_type', true), '') = 'CUSTOMER'
        AND "customer_id" = NULLIF(current_setting('app.current_customer_id', true), '')::uuid
      )
    )
  );

CREATE POLICY customer_user_preferences_insert_isolation ON "business"."customer_user_preferences"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND (
      NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
      OR (
        NULLIF(current_setting('app.actor_type', true), '') = 'CUSTOMER'
        AND "customer_id" = NULLIF(current_setting('app.current_customer_id', true), '')::uuid
      )
    )
  );

CREATE POLICY customer_user_preferences_update_isolation ON "business"."customer_user_preferences"
  FOR UPDATE
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND (
      NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
      OR (
        NULLIF(current_setting('app.actor_type', true), '') = 'CUSTOMER'
        AND "customer_id" = NULLIF(current_setting('app.current_customer_id', true), '')::uuid
      )
    )
  )
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND (
      NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
      OR (
        NULLIF(current_setting('app.actor_type', true), '') = 'CUSTOMER'
        AND "customer_id" = NULLIF(current_setting('app.current_customer_id', true), '')::uuid
      )
    )
  );

CREATE POLICY customer_user_preferences_delete_isolation ON "business"."customer_user_preferences"
  FOR DELETE
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

-- Pattern C: Portal-Readable Customer Master Table
CREATE POLICY customers_base_tenant_select ON "business"."customers"
  FOR SELECT
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

CREATE POLICY customers_customer_restrictive_select ON "business"."customers"
  AS RESTRICTIVE
  FOR SELECT
  USING (
    NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM', 'AUTH_LOOKUP')
    OR (
      NULLIF(current_setting('app.actor_type', true), '') = 'CUSTOMER'
      AND "id" = NULLIF(current_setting('app.current_customer_id', true), '')::uuid
    )
  );

CREATE POLICY customers_staff_insert ON "business"."customers"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

CREATE POLICY customers_staff_update ON "business"."customers"
  FOR UPDATE
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  )
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

CREATE POLICY customers_staff_delete ON "business"."customers"
  FOR DELETE
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

-- Pattern C: Portal-Readable Commercial & Loyalty Tables with customer_id (6 tables)
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'invoices',
      'payments',
      'payment_allocations',
      'receipts',
      'loyalty_accounts',
      'loyalty_transactions'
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

-- Pattern C: Portal-Readable Invoice Child Tables via parent invoice customer_id (2 tables)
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

-- =============================================================================
-- Immutability Triggers & Functions
-- =============================================================================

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

CREATE TRIGGER "receipts_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."receipts"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "sales_returns_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."sales_returns"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "sales_return_items_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."sales_return_items"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

CREATE TRIGGER "loyalty_transactions_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."loyalty_transactions"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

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
       OR NEW."notes" IS DISTINCT FROM OLD."notes"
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
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
       OR NEW."invoice_id" IS DISTINCT FROM OLD."invoice_id"
    THEN
      RAISE EXCEPTION 'Invoice lines and discounts cannot be reparented across invoices or tenants.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT "status"
    INTO v_status
    FROM "business"."invoices"
    WHERE "tenant_id" = OLD."tenant_id"
      AND "id" = OLD."invoice_id";

    IF v_status IS NULL OR v_status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Invoice lines and discounts are immutable once the invoice leaves DRAFT status.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT "status"
    INTO v_status
    FROM "business"."invoices"
    WHERE "tenant_id" = NEW."tenant_id"
      AND "id" = NEW."invoice_id";

    IF v_status IS NULL OR v_status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Invoice lines and discounts are immutable once the invoice leaves DRAFT status.'
        USING ERRCODE = '42501';
    END IF;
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
     OR NEW."notes" IS DISTINCT FROM OLD."notes"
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

CREATE OR REPLACE FUNCTION "business"."protect_expense_immutability"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Expenses are immutable and cannot be deleted; void instead.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'VOIDED' THEN
    RAISE EXCEPTION 'Voided expenses cannot be modified.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."tenant_id" IS DISTINCT FROM OLD."tenant_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."category_id" IS DISTINCT FROM OLD."category_id"
     OR NEW."expense_number" IS DISTINCT FROM OLD."expense_number"
     OR NEW."amount" IS DISTINCT FROM OLD."amount"
     OR NEW."incurred_at" IS DISTINCT FROM OLD."incurred_at"
     OR NEW."description" IS DISTINCT FROM OLD."description"
     OR NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
    RAISE EXCEPTION 'Commercial expense fields cannot be modified after posting; void instead.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."attachment_id" IS NOT NULL AND NEW."attachment_id" IS DISTINCT FROM OLD."attachment_id" THEN
    RAISE EXCEPTION 'Existing expense attachment cannot be overwritten.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" = 'VOIDED' AND NEW."attachment_id" IS DISTINCT FROM OLD."attachment_id" THEN
    RAISE EXCEPTION 'Expense attachment cannot be modified while voiding.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."status" = 'POSTED' AND (
       NEW."voided_at" IS NOT NULL
       OR NEW."voided_by_id" IS NOT NULL
       OR NEW."void_reason" IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Posted expenses cannot carry void metadata.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER "expenses_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."expenses"
  FOR EACH ROW EXECUTE FUNCTION "business"."protect_expense_immutability"();

-- =============================================================================
-- Least-Privilege Runtime Role Grants & Revocations (retail_erp_app)
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    REVOKE UPDATE, DELETE ON TABLE
      "business"."audit_logs",
      "business"."inventory_movements",
      "business"."stock_adjustments",
      "business"."purchase_payments",
      "business"."receipts",
      "business"."sales_returns",
      "business"."sales_return_items",
      "business"."loyalty_transactions"
    FROM retail_erp_app;

    REVOKE DELETE ON TABLE
      "business"."payments",
      "business"."payment_allocations",
      "business"."loyalty_point_lots",
      "business"."expenses"
    FROM retail_erp_app;

    GRANT SELECT, INSERT, UPDATE ON TABLE "business"."customer_user_preferences" TO retail_erp_app;
  END IF;
END
$$;
