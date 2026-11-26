-- Phase 7: Document Print Logs & Thermal Reprint Audit Trail

-- CreateEnum
CREATE TYPE "business"."PrintDocumentType" AS ENUM (
  'INVOICE',
  'RECEIPT',
  'DAILY_CLOSING',
  'STATEMENT'
);

-- CreateTable
CREATE TABLE "business"."document_print_logs" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "document_type" "business"."PrintDocumentType" NOT NULL,
  "document_id" UUID NOT NULL,
  "print_number" INTEGER NOT NULL,
  "is_reprint" BOOLEAN NOT NULL DEFAULT false,
  "printed_by_id" UUID NOT NULL,
  "approved_by_id" UUID,
  "paper_width_mm" INTEGER NOT NULL DEFAULT 80,
  "reason" TEXT,
  "printed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "document_print_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "document_print_logs_print_number_positive_chk" CHECK ("print_number" >= 1),
  CONSTRAINT "document_print_logs_reprint_consistency_chk" CHECK (
    ("print_number" = 1 AND "is_reprint" = false) OR ("print_number" > 1 AND "is_reprint" = true)
  ),
  CONSTRAINT "document_print_logs_paper_width_chk" CHECK ("paper_width_mm" IN (58, 80, 210))
);

-- CreateIndex
CREATE UNIQUE INDEX "document_print_logs_tenant_id_id_key" ON "business"."document_print_logs"("tenant_id", "id");
CREATE UNIQUE INDEX "document_print_logs_tenant_doc_print_num_key"
  ON "business"."document_print_logs"("tenant_id", "document_type", "document_id", "print_number");
CREATE INDEX "document_print_logs_tenant_doc_printed_at_idx"
  ON "business"."document_print_logs"("tenant_id", "document_type", "document_id", "printed_at" DESC);
CREATE INDEX "document_print_logs_tenant_branch_printed_at_idx"
  ON "business"."document_print_logs"("tenant_id", "branch_id", "printed_at" DESC);

-- AddForeignKey
ALTER TABLE "business"."document_print_logs"
  ADD CONSTRAINT "document_print_logs_tenant_id_branch_id_fkey"
  FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row Level Security (FORCE ROW LEVEL SECURITY — Pattern A)
ALTER TABLE "business"."document_print_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business"."document_print_logs" FORCE ROW LEVEL SECURITY;

CREATE POLICY staff_tenant_isolation ON "business"."document_print_logs"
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
DROP TRIGGER IF EXISTS "document_print_logs_immutable_trg" ON "business"."document_print_logs";
CREATE TRIGGER "document_print_logs_immutable_trg"
  BEFORE UPDATE OR DELETE ON "business"."document_print_logs"
  FOR EACH ROW EXECUTE FUNCTION "business"."prevent_immutable_mutation"();

-- Least-Privilege Runtime Role Grants & Revocations (retail_erp_app)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT ON TABLE "business"."document_print_logs" TO retail_erp_app;
    REVOKE UPDATE, DELETE ON TABLE "business"."document_print_logs" FROM retail_erp_app;
  END IF;
END
$$;
