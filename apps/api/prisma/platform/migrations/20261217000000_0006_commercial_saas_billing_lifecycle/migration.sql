-- Commercial SaaS Billing & Subscription Lifecycle (Items #19, #20, #21)
-- Adds annual pricing, subscription grace/expiry lifecycle columns,
-- manual Myanmar MMK subscription invoicing (platform.subscription_invoices),
-- and payment proof verification (platform.subscription_payments).

-- CreateEnum
CREATE TYPE "platform"."BillingCycle" AS ENUM ('MONTHLY', 'ANNUAL');

-- CreateEnum
CREATE TYPE "platform"."SubscriptionInvoiceStatus" AS ENUM ('OPEN', 'PENDING_VERIFICATION', 'PAID', 'OVERDUE', 'VOID');

-- CreateEnum
CREATE TYPE "platform"."SubscriptionPaymentMethod" AS ENUM ('KBZPAY', 'WAVEPAY', 'MMQR', 'BANK_TRANSFER', 'CASH', 'OTHER');

-- CreateEnum
CREATE TYPE "platform"."SubscriptionPaymentStatus" AS ENUM ('SUBMITTED', 'CONFIRMED', 'REJECTED');

-- AlterTable: subscription_plans
ALTER TABLE "platform"."subscription_plans"
  ADD COLUMN "annual_price" DECIMAL(18, 2);

ALTER TABLE "platform"."subscription_plans"
  ADD CONSTRAINT "subscription_plans_annual_price_check"
  CHECK ("annual_price" IS NULL OR "annual_price" >= 0);

-- AlterTable: subscriptions
ALTER TABLE "platform"."subscriptions"
  ADD COLUMN "billing_cycle" "platform"."BillingCycle" NOT NULL DEFAULT 'MONTHLY',
  ADD COLUMN "grace_period_days" SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN "past_due_since" TIMESTAMPTZ(6),
  ADD COLUMN "suspended_at" TIMESTAMPTZ(6);

ALTER TABLE "platform"."subscriptions"
  ADD CONSTRAINT "subscriptions_grace_period_days_check"
  CHECK ("grace_period_days" BETWEEN 0 AND 60);

CREATE INDEX "subscriptions_status_ends_at_idx"
  ON "platform"."subscriptions"("status", "ends_at");

-- CreateTable: subscription_invoices
CREATE TABLE "platform"."subscription_invoices" (
    "id" UUID NOT NULL,
    "invoice_number" VARCHAR(48) NOT NULL,
    "tenant_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "billing_cycle" "platform"."BillingCycle" NOT NULL DEFAULT 'MONTHLY',
    "currency" VARCHAR(8) NOT NULL DEFAULT 'MMK',
    "amount" DECIMAL(18, 2) NOT NULL,
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "due_date" TIMESTAMPTZ(6) NOT NULL,
    "status" "platform"."SubscriptionInvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "notes" VARCHAR(500),
    "issued_by_user_id" UUID,
    "paid_at" TIMESTAMPTZ(6),
    "voided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscription_invoices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_invoices_amount_check" CHECK ("amount" > 0),
    CONSTRAINT "subscription_invoices_period_check" CHECK ("period_end" > "period_start")
);

CREATE UNIQUE INDEX "subscription_invoices_invoice_number_key"
  ON "platform"."subscription_invoices"("invoice_number");

CREATE INDEX "subscription_invoices_tenant_id_created_at_idx"
  ON "platform"."subscription_invoices"("tenant_id", "created_at" DESC);

CREATE INDEX "subscription_invoices_status_due_date_idx"
  ON "platform"."subscription_invoices"("status", "due_date");

-- CreateTable: subscription_payments
CREATE TABLE "platform"."subscription_payments" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "amount" DECIMAL(18, 2) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'MMK',
    "payment_method" "platform"."SubscriptionPaymentMethod" NOT NULL,
    "reference_number" VARCHAR(120) NOT NULL,
    "payer_name" VARCHAR(160),
    "payer_phone" VARCHAR(32),
    "proof_note" VARCHAR(500),
    "paid_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "platform"."SubscriptionPaymentStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submitted_by_user_id" UUID,
    "verified_by_user_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "rejection_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_payments_amount_check" CHECK ("amount" > 0)
);

CREATE INDEX "subscription_payments_invoice_id_created_at_idx"
  ON "platform"."subscription_payments"("invoice_id", "created_at" DESC);

CREATE INDEX "subscription_payments_tenant_id_status_created_at_idx"
  ON "platform"."subscription_payments"("tenant_id", "status", "created_at" DESC);

CREATE INDEX "subscription_payments_status_created_at_idx"
  ON "platform"."subscription_payments"("status", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "platform"."subscription_invoices"
  ADD CONSTRAINT "subscription_invoices_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform"."subscription_invoices"
  ADD CONSTRAINT "subscription_invoices_subscription_id_fkey"
  FOREIGN KEY ("subscription_id") REFERENCES "platform"."subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform"."subscription_invoices"
  ADD CONSTRAINT "subscription_invoices_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "platform"."subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform"."subscription_invoices"
  ADD CONSTRAINT "subscription_invoices_issued_by_user_id_fkey"
  FOREIGN KEY ("issued_by_user_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform"."subscription_payments"
  ADD CONSTRAINT "subscription_payments_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "platform"."subscription_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform"."subscription_payments"
  ADD CONSTRAINT "subscription_payments_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform"."subscription_payments"
  ADD CONSTRAINT "subscription_payments_submitted_by_user_id_fkey"
  FOREIGN KEY ("submitted_by_user_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform"."subscription_payments"
  ADD CONSTRAINT "subscription_payments_verified_by_user_id_fkey"
  FOREIGN KEY ("verified_by_user_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Least-privilege runtime grants (no DELETE on immutable billing records)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE
      "platform"."subscription_invoices",
      "platform"."subscription_payments"
    TO retail_erp_app;
  END IF;
END
$$;
