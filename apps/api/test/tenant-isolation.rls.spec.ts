import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { PasswordHasherService } from "../src/common/infrastructure/security/password-hasher.service.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

// Ensure test execution cannot accidentally touch a BYPASSRLS/migrator role.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

const PLATFORM_RUNTIME_DB_URL = process.env["PLATFORM_DATABASE_URL"];
const RUNTIME_DB_URL = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
if (!PLATFORM_RUNTIME_DB_URL || !RUNTIME_DB_URL) {
  throw new Error(
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

function extractCookieValue(setCookieHeaders: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];

  for (const header of list) {
    const firstPart = header.split(";")[0]?.trim() ?? "";
    const eqIndex = firstPart.indexOf("=");
    if (eqIndex > 0 && firstPart.slice(0, eqIndex) === name) {
      return decodeURIComponent(firstPart.slice(eqIndex + 1));
    }
  }
  return "";
}

describe("PostgreSQL RLS, Multi-Tenant Isolation & Auth Adversarial Integration", () => {
  let app: INestApplication;
  let pgPool: Pool;
  let platformPool: Pool;
  const runSuffix = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
  const passwordHasher = new PasswordHasherService();

  let platformAccessToken = "";
  let tenantAId = "";
  let tenantASlug = "";
  let tenantADomainCode = "";
  let tenantBId = "";
  let tenantBSlug = "";
  let tenantBDomainCode = "";

  let ownerAToken = "";
  let ownerACookies = { refreshCookie: "", csrfCookie: "" };
  let ownerBToken = "";
  let tenantABranchId = "";
  let tenantBBranchId = "";

  let customer1Id = "";
  let customer2Id = "";
  const customer1Phone = `0941${Math.floor(1000000 + Math.random() * 8999999)}`;
  const customer2Phone = `0942${Math.floor(1000000 + Math.random() * 8999999)}`;
  let customer1Token = "";
  let customer1Refresh = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    pgPool = new Pool({ connectionString: RUNTIME_DB_URL });
    platformPool = new Pool({ connectionString: PLATFORM_RUNTIME_DB_URL });

    await platformPool.query(
      "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
    );

    // Verify mandatory Platform Super-Admin MFA enforcement & login
    const totpSecret = process.env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
    const missingMfa = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
      })
      .expect(401);
    expect(missingMfa.body.code).toBe("MFA_CODE_REQUIRED");

    const liveCode = generateTotpCode(totpSecret);
    const wrongCode = liveCode === "000000" ? "111111" : "000000";
    const invalidMfa = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
        mfaCode: wrongCode,
      })
      .expect(401);
    expect(invalidMfa.body.code).toBe("INVALID_MFA_CODE");

    const loginCode = generateTotpCode(totpSecret);
    const platformLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
        mfaCode: loginCode,
      })
      .expect(200);

    platformAccessToken = platformLogin.body.accessToken as string;

    // Replaying the same TOTP code within the 90s window is rejected with 401 INVALID_MFA_CODE
    const replayedMfa = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
        mfaCode: loginCode,
      })
      .expect(401);
    expect(replayedMfa.body.code).toBe("INVALID_MFA_CODE");

    // Provision Tenant A & Tenant B atomically via Platform Control Plane
    tenantASlug = `it-alpha-${runSuffix}`;
    tenantBSlug = `it-beta-${runSuffix}`;
    const ownerAEmail = `owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `owner-b-${runSuffix}@example.local`;

    const createTenantARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .send({
        slug: tenantASlug,
        name: `Alpha Electrical ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha Main",
        ownerEmail: ownerAEmail,
        ownerFullName: "Alpha Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createTenantARes.body.id as string;
    tenantADomainCode = createTenantARes.body.domainCode as string;

    const createTenantBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .send({
        slug: tenantBSlug,
        name: `Beta Hardware ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta Main",
        ownerEmail: ownerBEmail,
        ownerFullName: "Beta Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantBId = createTenantBRes.body.id as string;
    tenantBDomainCode = createTenantBRes.body.domainCode as string;

    // Missing domainCode on staff login rejected cleanly with 400
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(400);

    // Cross-tenant domainCode rejected uniformly with 401 without triggering lockout DoS
    for (let i = 0; i < 6; i += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantBDomainCode,
          email: ownerAEmail,
          password: "WrongPassword#1!",
          surface: "staff",
        })
        .expect(401);
    }

    // Non-superadmin on surface='platform' returns 401 INVALID_CREDENTIALS (never 403 PLATFORM_ROLE_REQUIRED)
    const platformEnumRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "platform",
      })
      .expect(401);
    expect(platformEnumRes.body.code).toBe("INVALID_CREDENTIALS");

    // Authenticate Tenant A Owner & Tenant B Owner using assigned Domain Codes (still unlocked!)
    const loginA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);

    ownerAToken = loginA.body.accessToken as string;
    const setCookiesA = loginA.headers["set-cookie"];
    ownerACookies = {
      refreshCookie:
        extractCookieValue(setCookiesA, "staff_rt") ||
        extractCookieValue(setCookiesA, "__Host-staff_rt"),
      csrfCookie:
        extractCookieValue(setCookiesA, "csrf_token") ||
        extractCookieValue(setCookiesA, "__Host-csrf_token"),
    };

    const loginB = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: ownerBEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);

    ownerBToken = loginB.body.accessToken as string;
  }, 30_000);

  afterAll(async () => {
    await platformPool
      ?.query(
        "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
      )
      .catch(() => undefined);
    await platformPool?.end();
    await pgPool?.end();
    await app?.close();
  });

  it("verifies runtime DB role is retail_erp_app with NOBYPASSRLS and fail-closed empty RLS", async () => {
    const client = await pgPool.connect();
    try {
      const roleRes = await client.query<{
        current_user: string;
        rolsuper: boolean;
        rolbypassrls: boolean;
      }>(
        "SELECT current_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user",
      );

      expect(roleRes.rows[0]?.current_user).toBe("retail_erp_app");
      expect(roleRes.rows[0]?.rolsuper).toBe(false);
      expect(roleRes.rows[0]?.rolbypassrls).toBe(false);

      // Unset context returns 0 rows
      const branchesEmpty = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.branches",
      );
      const customersEmpty = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.customers",
      );
      const auditEmpty = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.audit_logs",
      );
      expect(branchesEmpty.rows[0]?.count).toBe("0");
      expect(customersEmpty.rows[0]?.count).toBe("0");
      expect(auditEmpty.rows[0]?.count).toBe("0");

      // Unset context rejects business writes via RLS (42501)
      await expect(
        client.query(
          "INSERT INTO business.branches (id, tenant_id, code, name, updated_at) VALUES ($1, $2, 'X', 'X', now())",
          [uuidv7(), tenantAId],
        ),
      ).rejects.toMatchObject({ code: "42501" });

      // Pool reset after ROLLBACK prevents cross-request context bleed on the SAME pg connection
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
      );
      const insideTx = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.branches",
      );
      expect(Number(insideTx.rows[0]?.count)).toBeGreaterThanOrEqual(1);
      await client.query("ROLLBACK");

      const afterRollback = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.branches",
      );
      expect(afterRollback.rows[0]?.count).toBe("0");

      // Append-only ledger protection: UPDATE & DELETE revoked on audit_logs and platform_audit_logs
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
      );
      await expect(
        client.query("UPDATE business.audit_logs SET action = 'TAMPERED'"),
      ).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
      );
      await expect(client.query("DELETE FROM business.audit_logs")).rejects.toMatchObject({
        code: "42501",
      });
      await client.query("ROLLBACK");

      await expect(
        platformPool.query("UPDATE platform.platform_audit_logs SET action = 'TAMPERED'"),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        platformPool.query("DELETE FROM platform.platform_audit_logs"),
      ).rejects.toMatchObject({
        code: "42501",
      });
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });

  it("enforces composite foreign keys and cross-tenant idempotency isolation at PostgreSQL level", async () => {
    const client = await pgPool.connect();
    try {
      // Grab Tenant A role ID and Tenant B permission ID
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [tenantAId],
      );
      const roleARes = await client.query<{ id: string }>("SELECT id FROM business.roles LIMIT 1");
      const roleAId = roleARes.rows[0]?.id;
      await client.query(
        "INSERT INTO business.idempotency_records (id, tenant_id, endpoint, idempotency_key, request_hash, expires_at) VALUES ($1, $2, '/api/v1/sales', 'shared-key-1', 'hash-a', now() + interval '1 day')",
        [uuidv7(), tenantAId],
      );
      await client.query("COMMIT");

      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [tenantBId],
      );
      const permBRes = await client.query<{ id: string }>(
        "SELECT id FROM business.permissions LIMIT 1",
      );
      const permBId = permBRes.rows[0]?.id;

      // Same idempotency key succeeds cleanly in Tenant B without collision
      await client.query(
        "INSERT INTO business.idempotency_records (id, tenant_id, endpoint, idempotency_key, request_hash, expires_at) VALUES ($1, $2, '/api/v1/sales', 'shared-key-1', 'hash-b', now() + interval '1 day')",
        [uuidv7(), tenantBId],
      );
      await client.query("COMMIT");

      // Cross-tenant link attempt in role_permissions violates composite FK (23503)
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [tenantAId],
      );
      await expect(
        client.query(
          "INSERT INTO business.role_permissions (id, tenant_id, role_id, permission_id) VALUES ($1, $2, $3, $4)",
          [uuidv7(), tenantAId, roleAId, permBId],
        ),
      ).rejects.toMatchObject({ code: "23503" });
      await client.query("ROLLBACK");
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });

  it("isolates branches, roles, settings, and audit logs across Tenant A and Tenant B and ignores spoofed headers", async () => {
    // Tenant A creates branch, custom role, and updates receipt footer setting
    const createBranchA = await request(app.getHttpServer())
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: "ALPHA2",
        name: "Alpha Branch 2",
        isDefault: false,
        isActive: true,
      })
      .expect(201);
    tenantABranchId = createBranchA.body.id as string;

    const createRoleA = await request(app.getHttpServer())
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: `Supervisor-${runSuffix}`,
        maxDiscountPercent: "12.50",
        permissionCodes: ["branches.read", "audit_logs.read"],
      })
      .expect(201);
    expect(createRoleA.body.maxDiscountPercent).toBe("12.50");

    const updateSettingsA = await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        settings: [
          {
            key: "receipt.footer_note",
            value: { text: `Alpha Footer ${runSuffix}` },
          },
        ],
      })
      .expect(200);
    expect(updateSettingsA.body.defaultCurrency).toBe("MMK");
    expect(updateSettingsA.body.currencyScale).toBe(0);

    // Tenant B creates branch BETA2
    const createBranchB = await request(app.getHttpServer())
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({
        code: "BETA2",
        name: "Beta Branch 2",
        isDefault: false,
        isActive: true,
      })
      .expect(201);
    tenantBBranchId = createBranchB.body.id as string;

    // Tenant A lists branches even with forged x-tenant-id header pointing to Tenant B
    const listBranchesA = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("x-tenant-id", tenantBId)
      .expect(200);

    const branchIdsA = (listBranchesA.body.data as Array<{ id: string }>).map((b) => b.id);
    expect(branchIdsA).toContain(tenantABranchId);
    expect(branchIdsA).not.toContain(tenantBBranchId);

    // Tenant A direct lookup and PATCH on Tenant B branch returns 404
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${tenantBBranchId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${tenantBBranchId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Hijacked Beta Branch" })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/branches/${tenantBBranchId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(404);

    // Unknown tenantId property in request body is rejected with 400 (forbidNonWhitelisted)
    await request(app.getHttpServer())
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        tenantId: tenantBId,
        code: "HIJACK",
        name: "Hijack Attempt",
      })
      .expect(400);

    // Tenant B audit logs and roles do not leak Tenant A records
    const auditLogsB = await request(app.getHttpServer())
      .get("/api/v1/audit-logs")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    const leakedAudit = (auditLogsB.body.data as Array<{ tenantId: string }>).some(
      (entry) => entry.tenantId !== tenantBId,
    );
    expect(leakedAudit).toBe(false);
  });

  it("enforces triple audience isolation, switch-tenant removal, and immediate tenant suspension", async () => {
    // Staff token denied on platform & portal routes
    await request(app.getHttpServer())
      .get("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(403);

    // Platform Super-Admin token denied on tenant admin routes
    await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .expect(403);

    // Removed switch-tenant endpoint returns 404
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/switch-tenant")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ tenantId: tenantBId })
      .expect(404);

    // Suspending Tenant B blocks its ALREADY-ISSUED 15m staff JWT immediately (403 TENANT_SUSPENDED)
    await request(app.getHttpServer())
      .patch(`/api/v1/platform/tenants/${tenantBId}/status`)
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .send({ status: "SUSPENDED", reason: "Billing delinquency check" })
      .expect(200);

    const suspendedAccess = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(403);
    expect(suspendedAccess.body.code).toBe("TENANT_SUSPENDED");

    // Re-activating Tenant B restores access cleanly
    await request(app.getHttpServer())
      .patch(`/api/v1/platform/tenants/${tenantBId}/status`)
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .send({ status: "ACTIVE", reason: "Payment verified" })
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
  });

  it("enforces Mobile Customer Portal Phone+Passcode auth, lockout, audience isolation, and customer RLS", async () => {
    customer1Id = uuidv7();
    customer2Id = uuidv7();
    const customerUser1Id = uuidv7();
    const customerUser2Id = uuidv7();
    const passcodeHash = await passwordHasher.hashSecret("246810");

    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [tenantAId],
      );

      await client.query(
        "INSERT INTO business.customers (id, tenant_id, code, name, phone, updated_at) VALUES ($1, $2, $3, 'Customer One', $4, now()), ($5, $2, $6, 'Customer Two', $7, now())",
        [
          customer1Id,
          tenantAId,
          `CUST1-${runSuffix}`,
          customer1Phone,
          customer2Id,
          `CUST2-${runSuffix}`,
          customer2Phone,
        ],
      );

      await client.query(
        "INSERT INTO business.customer_users (id, tenant_id, customer_id, phone, passcode_hash, updated_at) VALUES ($1, $2, $3, $4, $5, now()), ($6, $2, $7, $8, $5, now())",
        [
          customerUser1Id,
          tenantAId,
          customer1Id,
          customer1Phone,
          passcodeHash,
          customerUser2Id,
          customer2Id,
          customer2Phone,
        ],
      );
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    // Wrong tenantCode lookup reveals no cross-tenant account existence
    await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({
        tenantCode: tenantBDomainCode,
        phone: customer1Phone,
        passcode: "246810",
      })
      .expect(401);

    // Valid Customer 1 Phone + Passcode login using tenantCode
    const portalLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({
        tenantCode: tenantADomainCode,
        phone: customer1Phone,
        passcode: "246810",
      })
      .expect(200);

    expect(portalLoginRes.body.audience).toBe("retail-erp:portal");
    expect(portalLoginRes.body.actorType).toBe("CUSTOMER");
    expect(portalLoginRes.body.tenant.domainCode).toBe(tenantADomainCode);
    customer1Token = portalLoginRes.body.accessToken as string;
    customer1Refresh = portalLoginRes.body.refreshToken as string;
    expect(customer1Refresh.startsWith(`pt_${tenantAId}_`)).toBe(true);

    // Portal profile returns Customer 1 only
    const meRes = await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${customer1Token}`)
      .expect(200);
    expect(meRes.body.customerId).toBe(customer1Id);
    expect(meRes.body.phone).toBe(customer1Phone);

    // Customer portal JWT is rejected on Staff Admin & Platform endpoints
    await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${customer1Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${customer1Token}`)
      .expect(403);

    // 5 failed passcodes lock Customer 2 (423 ACCOUNT_LOCKED)
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/portal/login")
        .send({
          tenantCode: tenantADomainCode,
          phone: customer2Phone,
          passcode: "999999",
        })
        .expect(401);
    }

    const lockRes = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({
        tenantCode: tenantADomainCode,
        phone: customer2Phone,
        passcode: "999999",
      })
      .expect(423);
    expect(lockRes.body.code).toBe("ACCOUNT_LOCKED");

    // Even valid passcode is blocked while locked
    await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({
        tenantCode: tenantADomainCode,
        phone: customer2Phone,
        passcode: "246810",
      })
      .expect(423);

    // Direct SQL RLS verification for CUSTOMER actor context
    const sqlClient = await pgPool.connect();
    try {
      await sqlClient.query("BEGIN");
      await sqlClient.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'CUSTOMER', true), set_config('app.current_customer_id', $2, true)",
        [tenantAId, customer1Id],
      );

      const visibleCustomers = await sqlClient.query<{ id: string }>(
        "SELECT id FROM business.customers",
      );
      expect(visibleCustomers.rows.map((r) => r.id)).toEqual([customer1Id]);

      const visibleBranches = await sqlClient.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.branches",
      );
      const visibleAudits = await sqlClient.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.audit_logs",
      );
      const visibleCustomerUsers = await sqlClient.query<{ customer_id: string }>(
        "SELECT customer_id FROM business.customer_users",
      );
      expect(visibleBranches.rows[0]?.count).toBe("0");
      expect(visibleAudits.rows[0]?.count).toBe("0");
      expect(visibleCustomerUsers.rows.map((r) => r.customer_id)).toEqual([customer1Id]);

      // Customer actor cannot UPDATE customers
      const updateAttempt = await sqlClient.query(
        "UPDATE business.customers SET name = 'Tampered' WHERE id = $1",
        [customer1Id],
      );
      expect(updateAttempt.rowCount).toBe(0);
      await sqlClient.query("ROLLBACK");
    } finally {
      sqlClient.release();
    }
  });

  it("enforces explicit Domain Code authentication for multi-shop users, CSRF cookie guards, and refresh token reuse family revocation", async () => {
    // Create a multi-shop staff user via pgPool linked to BOTH Tenant A and Tenant B
    const multiUserId = uuidv7();
    const multiEmail = `multi-${runSuffix}@example.local`;
    const pwHash = await passwordHasher.hashSecret("MultiShop#2026!");

    const client = await pgPool.connect();
    try {
      await platformPool.query(
        "INSERT INTO platform.users (id, email, password_hash, full_name, platform_role, is_active, updated_at) VALUES ($1, $2, $3, 'Multi Shop Staff', 'NONE', true, now())",
        [multiUserId, multiEmail, pwHash],
      );

      const memAId = uuidv7();
      const memBId = uuidv7();
      await platformPool.query(
        "INSERT INTO platform.tenant_memberships (id, tenant_id, user_id, is_owner, status, updated_at) VALUES ($1, $2, $4, false, 'ACTIVE', now()), ($3, $5, $4, false, 'ACTIVE', now())",
        [memAId, tenantAId, memBId, multiUserId, tenantBId],
      );

      for (const [tId, mId] of [
        [tenantAId, memAId],
        [tenantBId, memBId],
      ] as const) {
        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
          [tId],
        );
        const roleRow = await client.query<{ id: string }>(
          "SELECT id FROM business.roles WHERE name = 'Cashier' LIMIT 1",
        );
        await client.query(
          "INSERT INTO business.membership_role_assignments (id, tenant_id, membership_id, role_id, branch_id) VALUES ($1, $2, $3, $4, NULL)",
          [uuidv7(), tId, mId, roleRow.rows[0]?.id],
        );
        await client.query("COMMIT");
      }
    } finally {
      client.release();
    }

    // Multi-shop login MUST provide an explicit Domain Code (400 if omitted)
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: multiEmail,
        password: "MultiShop#2026!",
        surface: "staff",
      })
      .expect(400);

    // Explicit Domain Code authenticates straight into Tenant A and scopes memberships to Tenant A only
    const loginShopA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode.toLowerCase(),
        email: multiEmail,
        password: "MultiShop#2026!",
        surface: "staff",
      })
      .expect(200);

    expect(loginShopA.body.actorType).toBe("STAFF");
    expect(loginShopA.body.tenant.id).toBe(tenantAId);
    expect(loginShopA.body.tenant.domainCode).toBe(tenantADomainCode);
    expect(loginShopA.body.memberships).toHaveLength(1);
    const shopAToken = loginShopA.body.accessToken as string;

    const membershipsRes = await request(app.getHttpServer())
      .get("/api/v1/auth/staff/memberships")
      .set("Authorization", `Bearer ${shopAToken}`)
      .expect(200);
    expect(membershipsRes.body).toHaveLength(1);
    expect(membershipsRes.body[0].tenantId).toBe(tenantAId);

    // In-app tenant switching is permanently removed (404)
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/switch-tenant")
      .set("Authorization", `Bearer ${shopAToken}`)
      .send({ tenantId: tenantBId })
      .expect(404);

    // To access Tenant B, staff signs in explicitly with Tenant B's Domain Code
    const loginShopB = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: multiEmail,
        password: "MultiShop#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(loginShopB.body.actorType).toBe("STAFF");
    expect(loginShopB.body.tenant.id).toBe(tenantBId);
    expect(loginShopB.body.memberships).toHaveLength(1);

    // Staff cookie CSRF checks on /auth/refresh
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [
        `staff_rt=${ownerACookies.refreshCookie}; csrf_token=${ownerACookies.csrfCookie}`,
      ])
      .send({})
      .expect(403);

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "https://evil.example")
      .set("x-csrf-token", ownerACookies.csrfCookie)
      .set("Cookie", [
        `staff_rt=${ownerACookies.refreshCookie}; csrf_token=${ownerACookies.csrfCookie}`,
      ])
      .send({})
      .expect(403);

    // Legitimate Staff refresh rotates T1 -> T2
    const rotatedStaff = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("x-csrf-token", ownerACookies.csrfCookie)
      .set("Cookie", [
        `staff_rt=${ownerACookies.refreshCookie}; csrf_token=${ownerACookies.csrfCookie}`,
      ])
      .send({})
      .expect(200);

    const rotatedCookies = rotatedStaff.headers["set-cookie"];
    const staffT2Cookie =
      extractCookieValue(rotatedCookies, "staff_rt") ||
      extractCookieValue(rotatedCookies, "__Host-staff_rt");
    const staffT2Csrf =
      extractCookieValue(rotatedCookies, "csrf_token") ||
      extractCookieValue(rotatedCookies, "__Host-csrf_token");

    // Replaying T1 detects reuse -> 401 and revokes T2 as well!
    const replayStaff = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("x-csrf-token", ownerACookies.csrfCookie)
      .set("Cookie", [
        `staff_rt=${ownerACookies.refreshCookie}; csrf_token=${ownerACookies.csrfCookie}`,
      ])
      .send({})
      .expect(401);
    expect(replayStaff.body.code).toBe("REFRESH_TOKEN_REUSED");

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("x-csrf-token", staffT2Csrf)
      .set("Cookie", [`staff_rt=${staffT2Cookie}; csrf_token=${staffT2Csrf}`])
      .send({})
      .expect(401);

    // AUD-P2-04: Refresh token reuse also bumps tokenVersion & invalidates active access tokens immediately!
    const revokedAccessRes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(401);
    expect(revokedAccessRes.body.code).toBe("SESSION_REVOKED");

    // Re-authenticate Tenant A Owner cleanly for subsequent test cases
    const reloginA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: `owner-a-${runSuffix}@example.local`,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerAToken = reloginA.body.accessToken as string;

    // Customer Portal JSON refresh rotation + reuse detection
    const rotatedPortal = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: customer1Refresh })
      .expect(200);
    const portalP2 = rotatedPortal.body.refreshToken as string;
    expect(portalP2).not.toBe(customer1Refresh);

    const replayPortal = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: customer1Refresh })
      .expect(401);
    expect(replayPortal.body.code).toBe("REFRESH_TOKEN_REUSED");

    // P2 is now also revoked across the entire token family
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: portalP2 })
      .expect(401);

    // Concurrent refresh race (H-01 TOCTOU check): at most 1 succeeds and family is immediately revoked
    const switchedCookies = loginShopB.headers["set-cookie"];
    const multiRt =
      extractCookieValue(switchedCookies, "staff_rt") ||
      extractCookieValue(switchedCookies, "__Host-staff_rt");
    const multiCsrf =
      extractCookieValue(switchedCookies, "csrf_token") ||
      extractCookieValue(switchedCookies, "__Host-csrf_token");

    const [raceA, raceB] = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/auth/refresh")
        .set("Origin", "http://localhost:3000")
        .set("x-csrf-token", multiCsrf)
        .set("Cookie", [`staff_rt=${multiRt}; csrf_token=${multiCsrf}`])
        .send({}),
      request(app.getHttpServer())
        .post("/api/v1/auth/refresh")
        .set("Origin", "http://localhost:3000")
        .set("x-csrf-token", multiCsrf)
        .set("Cookie", [`staff_rt=${multiRt}; csrf_token=${multiCsrf}`])
        .send({}),
    ]);

    const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    expect(raceStatuses).toEqual([200, 401]);

    const winningResponse = raceA.status === 200 ? raceA : raceB;
    const losingResponse = raceA.status === 401 ? raceA : raceB;
    expect(losingResponse.body.code).toBe("REFRESH_TOKEN_REUSED");

    const childCookies = winningResponse.headers["set-cookie"];
    const childRt =
      extractCookieValue(childCookies, "staff_rt") ||
      extractCookieValue(childCookies, "__Host-staff_rt");
    const childCsrf =
      extractCookieValue(childCookies, "csrf_token") ||
      extractCookieValue(childCookies, "__Host-csrf_token");

    // Because the concurrent loser detected reuse, the winner's child token is revoked too
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("x-csrf-token", childCsrf)
      .set("Cookie", [`staff_rt=${childRt}; csrf_token=${childCsrf}`])
      .send({})
      .expect(401);
  });

  it("enforces safe branch deactivation, linked-record conflict guard, and unused branch deletion under RLS", async () => {
    const createTmpRes = await request(app.getHttpServer())
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: "TMP_DEL",
        name: "Temporary Branch",
        isDefault: false,
        isActive: true,
      })
      .expect(201);
    const tmpBranchId = createTmpRes.body.id as string;

    // Deactivate and reactivate temporary branch cleanly
    const deactivatedRes = await request(app.getHttpServer())
      .patch(`/api/v1/branches/${tmpBranchId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isActive: false })
      .expect(200);
    expect(deactivatedRes.body.isActive).toBe(false);

    const reactivatedRes = await request(app.getHttpServer())
      .patch(`/api/v1/branches/${tmpBranchId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isActive: true })
      .expect(200);
    expect(reactivatedRes.body.isActive).toBe(true);

    // Default branch cannot be deleted
    const listRes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const defaultBranch = (listRes.body.data as Array<{ id: string; isDefault: boolean }>).find(
      (branch) => branch.isDefault,
    );
    expect(defaultBranch).toBeDefined();

    const defaultDeleteRes = await request(app.getHttpServer())
      .delete(`/api/v1/branches/${defaultBranch!.id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(422);
    expect(defaultDeleteRes.body.code).toBe("DEFAULT_BRANCH_CANNOT_DELETE");

    // Branch with linked number_sequences row cannot be deleted (409 BRANCH_IN_USE)
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [tenantAId],
      );
      await client.query(
        `INSERT INTO business.number_sequences
          (id, tenant_id, branch_id, entity_type, prefix, next_value, reset_period, current_period_key, updated_at)
         VALUES ($1, $2, $3, 'INVOICE', 'A2', 1, 'YEARLY', '2026', now())`,
        [uuidv7(), tenantAId, tenantABranchId],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const inUseDeleteRes = await request(app.getHttpServer())
      .delete(`/api/v1/branches/${tenantABranchId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(409);
    expect(inUseDeleteRes.body.code).toBe("BRANCH_IN_USE");

    // Unused non-default branch deletes with 204 and writes BRANCH_DELETED audit log
    await request(app.getHttpServer())
      .delete(`/api/v1/branches/${tmpBranchId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${tmpBranchId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(404);

    const auditLogsRes = await request(app.getHttpServer())
      .get("/api/v1/audit-logs?action=BRANCH_DELETED")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const deletedAuditEntry = (
      auditLogsRes.body.data as Array<{ entityId: string; action: string }>
    ).find((entry) => entry.entityId === tmpBranchId);
    expect(deletedAuditEntry).toBeDefined();
    expect(deletedAuditEntry?.action).toBe("BRANCH_DELETED");
  });
});
