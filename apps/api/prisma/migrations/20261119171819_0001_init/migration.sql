-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "business";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "platform";

-- CreateEnum
CREATE TYPE "platform"."TenantStatus" AS ENUM ('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "platform"."PlatformRole" AS ENUM ('NONE', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "platform"."MembershipStatus" AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "platform"."SubscriptionStatus" AS ENUM ('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "platform"."AuthAudience" AS ENUM ('STAFF', 'PLATFORM');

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

-- CreateTable
CREATE TABLE "platform"."tenants" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "status" "platform"."TenantStatus" NOT NULL DEFAULT 'ACTIVE',
    "default_currency" VARCHAR(8) NOT NULL DEFAULT 'MMK',
    "currency_scale" SMALLINT NOT NULL DEFAULT 0,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Yangon',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "business"."branches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "address" TEXT,
    "phone" VARCHAR(32),
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

-- CreateTable
CREATE TABLE "business"."permissions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(96) NOT NULL,
    "module" VARCHAR(48) NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."role_permissions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."membership_role_assignments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "branch_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business"."settings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key" VARCHAR(96) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

-- CreateTable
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

-- CreateTable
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

-- CreateTable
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

-- CreateTable
CREATE TABLE "business"."customers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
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

-- CreateTable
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

-- CreateTable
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

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "platform"."tenants"("slug");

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
CREATE INDEX "branches_tenant_id_is_active_idx" ON "business"."branches"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "branches_tenant_id_id_key" ON "business"."branches"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "branches_tenant_id_code_key" ON "business"."branches"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "roles_tenant_id_idx" ON "business"."roles"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_id_key" ON "business"."roles"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_name_key" ON "business"."roles"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "permissions_tenant_id_module_idx" ON "business"."permissions"("tenant_id", "module");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_tenant_id_id_key" ON "business"."permissions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_tenant_id_code_key" ON "business"."permissions"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "role_permissions_tenant_id_permission_id_idx" ON "business"."role_permissions"("tenant_id", "permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_tenant_id_role_id_permission_id_key" ON "business"."role_permissions"("tenant_id", "role_id", "permission_id");

-- CreateIndex
CREATE INDEX "membership_role_assignments_tenant_id_membership_id_idx" ON "business"."membership_role_assignments"("tenant_id", "membership_id");

-- CreateIndex
CREATE INDEX "membership_role_assignments_tenant_id_role_id_idx" ON "business"."membership_role_assignments"("tenant_id", "role_id");

-- CreateIndex
CREATE INDEX "settings_tenant_id_idx" ON "business"."settings"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "settings_tenant_id_key_key" ON "business"."settings"("tenant_id", "key");

-- CreateIndex
CREATE INDEX "number_sequences_tenant_id_entity_type_idx" ON "business"."number_sequences"("tenant_id", "entity_type");

-- CreateIndex
CREATE INDEX "file_attachments_tenant_id_purpose_idx" ON "business"."file_attachments"("tenant_id", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "file_attachments_tenant_id_id_key" ON "business"."file_attachments"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "idempotency_records_tenant_id_expires_at_idx" ON "business"."idempotency_records"("tenant_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_tenant_id_endpoint_idempotency_key_key" ON "business"."idempotency_records"("tenant_id", "endpoint", "idempotency_key");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_created_at_idx" ON "business"."audit_logs"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_entity_type_entity_id_idx" ON "business"."audit_logs"("tenant_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "customers_tenant_id_phone_idx" ON "business"."customers"("tenant_id", "phone");

-- CreateIndex
CREATE INDEX "customers_tenant_id_is_active_idx" ON "business"."customers"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_id_key" ON "business"."customers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_code_key" ON "business"."customers"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "customer_users_tenant_id_customer_id_idx" ON "business"."customer_users"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_users_tenant_id_id_key" ON "business"."customer_users"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_users_tenant_id_phone_key" ON "business"."customer_users"("tenant_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "customer_refresh_tokens_token_hash_key" ON "business"."customer_refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "customer_refresh_tokens_tenant_id_customer_user_id_idx" ON "business"."customer_refresh_tokens"("tenant_id", "customer_user_id");

-- CreateIndex
CREATE INDEX "customer_refresh_tokens_tenant_id_token_family_id_idx" ON "business"."customer_refresh_tokens"("tenant_id", "token_family_id");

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
ALTER TABLE "business"."branches" ADD CONSTRAINT "branches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."permissions" ADD CONSTRAINT "permissions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_role_id_fkey" FOREIGN KEY ("tenant_id", "role_id") REFERENCES "business"."roles"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_permission_id_fkey" FOREIGN KEY ("tenant_id", "permission_id") REFERENCES "business"."permissions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_membership_id_fkey" FOREIGN KEY ("tenant_id", "membership_id") REFERENCES "platform"."tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_role_id_fkey" FOREIGN KEY ("tenant_id", "role_id") REFERENCES "business"."roles"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."membership_role_assignments" ADD CONSTRAINT "membership_role_assignments_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."settings" ADD CONSTRAINT "settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."number_sequences" ADD CONSTRAINT "number_sequences_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."number_sequences" ADD CONSTRAINT "number_sequences_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "business"."branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."file_attachments" ADD CONSTRAINT "file_attachments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."idempotency_records" ADD CONSTRAINT "idempotency_records_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_users" ADD CONSTRAINT "customer_users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_users" ADD CONSTRAINT "customer_users_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "business"."customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_refresh_tokens" ADD CONSTRAINT "customer_refresh_tokens_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "platform"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business"."customer_refresh_tokens" ADD CONSTRAINT "customer_refresh_tokens_tenant_id_customer_user_id_fkey" FOREIGN KEY ("tenant_id", "customer_user_id") REFERENCES "business"."customer_users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- =============================================================================
-- Milestone 1 Hardening: Constraints, Partial Uniques, FORCE RLS & Privileges
-- =============================================================================

-- Check Constraints
ALTER TABLE "platform"."tenants"
  ADD CONSTRAINT "tenants_currency_scale_check" CHECK ("currency_scale" BETWEEN 0 AND 4);

ALTER TABLE "platform"."users"
  ADD CONSTRAINT "users_email_lowercase_check" CHECK ("email" = LOWER("email"));

ALTER TABLE "platform"."subscription_plans"
  ADD CONSTRAINT "subscription_plans_monthly_price_check" CHECK ("monthly_price" >= 0),
  ADD CONSTRAINT "subscription_plans_limits_check" CHECK ("max_branches" > 0 AND "max_users" > 0);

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

-- Partial & NULLS NOT DISTINCT Unique Indexes
CREATE UNIQUE INDEX "subscriptions_one_active_per_tenant_idx"
  ON "platform"."subscriptions"("tenant_id")
  WHERE "status" IN ('TRIAL', 'ACTIVE', 'PAST_DUE');

CREATE UNIQUE INDEX "branches_one_default_per_tenant_idx"
  ON "business"."branches"("tenant_id")
  WHERE "is_default" = true;

CREATE UNIQUE INDEX "customers_one_walk_in_per_tenant_idx"
  ON "business"."customers"("tenant_id")
  WHERE "is_walk_in" = true;

CREATE UNIQUE INDEX "customer_users_tenant_id_email_key"
  ON "business"."customer_users"("tenant_id", "email")
  WHERE "email" IS NOT NULL;

CREATE UNIQUE INDEX "membership_role_assignments_unique_scope_key"
  ON "business"."membership_role_assignments" ("tenant_id", "membership_id", "role_id", "branch_id")
  NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "number_sequences_unique_scope_key"
  ON "business"."number_sequences" ("tenant_id", "branch_id", "entity_type", "current_period_key")
  NULLS NOT DISTINCT;

-- Enable and Force Row Level Security on ALL business schema tables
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
      'customer_refresh_tokens'
    ])
  LOOP
    EXECUTE format('ALTER TABLE "business".%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE "business".%I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END
$$;

-- Pattern A: Internal Staff / System tables (STAFF | SYSTEM only)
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
      'audit_logs'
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

-- Pattern B: Portal Credential & Refresh tables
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

-- Pattern C: Portal-Readable Customer Table (SELECT only for CUSTOMER)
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

-- Least-Privilege Runtime Role Enforcement & Immutable Audit Log Protection
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    REVOKE UPDATE, DELETE ON TABLE "business"."audit_logs" FROM retail_erp_app;
    REVOKE UPDATE, DELETE ON TABLE "platform"."platform_audit_logs" FROM retail_erp_app;
    GRANT INSERT ON TABLE "platform"."platform_audit_logs" TO retail_erp_app;
    GRANT INSERT, UPDATE, DELETE ON TABLE "platform"."auth_refresh_tokens" TO retail_erp_app;
    GRANT INSERT, UPDATE ON TABLE
      "platform"."users",
      "platform"."tenants",
      "platform"."tenant_memberships",
      "platform"."subscription_plans",
      "platform"."subscriptions"
    TO retail_erp_app;
  END IF;
END
$$;
