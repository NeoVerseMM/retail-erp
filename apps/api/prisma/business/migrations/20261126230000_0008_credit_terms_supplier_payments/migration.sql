-- Phase 6: Credit Terms, PO Approval & Multi-Invoice Supplier Payments

-- AlterTable: customers.credit_days
ALTER TABLE "business"."customers"
  ADD COLUMN "credit_days" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "business"."customers"
  ADD CONSTRAINT "customers_credit_days_non_negative_chk"
  CHECK ("credit_days" >= 0);

-- AlterTable: supplier_invoices.credit_term_days
ALTER TABLE "business"."supplier_invoices"
  ADD COLUMN "credit_term_days" INTEGER;

ALTER TABLE "business"."supplier_invoices"
  ADD CONSTRAINT "supplier_invoices_credit_term_days_non_negative_chk"
  CHECK ("credit_term_days" IS NULL OR "credit_term_days" >= 0);

-- AlterTable: purchases approval fields + backfill
ALTER TABLE "business"."purchases"
  ADD COLUMN "approved_by_id" UUID,
  ADD COLUMN "approved_at" TIMESTAMPTZ(6);

UPDATE "business"."purchases"
SET
  "approved_by_id" = "created_by_id",
  "approved_at" = "created_at"
WHERE "status" IN (
  'PARTIALLY_RECEIVED'::"business"."PurchaseStatus",
  'RECEIVED'::"business"."PurchaseStatus"
)
AND "approved_at" IS NULL;

ALTER TABLE "business"."purchases"
  ADD CONSTRAINT "purchases_approved_pair_chk"
  CHECK (("approved_by_id" IS NULL) = ("approved_at" IS NULL));

-- CreateTable: business.supplier_payments
CREATE TABLE "business"."supplier_payments" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "supplier_id" UUID NOT NULL,
  "payment_number" VARCHAR(64) NOT NULL,
  "payment_method" "business"."SupplierPaymentMethod" NOT NULL,
  "cashier_session_id" UUID,
  "total_amount" DECIMAL(18,2) NOT NULL,
  "paid_at" TIMESTAMPTZ(6) NOT NULL,
  "reference_no" VARCHAR(120),
  "notes" TEXT,
  "idempotency_key" VARCHAR(128),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplier_payments_total_amount_positive_chk" CHECK ("total_amount" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_tenant_id_id_key" ON "business"."supplier_payments"("tenant_id", "id");
CREATE UNIQUE INDEX "supplier_payments_tenant_id_payment_number_key" ON "business"."supplier_payments"("tenant_id", "payment_number");
CREATE UNIQUE INDEX "supplier_payments_tenant_idempotency_key_idx"
  ON "business"."supplier_payments"("tenant_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX "supplier_payments_tenant_id_supplier_id_paid_at_idx" ON "business"."supplier_payments"("tenant_id", "supplier_id", "paid_at" DESC);
CREATE INDEX "supplier_payments_tenant_id_branch_id_paid_at_idx" ON "business"."supplier_payments"("tenant_id", "branch_id", "paid_at" DESC);
CREATE INDEX "supplier_payments_tenant_id_cashier_session_id_idx" ON "business"."supplier_payments"("tenant_id", "cashier_session_id");

-- AddForeignKey
ALTER TABLE "business"."supplier_payments"
  ADD CONSTRAINT "supplier_payments_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."supplier_payments"
  ADD CONSTRAINT "supplier_payments_tenant_id_supplier_id_fkey"
  FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "business"."suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "business"."supplier_payments"
  ADD CONSTRAINT "supplier_payments_tenant_id_cashier_session_id_fkey"
  FOREIGN KEY ("tenant_id", "cashier_session_id") REFERENCES "business"."cashier_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: purchase_payments.supplier_payment_id
ALTER TABLE "business"."purchase_payments"
  ADD COLUMN "supplier_payment_id" UUID;

CREATE INDEX "purchase_payments_tenant_id_supplier_payment_id_idx"
  ON "business"."purchase_payments"("tenant_id", "supplier_payment_id");

ALTER TABLE "business"."purchase_payments"
  ADD CONSTRAINT "purchase_payments_tenant_supplier_payment_fkey"
  FOREIGN KEY ("tenant_id", "supplier_payment_id") REFERENCES "business"."supplier_payments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row Level Security (FORCE ROW LEVEL SECURITY — Pattern A)
ALTER TABLE "business"."supplier_payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business"."supplier_payments" FORCE ROW LEVEL SECURITY;

CREATE POLICY staff_tenant_isolation ON "business"."supplier_payments"
  FOR ALL
  USING (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  )
  WITH CHECK (
    "tenant_id" = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );

-- Immutability trigger
DROP TRIGGER IF EXISTS "supplier_payments_immutable_trg" ON "business"."supplier_payments";
CREATE TRIGGER "supplier_payments_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."supplier_payments"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

-- Least-Privilege Runtime Role Grants & Revocations (retail_erp_app)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT ON TABLE "business"."supplier_payments" TO retail_erp_app;
    REVOKE UPDATE, DELETE ON TABLE "business"."supplier_payments" FROM retail_erp_app;
  END IF;
END
$$;
