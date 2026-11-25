-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "platform";

-- CreateEnum
CREATE TYPE "platform"."TenantStatus" AS ENUM ('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "platform"."TenantDatabaseStatus" AS ENUM ('ACTIVE', 'PROVISIONING', 'READ_ONLY', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "platform"."PlatformRole" AS ENUM ('NONE', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "platform"."MembershipStatus" AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "platform"."SubscriptionStatus" AS ENUM ('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "platform"."AuthAudience" AS ENUM ('STAFF', 'PLATFORM');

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

-- CreateTable
CREATE TABLE "platform"."tenants" (
    "id" UUID NOT NULL,
    "domain_code" VARCHAR(64) NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "name_secondary" VARCHAR(160),
    "status" "platform"."TenantStatus" NOT NULL DEFAULT 'ACTIVE',
    "workspace_mode" "platform"."WorkspaceMode" NOT NULL DEFAULT 'LIVE',
    "organization_group_slug" VARCHAR(64),
    "is_archived_workspace" BOOLEAN NOT NULL DEFAULT false,
    "default_currency" VARCHAR(8) NOT NULL DEFAULT 'MMK',
    "currency_scale" SMALLINT NOT NULL DEFAULT 0,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Yangon',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform"."tenant_databases" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "db_key" VARCHAR(64) NOT NULL,
    "database_name" VARCHAR(128) NOT NULL,
    "status" "platform"."TenantDatabaseStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tenant_databases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform"."users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(32),
    "platform_role" "platform"."PlatformRole" NOT NULL DEFAULT 'NONE',
    "mfa_secret_enc" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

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
CREATE TABLE "platform"."tenant_memberships" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "status" "platform"."MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tenant_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform"."subscription_plans" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "monthly_price" DECIMAL(18,4) NOT NULL,
    "max_branches" INTEGER NOT NULL,
    "max_users" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform"."subscriptions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "status" "platform"."SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform"."platform_audit_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID,
    "target_tenant_id" UUID,
    "action" VARCHAR(120) NOT NULL,
    "metadata" JSONB NOT NULL,
    "request_id" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform"."auth_refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "tenant_id" UUID,
    "actor_audience" "platform"."AuthAudience" NOT NULL,
    "token_family_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_refresh_tokens_pkey" PRIMARY KEY ("id")
);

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
CREATE UNIQUE INDEX "tenants_domain_code_key" ON "platform"."tenants"("domain_code");

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "platform"."tenants"("slug");

-- CreateIndex
CREATE INDEX "tenants_organization_group_slug_workspace_mode_idx" ON "platform"."tenants"("organization_group_slug", "workspace_mode");

-- CreateIndex
CREATE INDEX "tenants_is_archived_workspace_status_idx" ON "platform"."tenants"("is_archived_workspace", "status");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_databases_tenant_id_key" ON "platform"."tenant_databases"("tenant_id");

-- CreateIndex
CREATE INDEX "tenant_databases_db_key_idx" ON "platform"."tenant_databases"("db_key");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "platform"."users"("email");

-- CreateIndex
CREATE INDEX "tenant_memberships_user_id_idx" ON "platform"."tenant_memberships"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_memberships_tenant_id_id_key" ON "platform"."tenant_memberships"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_memberships_tenant_id_user_id_key" ON "platform"."tenant_memberships"("tenant_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "platform"."subscription_plans"("code");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_status_idx" ON "platform"."subscriptions"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "platform_audit_logs_created_at_idx" ON "platform"."platform_audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "platform_audit_logs_target_tenant_id_created_at_idx" ON "platform"."platform_audit_logs"("target_tenant_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "auth_refresh_tokens_token_hash_key" ON "platform"."auth_refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "auth_refresh_tokens_user_id_token_family_id_idx" ON "platform"."auth_refresh_tokens"("user_id", "token_family_id");

-- CreateIndex
CREATE INDEX "auth_refresh_tokens_token_family_id_idx" ON "platform"."auth_refresh_tokens"("token_family_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_invitations_token_hash_key" ON "platform"."staff_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "staff_invitations_tenant_id_email_idx" ON "platform"."staff_invitations"("tenant_id", "email");

-- CreateIndex
CREATE INDEX "staff_invitations_tenant_id_created_at_idx" ON "platform"."staff_invitations"("tenant_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "platform"."tenant_databases" ADD CONSTRAINT "tenant_databases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."user_preferences" ADD CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."tenant_memberships" ADD CONSTRAINT "tenant_memberships_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."tenant_memberships" ADD CONSTRAINT "tenant_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."subscriptions" ADD CONSTRAINT "subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "platform"."subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_target_tenant_id_fkey" FOREIGN KEY ("target_tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."auth_refresh_tokens" ADD CONSTRAINT "auth_refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."auth_refresh_tokens" ADD CONSTRAINT "auth_refresh_tokens_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."staff_invitations" ADD CONSTRAINT "staff_invitations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform"."staff_invitations" ADD CONSTRAINT "staff_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "platform"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Platform Hardening: Check Constraints, Partial Unique Index & Least Privilege
-- =============================================================================

ALTER TABLE "platform"."tenants"
  ADD CONSTRAINT "tenants_currency_scale_check" CHECK ("currency_scale" BETWEEN 0 AND 4),
  ADD CONSTRAINT "tenants_domain_code_upper_chk" CHECK ("domain_code" = UPPER("domain_code")),
  ADD CONSTRAINT "tenants_domain_code_format_chk" CHECK ("domain_code" ~ '^[A-Z0-9_-]{2,64}$');

ALTER TABLE "platform"."tenant_databases"
  ADD CONSTRAINT "tenant_databases_db_key_chk" CHECK ("db_key" ~ '^[a-z][a-z0-9_]{1,63}$');

ALTER TABLE "platform"."users"
  ADD CONSTRAINT "users_email_lowercase_check" CHECK ("email" = LOWER("email"));

ALTER TABLE "platform"."subscription_plans"
  ADD CONSTRAINT "subscription_plans_monthly_price_check" CHECK ("monthly_price" >= 0),
  ADD CONSTRAINT "subscription_plans_limits_check" CHECK ("max_branches" > 0 AND "max_users" > 0);

ALTER TABLE "platform"."staff_invitations"
  ADD CONSTRAINT "staff_invitations_email_lowercase_check" CHECK ("email" = LOWER("email"));

CREATE UNIQUE INDEX "subscriptions_one_active_per_tenant_idx"
  ON "platform"."subscriptions"("tenant_id")
  WHERE "status" IN ('TRIAL', 'ACTIVE', 'PAST_DUE');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    REVOKE UPDATE, DELETE ON TABLE "platform"."platform_audit_logs" FROM retail_erp_app;
    GRANT SELECT, INSERT ON TABLE "platform"."platform_audit_logs" TO retail_erp_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "platform"."auth_refresh_tokens" TO retail_erp_app;
    GRANT SELECT, INSERT, UPDATE ON TABLE
      "platform"."tenants",
      "platform"."tenant_databases",
      "platform"."users",
      "platform"."user_preferences",
      "platform"."tenant_memberships",
      "platform"."subscription_plans",
      "platform"."subscriptions",
      "platform"."staff_invitations"
    TO retail_erp_app;
  END IF;
END
$$;
