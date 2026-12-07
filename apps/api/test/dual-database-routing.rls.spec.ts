import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { PlatformPrismaService } from "../src/common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../src/common/infrastructure/database/tenant-connection-manager.service.js";
import { PrismaUnitOfWork } from "../src/common/infrastructure/database/unit-of-work.service.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

// Ensure integration tests run strictly on NOBYPASSRLS runtime credentials.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

const PLATFORM_RUNTIME_DB_URL = process.env["PLATFORM_DATABASE_URL"];
const RUNTIME_DB_URL = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
if (!PLATFORM_RUNTIME_DB_URL || !RUNTIME_DB_URL) {
  throw new Error(
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run dual-DB routing tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Dual-Database Separation & Backend TenantConnectionManager Routing", () => {
  let app: INestApplication;
  let platformPool: Pool;
  let businessPool: Pool;
  let platformPrisma: PlatformPrismaService;
  let tenantConnectionManager: TenantConnectionManager;
  let platformAccessToken = "";

  const runSuffix = `ddb-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    platformPool = new Pool({ connectionString: PLATFORM_RUNTIME_DB_URL });
    businessPool = new Pool({ connectionString: RUNTIME_DB_URL });
    platformPrisma = app.get(PlatformPrismaService);
    tenantConnectionManager = app.get(TenantConnectionManager);

    await platformPool.query(
      "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
    );

    const totpSecret = process.env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
    const platformLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
        mfaCode: generateTotpCode(totpSecret),
      })
      .expect(200);
    platformAccessToken = platformLogin.body.accessToken as string;
  }, 30_000);

  afterAll(async () => {
    await platformPool?.end();
    await businessPool?.end();
    await app?.close();
  });

  it("verifies physical isolation of platform and business schemas across separate databases", async () => {
    const platformSchemaRes = await platformPool.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'platform' AND table_type = 'BASE TABLE'`,
    );
    const platformTables = new Set(platformSchemaRes.rows.map((r) => r.table_name));
    expect(platformTables.has("tenants")).toBe(true);
    expect(platformTables.has("tenant_databases")).toBe(true);
    expect(platformTables.has("users")).toBe(true);
    expect(platformTables.has("tenant_memberships")).toBe(true);
    expect(platformTables.has("subscriptions")).toBe(true);

    const businessInPlatformRes = await platformPool.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM information_schema.tables
       WHERE table_schema = 'business' AND table_type = 'BASE TABLE'`,
    );
    expect(businessInPlatformRes.rows[0]?.count).toBe(0);

    const businessSchemaRes = await businessPool.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'business' AND table_type = 'BASE TABLE'`,
    );
    const businessTables = new Set(businessSchemaRes.rows.map((r) => r.table_name));
    expect(businessTables.has("branches")).toBe(true);
    expect(businessTables.has("products")).toBe(true);
    expect(businessTables.has("inventory")).toBe(true);
    expect(businessTables.has("invoices")).toBe(true);
    expect(businessTables.has("payments")).toBe(true);
    expect(businessTables.has("customers")).toBe(true);
    expect(businessTables.has("expenses")).toBe(true);
    expect(businessTables.has("audit_logs")).toBe(true);

    const platformInBusinessRes = await businessPool.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM information_schema.tables
       WHERE table_schema = 'platform' AND table_type = 'BASE TABLE'`,
    );
    expect(platformInBusinessRes.rows[0]?.count).toBe(0);
  });

  it("verifies NOBYPASSRLS runtime role and FORCE ROW LEVEL SECURITY on all business tables", async () => {
    for (const pool of [platformPool, businessPool]) {
      const roleRes = await pool.query<{
        current_user: string;
        rolsuper: boolean;
        rolbypassrls: boolean;
      }>(
        "SELECT current_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user",
      );
      expect(roleRes.rows[0]?.current_user).toBe("retail_erp_app");
      expect(roleRes.rows[0]?.rolsuper).toBe(false);
      expect(roleRes.rows[0]?.rolbypassrls).toBe(false);
    }

    const rlsRes = await businessPool.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'business' AND c.relkind = 'r'`,
    );
    expect(rlsRes.rows.length).toBeGreaterThanOrEqual(40);
    for (const row of rlsRes.rows) {
      expect(row.relrowsecurity, `${row.relname} must enable RLS`).toBe(true);
      expect(row.relforcerowsecurity, `${row.relname} must enforce FORCE ROW LEVEL SECURITY`).toBe(
        true,
      );
    }
  });

  it("routes active Duwun Star tenant via platform.tenant_databases and fails closed on suspended/missing routes", async () => {
    const duwunTenant = await platformPrisma.tenant.findUnique({
      where: { slug: "duwun-star" },
      include: { database: true },
    });
    expect(duwunTenant).not.toBeNull();
    expect(duwunTenant?.domainCode).toBe("DUWUNSTAR");
    expect(duwunTenant?.database?.dbKey).toBe("duwunstar");
    expect(duwunTenant?.database?.status).toBe("ACTIVE");

    const client1 = await tenantConnectionManager.getBusinessClientForTenant(duwunTenant!.id);
    const client2 = await tenantConnectionManager.getBusinessClientForTenant(duwunTenant!.id);
    expect(client1).toBe(client2);
    await expect(tenantConnectionManager.checkReadiness()).resolves.toBe(true);

    // Unknown tenant ID fails closed
    await expect(
      tenantConnectionManager.getBusinessClientForTenant("01930000-0000-7000-8000-000000000000"),
    ).rejects.toMatchObject({ code: "TENANT_INACTIVE" });

    // Suspended tenant fails closed once cache invalidated
    const tempSlug = `ddb-susp-${runSuffix}`.slice(0, 48);
    const created = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .send({
        slug: tempSlug,
        name: `Routing Test ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Main",
        ownerEmail: `ddb-owner-${runSuffix}@example.local`,
        ownerFullName: "Routing Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    const tempTenantId = created.body.id as string;

    const activeClient = await tenantConnectionManager.getBusinessClientForTenant(tempTenantId);
    expect(activeClient).toBeDefined();

    // PAST_DUE tenant continues routing cleanly (matching AuthService / AuthSessionVerifierAdapter)
    await request(app.getHttpServer())
      .patch(`/api/v1/platform/tenants/${tempTenantId}/status`)
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .send({ status: "PAST_DUE" })
      .expect(200);

    tenantConnectionManager.invalidateTenant(tempTenantId);
    const pastDueClient = await tenantConnectionManager.getBusinessClientForTenant(tempTenantId);
    expect(pastDueClient).toBe(activeClient);

    // Verify PrismaUnitOfWork sets transaction-local lock_timeout and statement_timeout in both Business and Platform DBs
    const unitOfWork = app.get(PrismaUnitOfWork);
    const tenantGucs = await unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId: tempTenantId,
        actorId: "00000000-0000-0000-0000-000000000000",
        requestId: `req-guc-${runSuffix}`,
      },
      async () => {
        const tx = unitOfWork.getActiveTransaction();
        const rows = await tx.$queryRaw<
          Array<{ lock_timeout: string; statement_timeout: string; tenant_id: string }>
        >`
          SELECT
            current_setting('lock_timeout') AS lock_timeout,
            current_setting('statement_timeout') AS statement_timeout,
            current_setting('app.current_tenant_id') AS tenant_id
        `;
        return rows[0];
      },
      { timeoutMs: 12_000, lockTimeoutMs: 3_000 },
    );
    expect(tenantGucs?.tenant_id).toBe(tempTenantId);
    expect(["3s", "3000ms"]).toContain(tenantGucs?.lock_timeout);
    expect(["12s", "12000ms"]).toContain(tenantGucs?.statement_timeout);

    const platformGucs = await unitOfWork.runInPlatformTransaction(
      async () => {
        const tx = unitOfWork.getActivePlatformTransaction();
        const rows = await tx.$queryRaw<Array<{ lock_timeout: string; statement_timeout: string }>>`
          SELECT
            current_setting('lock_timeout') AS lock_timeout,
            current_setting('statement_timeout') AS statement_timeout
        `;
        return rows[0];
      },
      { timeoutMs: 15_000, lockTimeoutMs: 4_000 },
    );
    expect(["4s", "4000ms"]).toContain(platformGucs?.lock_timeout);
    expect(["15s", "15000ms"]).toContain(platformGucs?.statement_timeout);

    await request(app.getHttpServer())
      .patch(`/api/v1/platform/tenants/${tempTenantId}/status`)
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .send({ status: "SUSPENDED" })
      .expect(200);

    tenantConnectionManager.invalidateTenant(tempTenantId);
    await expect(
      tenantConnectionManager.getBusinessClientForTenant(tempTenantId),
    ).rejects.toMatchObject({ code: "TENANT_SUSPENDED" });

    // Unconfigured alias fails closed cleanly without leaking dbKey
    const isolatedManager = new TenantConnectionManager(
      platformPrisma,
      new ConfigService({ DEFAULT_BUSINESS_DB_KEY: "duwunstar" }),
    );
    let unconfiguredErr: unknown;
    try {
      isolatedManager.resolveBusinessDbUrl("unconfigured_shop");
    } catch (err) {
      unconfiguredErr = err;
    }
    expect(unconfiguredErr).toBeDefined();
    expect(JSON.stringify(unconfiguredErr)).not.toContain("unconfigured_shop");
    await isolatedManager.onModuleDestroy();
  }, 30_000);
});
