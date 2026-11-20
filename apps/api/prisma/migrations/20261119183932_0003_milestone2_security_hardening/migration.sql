-- CreateTable
CREATE TABLE "platform"."staff_invitations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "role_assignments_json" JSONB NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_invitations_token_hash_key" ON "platform"."staff_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "staff_invitations_tenant_id_email_idx" ON "platform"."staff_invitations"("tenant_id", "email");

-- CreateIndex
CREATE INDEX "staff_invitations_tenant_id_created_at_idx" ON "platform"."staff_invitations"("tenant_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "platform"."staff_invitations" ADD CONSTRAINT "staff_invitations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."staff_invitations" ADD CONSTRAINT "staff_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Email normalization check
ALTER TABLE "platform"."staff_invitations"
  ADD CONSTRAINT "staff_invitations_email_lowercase_check" CHECK ("email" = LOWER("email"));

-- [MEDIUM-01] Scope purchase payment idempotency unique index per (tenant_id, purchase_id, idempotency_key)
DROP INDEX IF EXISTS "business"."purchase_payments_idempotency_key_idx";
CREATE UNIQUE INDEX "purchase_payments_idempotency_key_idx"
  ON "business"."purchase_payments" ("tenant_id", "purchase_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

-- Least-privilege runtime role grants on platform.staff_invitations (no DELETE)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "platform"."staff_invitations" TO retail_erp_app;
  END IF;
END
$$;
