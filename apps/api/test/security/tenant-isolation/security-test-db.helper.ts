import { type INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { userInfo } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import request from "supertest";
import { v7 as uuidv7 } from "uuid";
import { configureApp } from "../../../src/app.setup.js";
import { PasswordHasherService } from "../../../src/common/infrastructure/security/password-hasher.service.js";
import {
  generateTotpCode,
  TotpMfaService,
} from "../../../src/common/infrastructure/security/totp-mfa.service.js";

/**
 * Isolated Temporary Local PostgreSQL Fixture for Phase 3.4 Security Tests.
 *
 * Safety Guarantees:
 * - Connects ONLY to 127.0.0.1:5432
 * - Creates strictly temporary `*_sec_<suffix>_test` databases
 * - NEVER touches Production, Neon, DEV, UAT, or shared local TEST databases
 * - Drops EVERY temporary database unconditionally in `teardown()`
 */

const LOCAL_ADMIN_USER = process.env["PGUSER"]?.trim() || userInfo().username;
const LOCAL_ADMIN_PW = process.env["PGPASSWORD"]?.trim() || "";
export const LOCAL_MIGRATOR_PW =
  process.env["RETAIL_ERP_MIGRATOR_PASSWORD"]?.trim() || "migrator_dev_only";
export const LOCAL_APP_PW = process.env["RETAIL_ERP_APP_PASSWORD"]?.trim() || "app_dev_only";

export const API_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export function localAdminUrl(dbName: string): string {
  const auth = LOCAL_ADMIN_PW
    ? `${encodeURIComponent(LOCAL_ADMIN_USER)}:${encodeURIComponent(LOCAL_ADMIN_PW)}`
    : encodeURIComponent(LOCAL_ADMIN_USER);
  return `postgresql://${auth}@127.0.0.1:5432/${dbName}`;
}

export function localMigratorUrl(dbName: string): string {
  return `postgresql://retail_erp_migrator:${encodeURIComponent(LOCAL_MIGRATOR_PW)}@127.0.0.1:5432/${dbName}`;
}

export function localAppUrl(dbName: string): string {
  return `postgresql://retail_erp_app:${encodeURIComponent(LOCAL_APP_PW)}@127.0.0.1:5432/${dbName}`;
}

function runPrismaDeploy(domain: "platform" | "business", directUrl: string): Promise<void> {
  const config = domain === "platform" ? "prisma/platform.config.ts" : "prisma/business.config.ts";
  const envKey =
    domain === "platform" ? "PLATFORM_DIRECT_DATABASE_URL" : "BUSINESS_DIRECT_DATABASE_URL";

  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn("pnpm", ["exec", "prisma", "migrate", "deploy", "--config", config], {
      cwd: API_ROOT_DIR,
      env: {
        PATH: process.env["PATH"],
        HOME: process.env["HOME"],
        TMPDIR: process.env["TMPDIR"],
        NODE_ENV: "test",
        [envKey]: directUrl,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => out.push(c));
    child.stderr.on("data", (c: Buffer) => err.push(c));
    child.on("error", rejectPromise);
    child.on("close", (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        rejectPromise(
          new Error(
            `prisma migrate deploy (${domain}) failed (exit=${code}): ${Buffer.concat(err).toString("utf8").slice(0, 600)}`,
          ),
        );
      }
    });
  });
}

export interface IsolatedSecurityDbPair {
  readonly suffix: string;
  readonly platformDbName: string;
  readonly businessDbName: string;
  readonly platformAppUrl: string;
  readonly businessAppUrl: string;
  readonly platformMigratorUrl: string;
  readonly businessMigratorUrl: string;
  readonly teardown: () => Promise<void>;
}

export async function createIsolatedSecurityDbPair(label: string): Promise<IsolatedSecurityDbPair> {
  const safeLabel =
    label
      .replace(/[^a-z0-9]/gi, "")
      .toLowerCase()
      .slice(0, 10) || "sec";
  const suffix = `${safeLabel}_${Date.now().toString(36)}_${randomBytes(2).toString("hex")}`;
  const platformDbName = `duwunstar_platform_sec_${suffix}_test`;
  const businessDbName = `duwunstar_biz_sec_${suffix}_test`;

  const created: string[] = [];

  async function bootstrapDb(dbName: string, domain: "platform" | "business"): Promise<void> {
    if (!dbName.includes(`_sec_${suffix}_test`)) {
      throw new Error(`Refusing non-isolated DB name "${dbName}".`);
    }
    const maint = new Client({ connectionString: localAdminUrl("postgres") });
    await maint.connect();
    try {
      await maint.query(`CREATE DATABASE "${dbName}" TEMPLATE template0 ENCODING 'UTF8'`);
      created.push(dbName);
    } finally {
      await maint.end();
    }

    const dbClient = new Client({ connectionString: localAdminUrl(dbName) });
    await dbClient.connect();
    try {
      await dbClient.query(`GRANT CONNECT, CREATE ON DATABASE "${dbName}" TO retail_erp_migrator`);
      await dbClient.query(`GRANT CONNECT ON DATABASE "${dbName}" TO retail_erp_app`);
      await dbClient.query(`REVOKE ALL ON SCHEMA public FROM PUBLIC`);
      await dbClient.query(`GRANT USAGE, CREATE ON SCHEMA public TO retail_erp_migrator`);

      if (domain === "platform") {
        await dbClient.query(
          `CREATE SCHEMA IF NOT EXISTS platform AUTHORIZATION retail_erp_migrator`,
        );
        await dbClient.query(`GRANT USAGE ON SCHEMA platform TO retail_erp_app`);
        await dbClient.query(
          `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA platform GRANT SELECT ON TABLES TO retail_erp_app`,
        );
        await dbClient.query(
          `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA platform GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app`,
        );
      } else {
        await dbClient.query(
          `CREATE SCHEMA IF NOT EXISTS business AUTHORIZATION retail_erp_migrator`,
        );
        await dbClient.query(`GRANT USAGE ON SCHEMA business TO retail_erp_app`);
        await dbClient.query(
          `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO retail_erp_app`,
        );
        await dbClient.query(
          `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app`,
        );
      }
    } finally {
      await dbClient.end();
    }
  }

  const teardown = async (): Promise<void> => {
    for (const dbName of [...created].reverse()) {
      if (!dbName.includes(`_sec_${suffix}_test`)) {
        continue;
      }
      const maint = new Client({ connectionString: localAdminUrl("postgres") });
      await maint.connect();
      try {
        await maint.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
          [dbName],
        );
        await maint.query(`DROP DATABASE IF EXISTS "${dbName}"`);
      } finally {
        await maint.end().catch(() => undefined);
      }
    }
  };

  try {
    await bootstrapDb(platformDbName, "platform");
    await bootstrapDb(businessDbName, "business");
    await runPrismaDeploy("platform", localMigratorUrl(platformDbName));
    await runPrismaDeploy("business", localMigratorUrl(businessDbName));
  } catch (err) {
    await teardown().catch(() => undefined);
    throw err;
  }

  return {
    suffix,
    platformDbName,
    businessDbName,
    platformAppUrl: localAppUrl(platformDbName),
    businessAppUrl: localAppUrl(businessDbName),
    platformMigratorUrl: localMigratorUrl(platformDbName),
    businessMigratorUrl: localMigratorUrl(businessDbName),
    teardown,
  };
}

export interface SeededDualTenantData {
  readonly tenantAId: string;
  readonly tenantBId: string;
  readonly branchA1Id: string;
  readonly branchB1Id: string;
  readonly unitAId: string;
  readonly unitBId: string;
  readonly productAId: string;
  readonly productBId: string;
  readonly customerA1Id: string;
  readonly customerA2Id: string;
  readonly customerB1Id: string;
  readonly supplierAId: string;
  readonly supplierBId: string;
  readonly invoiceA1Id: string;
  readonly invoiceA2Id: string;
  readonly invoiceB1Id: string;
  readonly paymentA1Id: string;
  readonly paymentB1Id: string;
  readonly attachmentAId: string;
}

/**
 * Seeds two completely distinct tenants (Tenant A + Tenant B) into an isolated temporary
 * Platform + Business database pair using the migrator/app workflow cleanly.
 */
export async function seedDualTenantData(
  pair: IsolatedSecurityDbPair,
): Promise<SeededDualTenantData> {
  const tenantAId = uuidv7();
  const tenantBId = uuidv7();
  const branchA1Id = uuidv7();
  const branchB1Id = uuidv7();
  const unitAId = uuidv7();
  const unitBId = uuidv7();
  const productAId = uuidv7();
  const productBId = uuidv7();
  const customerA1Id = uuidv7();
  const customerA2Id = uuidv7();
  const customerB1Id = uuidv7();
  const supplierAId = uuidv7();
  const supplierBId = uuidv7();
  const invoiceA1Id = uuidv7();
  const invoiceA2Id = uuidv7();
  const invoiceB1Id = uuidv7();
  const paymentA1Id = uuidv7();
  const paymentB1Id = uuidv7();
  const attachmentAId = uuidv7();

  // 1. Register Tenant A and Tenant B in temporary Platform DB
  const pClient = new Client({ connectionString: pair.platformMigratorUrl });
  await pClient.connect();
  try {
    await pClient.query(
      `
        INSERT INTO platform.tenants (id, domain_code, slug, name, status, workspace_mode, is_archived_workspace, updated_at)
        VALUES
          ($1, 'SEC-TENANT-A', 'sec-tenant-a', 'Security Tenant A', 'ACTIVE', 'LIVE', false, now()),
          ($2, 'SEC-TENANT-B', 'sec-tenant-b', 'Security Tenant B', 'ACTIVE', 'LIVE', false, now())
      `,
      [tenantAId, tenantBId],
    );
    await pClient.query(
      `
        INSERT INTO platform.tenant_databases (id, tenant_id, db_key, database_name, status, updated_at)
        VALUES
          ($1, $2, 'duwunstar', $3, 'ACTIVE', now()),
          ($4, $5, 'duwunstar', $3, 'ACTIVE', now())
      `,
      [uuidv7(), tenantAId, pair.businessDbName, uuidv7(), tenantBId],
    );
  } finally {
    await pClient.end();
  }

  // 2. Seed Tenant A & Tenant B operational rows via retail_erp_app inside tenant-scoped transactions
  const seedActorA = uuidv7();
  const seedActorB = uuidv7();
  const bClient = new Client({ connectionString: pair.businessAppUrl });
  await bClient.connect();
  try {
    // Tenant A rows
    await bClient.query("BEGIN");
    await bClient.query(
      `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true), set_config('app.current_customer_id', '', true)`,
      [tenantAId],
    );
    await bClient.query(
      `INSERT INTO business.branches (id, tenant_id, code, name, is_default, is_active, updated_at) VALUES ($1, $2, 'A-MAIN', 'Branch A1', true, true, now())`,
      [branchA1Id, tenantAId],
    );
    await bClient.query(
      `INSERT INTO business.units (id, tenant_id, code, name, updated_at) VALUES ($1, $2, 'PCS', 'Piece', now())`,
      [unitAId, tenantAId],
    );
    await bClient.query(
      `INSERT INTO business.file_attachments (id, tenant_id, bucket, object_key, original_filename, mime_type, byte_size, purpose, status, uploaded_by_id)
       VALUES ($1, $2, 'local-sec-test', $3, 'a.png', 'image/png', 100, 'PRODUCT', 'VERIFIED', $4)`,
      [attachmentAId, tenantAId, `tenants/${tenantAId}/product/a.png`, seedActorA],
    );
    await bClient.query(
      `INSERT INTO business.products (id, tenant_id, sku, name, base_unit_id, default_selling_price, average_cost, attachment_id, is_active, updated_at)
       VALUES ($1, $2, 'SKU-A1', 'Tenant A Product', $3, 1500.00, 1000.0000, $4, true, now())`,
      [productAId, tenantAId, unitAId, attachmentAId],
    );
    await bClient.query(
      `INSERT INTO business.suppliers (id, tenant_id, code, name, is_active, updated_at) VALUES ($1, $2, 'SUP-A1', 'Tenant A Supplier', true, now())`,
      [supplierAId, tenantAId],
    );
    await bClient.query(
      `INSERT INTO business.customers (id, tenant_id, code, name, phone, is_active, updated_at)
       VALUES
         ($1, $3, 'CUST-A1', 'Customer A1', '+959111111111', true, now()),
         ($2, $3, 'CUST-A2', 'Customer A2', '+959111111112', true, now())`,
      [customerA1Id, customerA2Id, tenantAId],
    );
    await bClient.query(
      `INSERT INTO business.invoices (id, tenant_id, branch_id, customer_id, invoice_number, status, issued_at, subtotal, discount_total, tax_total, grand_total, paid_total, outstanding_amount, created_by_id, updated_at)
       VALUES
         ($1, $3, $4, $5, 'INV-A-001', 'FINALIZED', now(), 1500.00, 0.00, 0.00, 1500.00, 1500.00, 0.00, $7, now()),
         ($2, $3, $4, $6, 'INV-A-002', 'FINALIZED', now(), 2000.00, 0.00, 0.00, 2000.00, 0.00, 2000.00, $7, now())`,
      [invoiceA1Id, invoiceA2Id, tenantAId, branchA1Id, customerA1Id, customerA2Id, seedActorA],
    );
    await bClient.query(
      `INSERT INTO business.payments (id, tenant_id, branch_id, customer_id, payment_number, payment_method, amount, unallocated_amount, paid_at, status, created_by_id, updated_at)
       VALUES ($1, $2, $3, $4, 'PAY-A-001', 'CASH', 1500.00, 0.00, now(), 'POSTED', $5, now())`,
      [paymentA1Id, tenantAId, branchA1Id, customerA1Id, seedActorA],
    );
    await bClient.query(
      `INSERT INTO business.audit_logs (id, tenant_id, actor_id, actor_type, action, entity_type, entity_id, request_id)
       VALUES ($1, $2, $3, 'SYSTEM', 'SEC_TEST_SEED', 'BRANCH', $4, 'seed-a')`,
      [uuidv7(), tenantAId, seedActorA, branchA1Id],
    );
    await bClient.query("COMMIT");

    // Tenant B rows
    await bClient.query("BEGIN");
    await bClient.query(
      `SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true), set_config('app.current_customer_id', '', true)`,
      [tenantBId],
    );
    await bClient.query(
      `INSERT INTO business.branches (id, tenant_id, code, name, is_default, is_active, updated_at) VALUES ($1, $2, 'B-MAIN', 'Branch B1', true, true, now())`,
      [branchB1Id, tenantBId],
    );
    await bClient.query(
      `INSERT INTO business.units (id, tenant_id, code, name, updated_at) VALUES ($1, $2, 'PCS', 'Piece', now())`,
      [unitBId, tenantBId],
    );
    await bClient.query(
      `INSERT INTO business.products (id, tenant_id, sku, name, base_unit_id, default_selling_price, average_cost, is_active, updated_at)
       VALUES ($1, $2, 'SKU-B1', 'Tenant B Secret Product', $3, 9900.00, 5000.0000, true, now())`,
      [productBId, tenantBId, unitBId],
    );
    await bClient.query(
      `INSERT INTO business.suppliers (id, tenant_id, code, name, is_active, updated_at) VALUES ($1, $2, 'SUP-B1', 'Tenant B Secret Supplier', true, now())`,
      [supplierBId, tenantBId],
    );
    await bClient.query(
      `INSERT INTO business.customers (id, tenant_id, code, name, phone, is_active, updated_at)
       VALUES ($1, $2, 'CUST-B1', 'Customer B1 Secret', '+959222222222', true, now())`,
      [customerB1Id, tenantBId],
    );
    await bClient.query(
      `INSERT INTO business.invoices (id, tenant_id, branch_id, customer_id, invoice_number, status, issued_at, subtotal, discount_total, tax_total, grand_total, paid_total, outstanding_amount, created_by_id, updated_at)
       VALUES ($1, $2, $3, $4, 'INV-B-001', 'FINALIZED', now(), 9900.00, 0.00, 0.00, 9900.00, 9900.00, 0.00, $5, now())`,
      [invoiceB1Id, tenantBId, branchB1Id, customerB1Id, seedActorB],
    );
    await bClient.query(
      `INSERT INTO business.payments (id, tenant_id, branch_id, customer_id, payment_number, payment_method, amount, unallocated_amount, paid_at, status, created_by_id, updated_at)
       VALUES ($1, $2, $3, $4, 'PAY-B-001', 'CASH', 9900.00, 0.00, now(), 'POSTED', $5, now())`,
      [paymentB1Id, tenantBId, branchB1Id, customerB1Id, seedActorB],
    );
    await bClient.query(
      `INSERT INTO business.audit_logs (id, tenant_id, actor_id, actor_type, action, entity_type, entity_id, request_id)
       VALUES ($1, $2, $3, 'SYSTEM', 'SEC_TEST_SEED', 'BRANCH', $4, 'seed-b')`,
      [uuidv7(), tenantBId, seedActorB, branchB1Id],
    );
    await bClient.query("COMMIT");
  } catch (err) {
    await bClient.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    await bClient.end();
  }

  return {
    tenantAId,
    tenantBId,
    branchA1Id,
    branchB1Id,
    unitAId,
    unitBId,
    productAId,
    productBId,
    customerA1Id,
    customerA2Id,
    customerB1Id,
    supplierAId,
    supplierBId,
    invoiceA1Id,
    invoiceA2Id,
    invoiceB1Id,
    paymentA1Id,
    paymentB1Id,
    attachmentAId,
  };
}

export const SEC_TEST_JWT_SECRET = "phase34-security-test-jwt-secret-min-32-chars!!";
export const SEC_TEST_MFA_KEY = "phase34-security-test-mfa-key-min-32-chars!!!!";
export const SEC_TEST_SUPERADMIN_EMAIL = "sec-superadmin@retail-erp.local";
export const SEC_TEST_SUPERADMIN_PW = "SecAdmin#2026!";
export const SEC_TEST_TOTP_SECRET = "JBSWY3DPEHPK3PXP";

export interface IsolatedSecurityHttpHarness {
  readonly pair: IsolatedSecurityDbPair;
  readonly app: INestApplication;
  readonly platformAccessToken: string;
  readonly close: () => Promise<void>;
}

/**
 * Boots a full NestJS HTTP `AppModule` strictly bound to an isolated temporary
 * Platform + Business database pair (`retail_erp_app`, NOBYPASSRLS), seeds one
 * subscription plan + Platform Super-Admin with MFA, and tears everything down cleanly.
 */
export async function bootIsolatedSecurityHttpApp(
  label: string,
): Promise<IsolatedSecurityHttpHarness> {
  const pair = await createIsolatedSecurityDbPair(label);

  // Seed starter subscription plan + Super-Admin into temporary Platform DB
  const hasher = new PasswordHasherService();
  const totpService = new TotpMfaService(
    new ConfigService({ MFA_ENCRYPTION_KEY: SEC_TEST_MFA_KEY }),
  );
  const superAdminHash = await hasher.hashSecret(SEC_TEST_SUPERADMIN_PW);
  const superAdminMfaEnc = totpService.encryptSecret(SEC_TEST_TOTP_SECRET);

  const pClient = new Client({ connectionString: pair.platformMigratorUrl });
  await pClient.connect();
  try {
    await pClient.query(
      `INSERT INTO platform.subscription_plans (id, code, name, monthly_price, max_branches, max_users, is_active, updated_at)
       VALUES ($1, 'starter', 'Starter Plan', 50000.00, 10, 50, true, now())`,
      [uuidv7()],
    );
    await pClient.query(
      `INSERT INTO platform.users (id, email, password_hash, full_name, platform_role, mfa_secret_enc, token_version, is_active, updated_at)
       VALUES ($1, $2, $3, 'Security Super Admin', 'SUPER_ADMIN', $4, 1, true, now())`,
      [uuidv7(), SEC_TEST_SUPERADMIN_EMAIL, superAdminHash, superAdminMfaEnc],
    );
  } finally {
    await pClient.end();
  }

  const savedEnv = {
    NODE_ENV: process.env["NODE_ENV"],
    DATABASE_ENV: process.env["DATABASE_ENV"],
    PLATFORM_DATABASE_URL: process.env["PLATFORM_DATABASE_URL"],
    DEFAULT_BUSINESS_DB_KEY: process.env["DEFAULT_BUSINESS_DB_KEY"],
    BUSINESS_DB_URL_DUWUNSTAR: process.env["BUSINESS_DB_URL_DUWUNSTAR"],
    JWT_ACCESS_SECRET: process.env["JWT_ACCESS_SECRET"],
    MFA_ENCRYPTION_KEY: process.env["MFA_ENCRYPTION_KEY"],
    CORS_ORIGIN: process.env["CORS_ORIGIN"],
    STORAGE_DRIVER: process.env["STORAGE_DRIVER"],
    REDIS_URL: process.env["REDIS_URL"],
  };

  process.env["NODE_ENV"] = "test";
  process.env["DATABASE_ENV"] = "test";
  process.env["PLATFORM_DATABASE_URL"] = pair.platformAppUrl;
  process.env["DEFAULT_BUSINESS_DB_KEY"] = "duwunstar";
  process.env["BUSINESS_DB_URL_DUWUNSTAR"] = pair.businessAppUrl;
  process.env["JWT_ACCESS_SECRET"] = SEC_TEST_JWT_SECRET;
  process.env["MFA_ENCRYPTION_KEY"] = SEC_TEST_MFA_KEY;
  process.env["CORS_ORIGIN"] = "http://127.0.0.1:3000";
  process.env["STORAGE_DRIVER"] = "local";
  delete process.env["REDIS_URL"];

  const restoreEnv = () => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  };

  let app: INestApplication | undefined;
  try {
    // Dynamic import AFTER setting process.env so ConfigModule.forRoot({ validate: validateEnv })
    // validates the isolated temporary security DB URLs cleanly.
    const { AppModule } = await import("../../../src/app.module.js");
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const mfaCode = generateTotpCode(SEC_TEST_TOTP_SECRET);
    const loginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: SEC_TEST_SUPERADMIN_EMAIL,
        password: SEC_TEST_SUPERADMIN_PW,
        surface: "platform",
        mfaCode,
      })
      .expect(200);

    const platformAccessToken = loginRes.body.accessToken as string;
    const bootedApp = app;

    return {
      pair,
      app: bootedApp,
      platformAccessToken,
      close: async () => {
        await bootedApp.close().catch(() => undefined);
        restoreEnv();
        await pair.teardown().catch(() => undefined);
      },
    };
  } catch (err) {
    if (app) {
      await app.close().catch(() => undefined);
    }
    restoreEnv();
    await pair.teardown().catch(() => undefined);
    throw err;
  }
}
