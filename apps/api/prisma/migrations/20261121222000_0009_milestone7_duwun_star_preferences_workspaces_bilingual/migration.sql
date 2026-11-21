-- CreateEnum
CREATE TYPE "platform"."WorkspaceMode" AS ENUM ('LIVE', 'UAT', 'DEMO');

-- CreateEnum
CREATE TYPE "platform"."NavigationLayout" AS ENUM ('DRAWER', 'TOP_MENU', 'TILES');

-- CreateEnum
CREATE TYPE "platform"."ThemePreference" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');

-- CreateEnum
CREATE TYPE "platform"."AppLocale" AS ENUM ('EN', 'MY');

-- CreateEnum
CREATE TYPE "platform"."TableDensity" AS ENUM ('COMFORTABLE', 'COMPACT');

-- AlterTable
ALTER TABLE "business"."branches" ADD COLUMN     "name_secondary" VARCHAR(160);

-- AlterTable
ALTER TABLE "business"."brands" ADD COLUMN     "name_secondary" VARCHAR(120);

-- AlterTable
ALTER TABLE "business"."categories" ADD COLUMN     "name_secondary" VARCHAR(120);

-- AlterTable
ALTER TABLE "business"."customers" ADD COLUMN     "name_secondary" VARCHAR(160);

-- AlterTable
ALTER TABLE "business"."expense_categories" ADD COLUMN     "name_secondary" VARCHAR(120);

-- AlterTable
ALTER TABLE "business"."products" ADD COLUMN     "name_secondary" VARCHAR(200);

-- AlterTable
ALTER TABLE "business"."suppliers" ADD COLUMN     "name_secondary" VARCHAR(160);

-- AlterTable
ALTER TABLE "business"."units" ADD COLUMN     "name_secondary" VARCHAR(80);

-- AlterTable
ALTER TABLE "platform"."tenants" ADD COLUMN     "is_archived_workspace" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "name_secondary" VARCHAR(160),
ADD COLUMN     "organization_group_slug" VARCHAR(64),
ADD COLUMN     "workspace_mode" "platform"."WorkspaceMode" NOT NULL DEFAULT 'LIVE';

-- CreateTable
CREATE TABLE "platform"."user_preferences" (
    "user_id" UUID NOT NULL,
    "navigation_layout" "platform"."NavigationLayout" NOT NULL DEFAULT 'DRAWER',
    "theme_mode" "platform"."ThemePreference" NOT NULL DEFAULT 'LIGHT',
    "locale" "platform"."AppLocale" NOT NULL DEFAULT 'EN',
    "table_density" "platform"."TableDensity" NOT NULL DEFAULT 'COMFORTABLE',
    "default_workspace_mode" "platform"."WorkspaceMode" NOT NULL DEFAULT 'LIVE',
    "sidebar_collapsed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "business"."customer_user_preferences" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "theme_mode" "platform"."ThemePreference" NOT NULL DEFAULT 'LIGHT',
    "locale" "platform"."AppLocale" NOT NULL DEFAULT 'EN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_user_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_user_preferences_tenant_id_customer_id_idx" ON "business"."customer_user_preferences"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_user_preferences_tenant_id_id_key" ON "business"."customer_user_preferences"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_user_preferences_tenant_id_customer_user_id_key" ON "business"."customer_user_preferences"("tenant_id", "customer_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_user_preferences_tenant_id_customer_user_id_custom_key" ON "business"."customer_user_preferences"("tenant_id", "customer_user_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_users_tenant_id_id_customer_id_key" ON "business"."customer_users"("tenant_id", "id", "customer_id");

-- CreateIndex
CREATE INDEX "customers_tenant_id_name_secondary_idx" ON "business"."customers"("tenant_id", "name_secondary");

-- CreateIndex
CREATE INDEX "products_tenant_id_name_secondary_idx" ON "business"."products"("tenant_id", "name_secondary");

-- CreateIndex
CREATE INDEX "tenants_organization_group_slug_workspace_mode_idx" ON "platform"."tenants"("organization_group_slug", "workspace_mode");

-- CreateIndex
CREATE INDEX "tenants_is_archived_workspace_status_idx" ON "platform"."tenants"("is_archived_workspace", "status");

-- AddForeignKey
ALTER TABLE "platform"."user_preferences" ADD CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_user_preferences" ADD CONSTRAINT "customer_user_preferences_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_user_preferences" ADD CONSTRAINT "customer_user_preferences_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_user_preferences" ADD CONSTRAINT "customer_user_preferences_tenant_id_customer_user_id_custo_fkey" FOREIGN KEY ("tenant_id", "customer_user_id", "customer_id") REFERENCES "business"."customer_users"("tenant_id", "id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Milestone 7 Hardening: Customer User Preferences FORCE RLS & Runtime Grants
-- =============================================================================

ALTER TABLE "business"."customer_user_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business"."customer_user_preferences" FORCE ROW LEVEL SECURITY;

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

-- Runtime Role Grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "platform"."user_preferences" TO retail_erp_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "business"."customer_user_preferences" TO retail_erp_app;
  END IF;
END
$$;
