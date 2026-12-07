import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/app.setup.js";
import { PasswordHasherService } from "../../src/common/infrastructure/security/password-hasher.service.js";
import { generateTotpCode } from "../../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../../.env") });
loadEnv({ path: resolve(currentDir, "../../.env") });

// Enforce zero BYPASSRLS / table-owner credentials during integration tests.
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

const SEED_ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
const VALID_TEST_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const INVALID_SVG_DATA_URL = `data:image/svg+xml;base64,${Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>").toString("base64")}`;

interface CookiePair {
  readonly refreshCookie: string;
  readonly csrfCookie: string;
}

interface ShopProfileSnapshot {
  readonly tenantId: string;
  readonly slug: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly timezone: string;
  readonly tagline: string;
  readonly phone: string;
  readonly email: string;
  readonly address: string;
  readonly taxId: string;
  readonly facebookPage: string;
  readonly kbzPayPhone: string;
  readonly kbzPayName: string;
  readonly wavePayPhone: string;
  readonly wavePayName: string;
  readonly receiptHeaderNote: string;
  readonly receiptFooterNote: string;
  readonly logoUrl: string;
}

function extractCookieValue(
  setCookieHeader: string | string[] | undefined,
  cookieName: string,
): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : typeof setCookieHeader === "string"
      ? [setCookieHeader]
      : [];
  for (const raw of list) {
    const firstPart = raw.split(";")[0] ?? "";
    const eqIdx = firstPart.indexOf("=");
    if (eqIdx > 0) {
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (name === cookieName) {
        return decodeURIComponent(val);
      }
    }
  }
  return "";
}

function extractSessionCookies(setCookieHeader: string | string[] | undefined): CookiePair {
  return {
    refreshCookie:
      extractCookieValue(setCookieHeader, "staff_rt") ||
      extractCookieValue(setCookieHeader, "__Host-staff_rt"),
    csrfCookie:
      extractCookieValue(setCookieHeader, "csrf_token") ||
      extractCookieValue(setCookieHeader, "__Host-csrf_token"),
  };
}

describe("Wave 3A — Shop Profile Customization, Receipt Branding, User Profile & Multi-Session Password Revocation RLS", () => {
  let app: INestApplication;
  let pgPool: Pool;
  let platformPool: Pool;

  const runSuffix = `sp-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;

  let platformToken = "";

  // Seeded Duwun Star (Tenant A LIVE) actors & snapshots for guaranteed restoration
  let duwunOwnerLiveToken = "";
  let duwunCashierLiveToken = "";
  let originalDuwunLiveProfile: ShopProfileSnapshot | null = null;
  let originalCashierFullName = "Ko Min Htet (Cashier)";
  let originalCashierPhone: string | null = "09250001003";

  // Isolated Tenant B + branch-scoped staff member (with settings.write on a single branch)
  let tenantBId = "";
  let tenantBSlug = "";
  let ownerBEmail = "";
  let ownerBToken = "";
  let branchB1Id = "";
  let branchB2Id = "";
  let branchScopedStaffToken = "";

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
    const seedPasswordHash = await new PasswordHasherService().hashSecret(SEED_ADMIN_PASSWORD);
    await platformPool.query(
      "UPDATE platform.users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL WHERE email = 'cashier@duwun-star.local'",
      [seedPasswordHash],
    );

    const totpSecret = process.env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
    const platformLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: SEED_ADMIN_PASSWORD,
        surface: "platform",
        mfaCode: generateTotpCode(totpSecret),
      })
      .expect(200);
    platformToken = platformLogin.body.accessToken as string;

    // Authenticate Duwun Star Owner & Cashier on duwun-star (LIVE)
    const ownerLiveLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: "DUWUNSTAR",
        email: "owner@duwun-star.local",
        password: SEED_ADMIN_PASSWORD,
        surface: "staff",
      })
      .expect(200);
    duwunOwnerLiveToken = ownerLiveLogin.body.accessToken as string;

    const cashierLiveLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: "DUWUNSTAR",
        email: "cashier@duwun-star.local",
        password: SEED_ADMIN_PASSWORD,
        surface: "staff",
      })
      .expect(200);
    duwunCashierLiveToken = cashierLiveLogin.body.accessToken as string;

    // Capture baseline snapshots for deterministic restoration
    const liveProfileRes = await request(app.getHttpServer())
      .get("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
      .expect(200);
    originalDuwunLiveProfile = liveProfileRes.body as ShopProfileSnapshot;

    const cashierProfileRes = await request(app.getHttpServer())
      .get("/api/v1/users/me/profile")
      .set("Authorization", `Bearer ${duwunCashierLiveToken}`)
      .expect(200);
    originalCashierFullName = cashierProfileRes.body.fullName as string;
    originalCashierPhone = (cashierProfileRes.body.phone as string | null) ?? null;

    // Provision isolated Tenant B + branch-scoped staff member
    tenantBSlug = `sp-beta-${runSuffix}`;
    ownerBEmail = `sp-owner-b-${runSuffix}@example.local`;
    const createTenantB = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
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
    tenantBId = createTenantB.body.id as string;
    const tenantBDomainCode = createTenantB.body.domainCode as string;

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

    const branchesBRes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    branchB1Id = (branchesBRes.body.data as Array<{ id: string }>)[0]!.id;

    const createBranchB2 = await request(app.getHttpServer())
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({
        code: "WH2",
        name: "Beta Warehouse 2",
      })
      .expect(201);
    branchB2Id = createBranchB2.body.id as string;
    expect(branchB1Id).not.toBe(branchB2Id);

    // Create a custom role with settings.write, then assign it strictly to branchB2Id (non-owner)
    const customSettingsRoleRes = await request(app.getHttpServer())
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({
        name: `Branch Settings Lead ${runSuffix}`,
        description: "Has settings.write but restricted to a single branch",
        maxDiscountPercent: "10.00",
        permissionCodes: ["branches.read", "settings.read", "settings.write"],
      })
      .expect(201);
    const customSettingsRoleId = customSettingsRoleRes.body.id as string;

    const branchScopedEmail = `sp-branch-staff-${runSuffix}@example.local`;
    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({
        email: branchScopedEmail,
        fullName: "Branch Scoped Lead",
        password: "BranchPassword#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: customSettingsRoleId, branchId: branchB2Id }],
      })
      .expect(201);

    const branchScopedLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: branchScopedEmail,
        password: "BranchPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    branchScopedStaffToken = branchScopedLogin.body.accessToken as string;
  }, 45_000);

  afterAll(async () => {
    try {
      if (originalDuwunLiveProfile && duwunOwnerLiveToken) {
        await request(app.getHttpServer())
          .patch("/api/v1/settings/shop-profile")
          .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
          .send({
            name: originalDuwunLiveProfile.name,
            nameSecondary: originalDuwunLiveProfile.nameSecondary,
            timezone: originalDuwunLiveProfile.timezone,
            tagline: originalDuwunLiveProfile.tagline,
            phone: originalDuwunLiveProfile.phone,
            email: originalDuwunLiveProfile.email,
            address: originalDuwunLiveProfile.address,
            taxId: originalDuwunLiveProfile.taxId,
            facebookPage: originalDuwunLiveProfile.facebookPage,
            kbzPayPhone: originalDuwunLiveProfile.kbzPayPhone,
            kbzPayName: originalDuwunLiveProfile.kbzPayName,
            wavePayPhone: originalDuwunLiveProfile.wavePayPhone,
            wavePayName: originalDuwunLiveProfile.wavePayName,
            receiptHeaderNote: originalDuwunLiveProfile.receiptHeaderNote,
            receiptFooterNote: originalDuwunLiveProfile.receiptFooterNote,
            logoUrl: originalDuwunLiveProfile.logoUrl,
          });
      }
      if (duwunCashierLiveToken) {
        await request(app.getHttpServer())
          .patch("/api/v1/users/me/profile")
          .set("Authorization", `Bearer ${duwunCashierLiveToken}`)
          .send({
            fullName: originalCashierFullName,
            phone: originalCashierPhone,
          });
      }
    } finally {
      await platformPool
        ?.query(
          "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
        )
        .catch(() => undefined);
      await platformPool?.end();
      await pgPool?.end();
      await app?.close();
    }
  });

  it("verifies runtime DB role is retail_erp_app (NOBYPASSRLS) and business.settings fails closed without RLS context", async () => {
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

      const settingsEmpty = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.settings",
      );
      expect(settingsEmpty.rows[0]?.count).toBe("0");

      await expect(
        client.query(
          "INSERT INTO business.settings (id, tenant_id, key, value, updated_at) VALUES ($1, $2, 'shop.profile', '{}'::jsonb, now())",
          [uuidv7(), tenantBId],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      client.release();
    }
  });

  it("enforces cross-tenant isolation, Cashier & branch-scoped 403 RBAC, and atomic tenant + settings sync on GET/PATCH /api/v1/settings/shop-profile", async () => {
    expect(originalDuwunLiveProfile).not.toBeNull();
    const baseline = originalDuwunLiveProfile!;

    // 1. Both Tenant A Owner and Tenant A Cashier can GET /api/v1/settings/shop-profile and see ONLY Tenant A
    const ownerGet = await request(app.getHttpServer())
      .get("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
      .expect(200);
    const cashierGet = await request(app.getHttpServer())
      .get("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${duwunCashierLiveToken}`)
      .expect(200);

    expect(ownerGet.body.slug).toBe("duwun-star");
    expect(cashierGet.body.tenantId).toBe(ownerGet.body.tenantId);
    expect(cashierGet.body.name).toBe(ownerGet.body.name);
    expect(cashierGet.body.kbzPayPhone).toBe(ownerGet.body.kbzPayPhone);

    // 2. Tenant B Owner sees ONLY Tenant B's profile with zero leakage from Tenant A
    const tenantBGet = await request(app.getHttpServer())
      .get("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBGet.body.tenantId).toBe(tenantBId);
    expect(tenantBGet.body.slug).toBe(tenantBSlug);
    expect(tenantBGet.body.name).toBe(`Beta Hardware ${runSuffix}`);
    expect(tenantBGet.body.nameSecondary).toBeNull();
    expect(tenantBGet.body.kbzPayPhone).toBe("");
    expect(tenantBGet.body.wavePayPhone).toBe("");
    expect(tenantBGet.body.logoUrl).toBe("");

    // 3. Tenant A Cashier gets 403 on PATCH /api/v1/settings/shop-profile
    await request(app.getHttpServer())
      .patch("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${duwunCashierLiveToken}`)
      .send({ phone: "09999999999" })
      .expect(403);

    // 4. Branch-scoped staff member (even with settings.write) gets 403 BRANCH_SCOPE_RESTRICTED
    const branchScopedPatch = await request(app.getHttpServer())
      .patch("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${branchScopedStaffToken}`)
      .send({ phone: "09888888888" })
      .expect(403);
    expect(branchScopedPatch.body.code).toBe("BRANCH_SCOPE_RESTRICTED");

    // 5. Tenant A Owner updates shop profile -> updates platform.tenants, "shop.profile", and "receipt.footer_note"
    try {
      const customName = `Duwun Star Custom ${runSuffix}`;
      const customSecondary = `ဓူဝံကြယ် စမ်းသပ်ဆိုင် ${runSuffix}`;
      const customFooter = `Warranty 6 months — ${runSuffix}`;
      const customHeader = `Authorized Electrical Dealer ${runSuffix}`;

      // Rejects SVG data URL on PATCH /api/v1/settings/shop-profile
      const svgRejectRes = await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({ logoUrl: INVALID_SVG_DATA_URL })
        .expect(422);
      expect(svgRejectRes.body.code).toBe("INVALID_SETTING_VALUE");

      const patchedRes = await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({
          name: customName,
          nameSecondary: customSecondary,
          timezone: "Asia/Bangkok",
          kbzPayPhone: "09440007777",
          wavePayPhone: "09790008888",
          receiptHeaderNote: customHeader,
          receiptFooterNote: customFooter,
          logoUrl: VALID_TEST_PNG_DATA_URL,
        })
        .expect(200);

      expect(patchedRes.body).toMatchObject({
        name: customName,
        nameSecondary: customSecondary,
        timezone: "Asia/Bangkok",
        kbzPayPhone: "09440007777",
        wavePayPhone: "09790008888",
        receiptHeaderNote: customHeader,
        receiptFooterNote: customFooter,
        logoUrl: VALID_TEST_PNG_DATA_URL,
      });

      // Verify platform.tenants row directly in Platform PostgreSQL database
      const tenantRow = await platformPool.query<{
        name: string;
        name_secondary: string | null;
        timezone: string;
      }>("SELECT name, name_secondary, timezone FROM platform.tenants WHERE id = $1", [
        baseline.tenantId,
      ]);
      expect(tenantRow.rows[0]).toEqual({
        name: customName,
        name_secondary: customSecondary,
        timezone: "Asia/Bangkok",
      });

      // Verify business.settings snapshot contains synced "shop.profile" and "receipt.footer_note"
      const settingsSnap = await request(app.getHttpServer())
        .get("/api/v1/settings")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      expect(settingsSnap.body.timezone).toBe("Asia/Bangkok");
      const entries = settingsSnap.body.settings as Array<{
        key: string;
        value: Record<string, unknown>;
      }>;
      const shopProfileEntry = entries.find((e) => e.key === "shop.profile");
      const footerEntry = entries.find((e) => e.key === "receipt.footer_note");
      expect(shopProfileEntry?.value).toMatchObject({
        kbzPayPhone: "09440007777",
        wavePayPhone: "09790008888",
        receiptHeaderNote: customHeader,
        logoUrl: VALID_TEST_PNG_DATA_URL,
      });
      expect(footerEntry?.value).toEqual({ text: customFooter });

      // Verify audit_logs stores hasLogo boolean only (never raw base64 data URL)
      const auditClient = await pgPool.connect();
      try {
        await auditClient.query("BEGIN");
        await auditClient.query("SELECT set_config('app.current_tenant_id', $1, true)", [
          baseline.tenantId,
        ]);
        await auditClient.query("SELECT set_config('app.actor_type', 'STAFF', true)");
        const auditRes = await auditClient.query<{
          old_values: Record<string, unknown> | null;
          new_values: Record<string, unknown> | null;
        }>(
          "SELECT old_values, new_values FROM business.audit_logs WHERE action = 'SHOP_PROFILE_UPDATED' ORDER BY created_at DESC LIMIT 1",
        );
        await auditClient.query("COMMIT");
        const latestAudit = auditRes.rows[0];
        expect(latestAudit?.new_values).toMatchObject({ hasLogo: true });
        expect(latestAudit?.new_values).not.toHaveProperty("logoUrl");
        expect(JSON.stringify(latestAudit)).not.toContain("data:image/png;base64");
      } finally {
        auditClient.release();
      }

      // Tenant B remains completely unaffected
      const tenantBAfter = await request(app.getHttpServer())
        .get("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200);
      expect(tenantBAfter.body.name).toBe(`Beta Hardware ${runSuffix}`);
      expect(tenantBAfter.body.kbzPayPhone).toBe("");
      expect(tenantBAfter.body.logoUrl).toBe("");

      // Clearing logoUrl with "" removes the logo cleanly
      const clearedLogoRes = await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({ logoUrl: "" })
        .expect(200);
      expect(clearedLogoRes.body.logoUrl).toBe("");
    } finally {
      await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({
          name: baseline.name,
          nameSecondary: baseline.nameSecondary,
          timezone: baseline.timezone,
          tagline: baseline.tagline,
          phone: baseline.phone,
          email: baseline.email,
          address: baseline.address,
          taxId: baseline.taxId,
          facebookPage: baseline.facebookPage,
          kbzPayPhone: baseline.kbzPayPhone,
          kbzPayName: baseline.kbzPayName,
          wavePayPhone: baseline.wavePayPhone,
          wavePayName: baseline.wavePayName,
          receiptHeaderNote: baseline.receiptHeaderNote,
          receiptFooterNote: baseline.receiptFooterNote,
          logoUrl: baseline.logoUrl,
        })
        .expect(200);
    }
  });

  it("enriches GET /api/v1/receipts/:id with shop branding & wallet receivers and blocks cross-tenant access with 404", async () => {
    expect(originalDuwunLiveProfile).not.toBeNull();
    const liveBaseline = originalDuwunLiveProfile!;

    try {
      await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({
          nameSecondary: "ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် (Custom)",
          tagline: `Genuine Cables & Breakers ${runSuffix}`,
          phone: "09250009911",
          address: "No. 88, Anawrahta Road, Yangon",
          kbzPayPhone: "09420001122",
          kbzPayName: "Duwun Star KBZ",
          wavePayPhone: "09790003344",
          wavePayName: "Duwun Star Wave",
          receiptHeaderNote: `Official Tax Invoice ${runSuffix}`,
          receiptFooterNote: `Exchange within 7 days with receipt ${runSuffix}`,
          logoUrl: VALID_TEST_PNG_DATA_URL,
        })
        .expect(200);

      const branchesRes = await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      const liveMainBranchId = (branchesRes.body.data as Array<{ id: string }>)[0]!.id;

      const customersRes = await request(app.getHttpServer())
        .get("/api/v1/customers")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      const walkInCustomer = (
        customersRes.body.data as Array<{ id: string; isWalkIn: boolean }>
      ).find((c) => c.isWalkIn)!;

      const productsRes = await request(app.getHttpServer())
        .get("/api/v1/products?search=DW-CBL-25")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      const cableProduct = (
        productsRes.body.data as Array<{
          id: string;
          baseUnitId: string;
          defaultSellingPrice: string;
          averageCost?: string;
        }>
      )[0]!;

      await request(app.getHttpServer())
        .post("/api/v1/stock-adjustments")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .set("Idempotency-Key", uuidv7())
        .send({
          branchId: liveMainBranchId,
          productId: cableProduct.id,
          reasonCode: "OPENING",
          quantityDelta: "1.0",
          unitCost:
            cableProduct.averageCost && Number(cableProduct.averageCost) > 0
              ? cableProduct.averageCost
              : "1000.0000",
        })
        .expect(201);

      const currentSessionRes = await request(app.getHttpServer())
        .get(`/api/v1/cashier-sessions/current?branchId=${liveMainBranchId}`)
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);

      const todayYangon = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Yangon",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      let activeSession = currentSessionRes.body.session as {
        id: string;
        businessDate?: string;
        openingFloat?: string;
        expectedClosingCash?: string | null;
      } | null;
      if (activeSession && activeSession.businessDate !== todayYangon) {
        await request(app.getHttpServer())
          .post(`/api/v1/cashier-sessions/${activeSession.id}/close`)
          .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
          .set("Idempotency-Key", uuidv7())
          .send({
            closeReason: "END_OF_DAY",
            actualClosingCash:
              activeSession.expectedClosingCash ?? activeSession.openingFloat ?? "0",
          })
          .expect(200);
        activeSession = null;
      }

      let openedTempSessionId: string | null = null;
      if (!activeSession) {
        const drawersRes = await request(app.getHttpServer())
          .get(`/api/v1/cash/drawers?branchId=${liveMainBranchId}`)
          .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
          .expect(200);
        const occupiedIds = new Set(
          (
            (currentSessionRes.body.openDrawerSessions as Array<{ cashDrawerId: string }>) ?? []
          ).map((s) => s.cashDrawerId),
        );
        const freeDrawer = (drawersRes.body as Array<{ id: string; isActive: boolean }>).find(
          (d) => d.isActive && !occupiedIds.has(d.id),
        );
        const drawerId =
          freeDrawer?.id ??
          ((
            await request(app.getHttpServer())
              .post("/api/v1/cash/drawers")
              .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
              .send({
                branchId: liveMainBranchId,
                code: `SP-${runSuffix.slice(-6).toUpperCase()}`,
                name: "Shop Profile Test Drawer",
              })
              .expect(201)
          ).body.id as string);

        openedTempSessionId = (
          await request(app.getHttpServer())
            .post("/api/v1/cashier-sessions/open")
            .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
            .set("Idempotency-Key", uuidv7())
            .send({
              branchId: liveMainBranchId,
              cashDrawerId: drawerId,
              openingFloatAmount: "0",
            })
            .expect(201)
        ).body.id as string;
      }

      const checkoutRes = await request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .set("Idempotency-Key", uuidv7())
        .send({
          branchId: liveMainBranchId,
          customerId: walkInCustomer.id,
          channel: "POS",
          items: [
            {
              productId: cableProduct.id,
              unitId: cableProduct.baseUnitId,
              quantity: "1",
              actualUnitPrice: cableProduct.defaultSellingPrice,
            },
          ],
          payments: [
            {
              paymentMethod: "BANK_TRANSFER",
              amount: cableProduct.defaultSellingPrice,
              referenceNo: `KBZ-${runSuffix}`,
            },
          ],
        })
        .expect(201);

      if (openedTempSessionId) {
        await request(app.getHttpServer())
          .post(`/api/v1/cashier-sessions/${openedTempSessionId}/close`)
          .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
          .set("Idempotency-Key", uuidv7())
          .send({
            closeReason: "END_OF_DAY",
            actualClosingCash: "0",
          })
          .expect(200);
      }

      const receiptId = checkoutRes.body.payments[0]?.receiptId as string;
      expect(receiptId).toBeTruthy();

      const receiptRes = await request(app.getHttpServer())
        .get(`/api/v1/receipts/${receiptId}`)
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);

      expect(receiptRes.body).toMatchObject({
        id: receiptId,
        tenantNameSecondary: "ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် (Custom)",
        shopTagline: `Genuine Cables & Breakers ${runSuffix}`,
        shopPhone: "09250009911",
        shopAddress: "No. 88, Anawrahta Road, Yangon",
        kbzPayPhone: "09420001122",
        kbzPayName: "Duwun Star KBZ",
        wavePayPhone: "09790003344",
        wavePayName: "Duwun Star Wave",
        receiptHeaderNote: `Official Tax Invoice ${runSuffix}`,
        shopLogoUrl: VALID_TEST_PNG_DATA_URL,
        footerNote: `Exchange within 7 days with receipt ${runSuffix}`,
      });

      const allocatedInvoiceId = receiptRes.body.allocatedInvoices[0]?.invoiceId as string;
      expect(allocatedInvoiceId).toBeTruthy();

      const printDataRes = await request(app.getHttpServer())
        .get(`/api/v1/invoices/${allocatedInvoiceId}/print-data`)
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      expect(printDataRes.body.shopLogoUrl).toBe(VALID_TEST_PNG_DATA_URL);

      // Tenant B Owner gets 404 on Duwun Star's receipt ID and invoice print-data
      await request(app.getHttpServer())
        .get(`/api/v1/receipts/${receiptId}`)
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(404);
      await request(app.getHttpServer())
        .get(`/api/v1/invoices/${allocatedInvoiceId}/print-data`)
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(404);
    } finally {
      await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({
          name: liveBaseline.name,
          nameSecondary: liveBaseline.nameSecondary,
          timezone: liveBaseline.timezone,
          tagline: liveBaseline.tagline,
          phone: liveBaseline.phone,
          email: liveBaseline.email,
          address: liveBaseline.address,
          taxId: liveBaseline.taxId,
          facebookPage: liveBaseline.facebookPage,
          kbzPayPhone: liveBaseline.kbzPayPhone,
          kbzPayName: liveBaseline.kbzPayName,
          wavePayPhone: liveBaseline.wavePayPhone,
          wavePayName: liveBaseline.wavePayName,
          receiptHeaderNote: liveBaseline.receiptHeaderNote,
          receiptFooterNote: liveBaseline.receiptFooterNote,
          logoUrl: liveBaseline.logoUrl,
        })
        .expect(200);
    }
  });

  it("persists dynamic paymentMethods toggles & custom labels per tenant and blocks disabled methods at checkout", async () => {
    const defaultMethods = [
      { method: "CASH", enabled: true, label: "" },
      { method: "MMQR", enabled: true, label: "" },
      { method: "KPAY", enabled: true, label: "" },
      { method: "BANK_TRANSFER", enabled: true, label: "" },
      { method: "CARD", enabled: true, label: "" },
      { method: "CREDIT_NOTE", enabled: true, label: "" },
      { method: "OTHER", enabled: true, label: "" },
    ];

    try {
      // Disabling CASH is strictly rejected with 422 INVALID_SETTING_VALUE
      const disableCashRes = await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({
          paymentMethods: [{ method: "CASH", enabled: false, label: "" }],
        })
        .expect(422);
      expect(disableCashRes.body.code).toBe("INVALID_SETTING_VALUE");

      // Owner disables CARD & MMQR and customizes BANK_TRANSFER label
      const customLabel = `AYA Pay ${runSuffix}`;
      const patchRes = await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({
          paymentMethods: [
            { method: "CARD", enabled: false, label: "" },
            { method: "MMQR", enabled: false, label: "" },
            { method: "BANK_TRANSFER", enabled: true, label: customLabel },
          ],
        })
        .expect(200);

      const cardEntry = (
        patchRes.body.paymentMethods as Array<{ method: string; enabled: boolean; label: string }>
      ).find((m) => m.method === "CARD");
      const bankEntry = (
        patchRes.body.paymentMethods as Array<{ method: string; enabled: boolean; label: string }>
      ).find((m) => m.method === "BANK_TRANSFER");
      expect(cardEntry).toEqual({ method: "CARD", enabled: false, label: "" });
      expect(bankEntry).toEqual({ method: "BANK_TRANSFER", enabled: true, label: customLabel });

      // Cashier (without settings.read) sees updated paymentMethods via GET /api/v1/settings/shop-profile
      const cashierProfileRes = await request(app.getHttpServer())
        .get("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunCashierLiveToken}`)
        .expect(200);
      expect(cashierProfileRes.body.paymentMethods).toEqual(patchRes.body.paymentMethods);

      // Tenant B remains strictly isolated with all default paymentMethods enabled
      const tenantBRes = await request(app.getHttpServer())
        .get("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200);
      expect(tenantBRes.body.paymentMethods).toEqual(defaultMethods);

      // POS checkout with disabled CARD method is rejected with 422 PAYMENT_METHOD_DISABLED
      const branchesRes = await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      const liveMainBranchId = (branchesRes.body.data as Array<{ id: string }>)[0]!.id;

      const customersRes = await request(app.getHttpServer())
        .get("/api/v1/customers")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      const walkInCustomer = (
        customersRes.body.data as Array<{ id: string; isWalkIn: boolean }>
      ).find((c) => c.isWalkIn)!;

      const productsRes = await request(app.getHttpServer())
        .get("/api/v1/products?search=DW-CBL-25")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      const cableProduct = (
        productsRes.body.data as Array<{
          id: string;
          baseUnitId: string;
          defaultSellingPrice: string;
        }>
      )[0]!;

      const currentSessionRes = await request(app.getHttpServer())
        .get(`/api/v1/cashier-sessions/current?branchId=${liveMainBranchId}`)
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      let tempSessionId: string | null = null;
      if (!currentSessionRes.body.session) {
        const drawersRes = await request(app.getHttpServer())
          .get(`/api/v1/cash/drawers?branchId=${liveMainBranchId}`)
          .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
          .expect(200);
        const occupiedIds = new Set(
          (
            (currentSessionRes.body.openDrawerSessions as Array<{ cashDrawerId: string }>) ?? []
          ).map((s) => s.cashDrawerId),
        );
        const freeDrawer = (drawersRes.body as Array<{ id: string; isActive: boolean }>).find(
          (d) => d.isActive && !occupiedIds.has(d.id),
        );
        if (freeDrawer) {
          tempSessionId = (
            await request(app.getHttpServer())
              .post("/api/v1/cashier-sessions/open")
              .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
              .set("Idempotency-Key", uuidv7())
              .send({
                branchId: liveMainBranchId,
                cashDrawerId: freeDrawer.id,
                openingFloatAmount: "0",
              })
              .expect(201)
          ).body.id as string;
        }
      }

      const blockedCheckoutRes = await request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .set("Idempotency-Key", uuidv7())
        .send({
          branchId: liveMainBranchId,
          customerId: walkInCustomer.id,
          channel: "POS",
          items: [
            {
              productId: cableProduct.id,
              unitId: cableProduct.baseUnitId,
              quantity: "1",
              actualUnitPrice: cableProduct.defaultSellingPrice,
            },
          ],
          payments: [
            {
              paymentMethod: "CARD",
              amount: cableProduct.defaultSellingPrice,
            },
          ],
        })
        .expect(422);
      expect(blockedCheckoutRes.body.code).toBe("PAYMENT_METHOD_DISABLED");

      // Customer Portal & Customer Statement expose the tenant's custom paymentMethodLabel across RLS safely
      await request(app.getHttpServer())
        .post("/api/v1/stock-adjustments")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .set("Idempotency-Key", uuidv7())
        .send({
          branchId: liveMainBranchId,
          productId: cableProduct.id,
          reasonCode: "OPENING",
          quantityDelta: "1.0",
          unitCost: "1000.0000",
        })
        .expect(201);

      const portalCustPhone = `0998${String(Date.now()).slice(-7)}`;
      const portalCustRes = await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({
          code: `PC-${runSuffix.slice(-6).toUpperCase()}`,
          name: `Portal Label Tester ${runSuffix}`,
          phone: portalCustPhone,
        })
        .expect(201);
      const portalCustId = portalCustRes.body.id as string;

      await request(app.getHttpServer())
        .post(`/api/v1/customers/${portalCustId}/portal-access`)
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({ phone: portalCustPhone, passcode: "246810" })
        .expect(201);

      const allowedCheckoutRes = await request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .set("Idempotency-Key", uuidv7())
        .send({
          branchId: liveMainBranchId,
          customerId: portalCustId,
          channel: "POS",
          items: [
            {
              productId: cableProduct.id,
              unitId: cableProduct.baseUnitId,
              quantity: "1",
              actualUnitPrice: cableProduct.defaultSellingPrice,
            },
          ],
          payments: [
            {
              paymentMethod: "BANK_TRANSFER",
              amount: cableProduct.defaultSellingPrice,
              referenceNo: `AYA-${runSuffix}`,
            },
          ],
        })
        .expect(201);

      const portalInvoiceId = allowedCheckoutRes.body.invoice.id as string;
      const portalReceiptId = allowedCheckoutRes.body.payments[0]?.receiptId as string;

      const statementRes = await request(app.getHttpServer())
        .get(`/api/v1/customers/${portalCustId}/statement`)
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .expect(200);
      expect(
        (statementRes.body.entries as Array<{ description: string }>).some((e) =>
          e.description.includes(`Payment Received (${customLabel})`),
        ),
      ).toBe(true);

      const portalLoginRes = await request(app.getHttpServer())
        .post("/api/v1/auth/portal/login")
        .send({ tenantCode: "DUWUNSTAR", phone: portalCustPhone, passcode: "246810" })
        .expect(200);
      const portalToken = portalLoginRes.body.accessToken as string;

      const portalReceiptsRes = await request(app.getHttpServer())
        .get("/api/v1/portal/receipts")
        .set("Authorization", `Bearer ${portalToken}`)
        .expect(200);
      expect(portalReceiptsRes.body.data[0]).toMatchObject({
        id: portalReceiptId,
        paymentMethod: "BANK_TRANSFER",
        paymentMethodLabel: customLabel,
      });

      const portalReceiptDetailRes = await request(app.getHttpServer())
        .get(`/api/v1/portal/receipts/${portalReceiptId}`)
        .set("Authorization", `Bearer ${portalToken}`)
        .expect(200);
      expect(portalReceiptDetailRes.body.paymentMethodLabel).toBe(customLabel);

      const portalInvoiceDetailRes = await request(app.getHttpServer())
        .get(`/api/v1/portal/invoices/${portalInvoiceId}`)
        .set("Authorization", `Bearer ${portalToken}`)
        .expect(200);
      expect(portalInvoiceDetailRes.body.allocations[0]?.paymentMethodLabel).toBe(customLabel);

      if (tempSessionId) {
        await request(app.getHttpServer())
          .post(`/api/v1/cashier-sessions/${tempSessionId}/close`)
          .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
          .set("Idempotency-Key", uuidv7())
          .send({
            closeReason: "END_OF_DAY",
            actualClosingCash: "0",
          })
          .expect(200);
      }
    } finally {
      await request(app.getHttpServer())
        .patch("/api/v1/settings/shop-profile")
        .set("Authorization", `Bearer ${duwunOwnerLiveToken}`)
        .send({ paymentMethods: defaultMethods })
        .expect(200);
    }
  });

  it("updates GET/PATCH /api/v1/users/me/profile and revokes ONLY other device sessions on POST /api/v1/users/me/change-password", async () => {
    // 1. Update Cashier fullName & phone, verify via GET, and restore cleanly
    try {
      const updatedName = `Ko Min Htet Updated ${runSuffix}`;
      const updatedPhone = "09450009876";

      const patchProfileRes = await request(app.getHttpServer())
        .patch("/api/v1/users/me/profile")
        .set("Authorization", `Bearer ${duwunCashierLiveToken}`)
        .send({
          fullName: updatedName,
          phone: updatedPhone,
        })
        .expect(200);

      expect(patchProfileRes.body.email).toBe("cashier@duwun-star.local");
      expect(patchProfileRes.body.fullName).toBe(updatedName);
      expect(patchProfileRes.body.phone).toBe(updatedPhone);

      const getProfileRes = await request(app.getHttpServer())
        .get("/api/v1/users/me/profile")
        .set("Authorization", `Bearer ${duwunCashierLiveToken}`)
        .expect(200);
      expect(getProfileRes.body.fullName).toBe(updatedName);
      expect(getProfileRes.body.phone).toBe(updatedPhone);
    } finally {
      const restored = await request(app.getHttpServer())
        .patch("/api/v1/users/me/profile")
        .set("Authorization", `Bearer ${duwunCashierLiveToken}`)
        .send({
          fullName: originalCashierFullName,
          phone: originalCashierPhone,
        })
        .expect(200);
      expect(restored.body.fullName).toBe(originalCashierFullName);
      expect(restored.body.phone).toBe(originalCashierPhone);
    }

    // 2. Password validation & multi-session selective revocation
    const tempPassword = `NewSecurePass#${runSuffix}!`;
    let passwordChangedToTemp = false;

    try {
      // Open two independent cookie-backed browser sessions (Session A & Session B) for cashier@duwun-star.local
      const loginSessionA = await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: "DUWUNSTAR",
          email: "cashier@duwun-star.local",
          password: SEED_ADMIN_PASSWORD,
          surface: "staff",
        })
        .expect(200);
      const sessionAToken = loginSessionA.body.accessToken as string;
      const sessionACookies = extractSessionCookies(loginSessionA.headers["set-cookie"]);
      expect(sessionACookies.refreshCookie).not.toBe("");
      expect(sessionACookies.csrfCookie).not.toBe("");

      const loginSessionB = await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: "DUWUNSTAR",
          email: "cashier@duwun-star.local",
          password: SEED_ADMIN_PASSWORD,
          surface: "staff",
        })
        .expect(200);
      const sessionBToken = loginSessionB.body.accessToken as string;
      const sessionBCookies = extractSessionCookies(loginSessionB.headers["set-cookie"]);
      expect(sessionBCookies.refreshCookie).not.toBe("");
      expect(sessionBCookies.refreshCookie).not.toBe(sessionACookies.refreshCookie);

      // Rejects identical newPassword === currentPassword with 400
      const samePwdRes = await request(app.getHttpServer())
        .post("/api/v1/users/me/change-password")
        .set("Authorization", `Bearer ${sessionAToken}`)
        .send({
          currentPassword: SEED_ADMIN_PASSWORD,
          newPassword: SEED_ADMIN_PASSWORD,
        })
        .expect(400);
      expect(samePwdRes.body.code).toBe("PASSWORD_UNCHANGED");

      // Rejects weak/denylisted passwords with 422 WEAK_PASSWORD
      const weakPwdRes = await request(app.getHttpServer())
        .post("/api/v1/users/me/change-password")
        .set("Authorization", `Bearer ${sessionAToken}`)
        .send({
          currentPassword: SEED_ADMIN_PASSWORD,
          newPassword: "password1234",
        })
        .expect(422);
      expect(weakPwdRes.body.code).toBe("WEAK_PASSWORD");

      // Rejects wrong currentPassword with 401
      const wrongPwdRes = await request(app.getHttpServer())
        .post("/api/v1/users/me/change-password")
        .set("Authorization", `Bearer ${sessionAToken}`)
        .send({
          currentPassword: "WrongCurrentPassword#999!",
          newPassword: tempPassword,
        })
        .expect(401);
      expect(wrongPwdRes.body.code).toBe("INVALID_CURRENT_PASSWORD");

      // Change password from Session A (including Session A's refresh cookie so Session A is preserved)
      const changeRes = await request(app.getHttpServer())
        .post("/api/v1/users/me/change-password")
        .set("Authorization", `Bearer ${sessionAToken}`)
        .set("Cookie", [
          `staff_rt=${sessionACookies.refreshCookie}; csrf_token=${sessionACookies.csrfCookie}`,
        ])
        .send({
          currentPassword: SEED_ADMIN_PASSWORD,
          newPassword: tempPassword,
        })
        .expect(200);

      passwordChangedToTemp = true;
      expect(changeRes.body.success).toBe(true);
      expect(changeRes.body.revokedOtherSessionsCount).toBeGreaterThanOrEqual(1);

      // Session B's already-issued access token is IMMEDIATELY invalidated via tokenVersion + cache invalidation
      await request(app.getHttpServer())
        .get("/api/v1/users/me/profile")
        .set("Authorization", `Bearer ${sessionBToken}`)
        .expect(401);

      // Session A CAN still refresh cleanly via POST /api/v1/auth/refresh
      const refreshARes = await request(app.getHttpServer())
        .post("/api/v1/auth/refresh")
        .set("Origin", "http://localhost:3000")
        .set("x-csrf-token", sessionACookies.csrfCookie)
        .set("Cookie", [
          `staff_rt=${sessionACookies.refreshCookie}; csrf_token=${sessionACookies.csrfCookie}`,
        ])
        .send({})
        .expect(200);

      const rotatedAToken = refreshARes.body.accessToken as string;
      const rotatedACookies = extractSessionCookies(refreshARes.headers["set-cookie"]);
      expect(rotatedAToken).toBeTruthy();

      // Session B's refresh token was revoked -> fails with 401!
      await request(app.getHttpServer())
        .post("/api/v1/auth/refresh")
        .set("Origin", "http://localhost:3000")
        .set("x-csrf-token", sessionBCookies.csrfCookie)
        .set("Cookie", [
          `staff_rt=${sessionBCookies.refreshCookie}; csrf_token=${sessionBCookies.csrfCookie}`,
        ])
        .send({})
        .expect(401);

      // Restore original SEED_ADMIN_PASSWORD cleanly using rotated Session A
      const restorePwdRes = await request(app.getHttpServer())
        .post("/api/v1/users/me/change-password")
        .set("Authorization", `Bearer ${rotatedAToken}`)
        .set("Cookie", [
          `staff_rt=${rotatedACookies.refreshCookie}; csrf_token=${rotatedACookies.csrfCookie}`,
        ])
        .send({
          currentPassword: tempPassword,
          newPassword: SEED_ADMIN_PASSWORD,
        })
        .expect(200);
      expect(restorePwdRes.body.success).toBe(true);
      passwordChangedToTemp = false;

      // Confirm fresh login with original SEED_ADMIN_PASSWORD succeeds
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: "DUWUNSTAR",
          email: "cashier@duwun-star.local",
          password: SEED_ADMIN_PASSWORD,
          surface: "staff",
        })
        .expect(200);

      // 3. Optional Staff TOTP MFA + revoke-all-sessions on isolated Tenant B owner
      const mfaStatusBefore = await request(app.getHttpServer())
        .get("/api/v1/users/me/mfa")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200);
      expect(mfaStatusBefore.body).toEqual({ enabled: false, required: false });

      const enrollRes = await request(app.getHttpServer())
        .post("/api/v1/users/me/mfa/enroll")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({ currentPassword: "TenantPassword#2026!" })
        .expect(200);
      expect(enrollRes.body.secret).toMatch(/^[A-Z2-7]+$/);
      expect(enrollRes.body.otpauthUrl).toContain("otpauth://totp/");

      const enrollCode = generateTotpCode(enrollRes.body.secret as string);
      await request(app.getHttpServer())
        .post("/api/v1/users/me/mfa/confirm")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({ enrollmentToken: enrollRes.body.enrollmentToken, code: enrollCode })
        .expect(200);

      const tenantBRow = await platformPool.query<{ domain_code: string }>(
        "SELECT domain_code FROM platform.tenants WHERE id = $1",
        [tenantBId],
      );
      const tenantBDomain = tenantBRow.rows[0]!.domain_code;

      const missingMfaStaff = await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantBDomain,
          email: ownerBEmail,
          password: "TenantPassword#2026!",
          surface: "staff",
        })
        .expect(401);
      expect(missingMfaStaff.body.code).toBe("MFA_CODE_REQUIRED");

      // Replaying the enrollment confirmation code at login fails with 401 INVALID_MFA_CODE
      const replayEnrollCode = await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantBDomain,
          email: ownerBEmail,
          password: "TenantPassword#2026!",
          surface: "staff",
          mfaCode: enrollCode,
        })
        .expect(401);
      expect(replayEnrollCode.body.code).toBe("INVALID_MFA_CODE");

      // Disable MFA using a fresh counter step (resetting last_totp_counter or using next step +1)
      await platformPool.query(
        "UPDATE platform.users SET last_totp_counter = NULL WHERE email = $1",
        [ownerBEmail],
      );
      const disableCode = generateTotpCode(enrollRes.body.secret as string);
      await request(app.getHttpServer())
        .post("/api/v1/users/me/mfa/disable")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({ currentPassword: "TenantPassword#2026!", code: disableCode })
        .expect(200);

      // POST /api/v1/users/me/revoke-all-sessions immediately invalidates access & refresh tokens
      const revokeAllRes = await request(app.getHttpServer())
        .post("/api/v1/users/me/revoke-all-sessions")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200);
      expect(revokeAllRes.body.success).toBe(true);
      expect(revokeAllRes.body.revokedSessionsCount).toBeGreaterThanOrEqual(1);

      await request(app.getHttpServer())
        .get("/api/v1/users/me/profile")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(401);
    } finally {
      if (passwordChangedToTemp) {
        const restoredHash = await new PasswordHasherService().hashSecret(SEED_ADMIN_PASSWORD);
        await platformPool.query(
          "UPDATE platform.users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, token_version = token_version + 1 WHERE email = 'cashier@duwun-star.local'",
          [restoredHash],
        );
      }
    }
  });
});
