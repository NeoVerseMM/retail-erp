import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/app.setup.js";
import { generateTotpCode } from "../../src/common/infrastructure/security/totp-mfa.service.js";
import { resolveIntegrationTestDatabaseUrls } from "../test-env.js";

const { platformDatabaseUrl: PLATFORM_RUNTIME_DB_URL } = resolveIntegrationTestDatabaseUrls(
  "pre-pilot-p0-readiness.rls",
);

const SEED_ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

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

describe("Pre-Pilot P0 Readiness — MMK Scale Default, Subscription Sync & Fail-Closed Quotas, Staff/Owner Password Reset, & Aligned CSV Import Templates (Live RLS)", () => {
  let app: INestApplication;
  let platformPool: Pool;

  const runSuffix = `p0-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;
  let platformToken = "";

  // Isolated MMK pilot tenant
  let mmkTenantId = "";
  let mmkDomainCode = "";
  let mmkOwnerEmail = "";
  let mmkOwnerPassword = "OwnerInit#2026!";
  let mmkOwnerToken = "";
  let mmkOwnerMembershipId = "";
  let cashierRoleId = "";
  let tightPlanCode = "";

  // Isolated staff member inside MMK tenant
  let staffMembershipId = "";
  let staffEmail = "";
  let staffToken = "";
  let staffRefreshCookie = "";
  let staffCsrfCookie = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    platformPool = new Pool({ connectionString: PLATFORM_RUNTIME_DB_URL });

    await platformPool.query(
      "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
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

    // Create a tight 2-user / 1-branch plan for deterministic quota tests
    tightPlanCode = `pilot-tight-${runSuffix}`;
    await request(app.getHttpServer())
      .post("/api/v1/platform/plans")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        code: tightPlanCode,
        name: `Pilot Tight Plan ${runSuffix}`,
        monthlyPrice: "25000.00",
        maxBranches: 1,
        maxUsers: 2,
      })
      .expect(201);
  }, 60_000);

  afterAll(async () => {
    await platformPool?.end();
    await app?.close();
  });

  it("P0-1: defaults currencyScale to 0 for MMK and 2 for USD when omitted on tenant provisioning", async () => {
    mmkOwnerEmail = `p0-mmk-owner-${runSuffix}@example.local`;
    const mmkCreate = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p0-mmk-${runSuffix}`,
        name: `Myanmar Pilot Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: tightPlanCode,
        mainBranchName: "Main Shop",
        ownerEmail: mmkOwnerEmail,
        ownerFullName: "U pilot Owner",
        ownerPassword: mmkOwnerPassword,
      })
      .expect(201);

    expect(mmkCreate.body.defaultCurrency).toBe("MMK");
    expect(mmkCreate.body.currencyScale).toBe(0);
    mmkTenantId = mmkCreate.body.id as string;
    mmkDomainCode = mmkCreate.body.domainCode as string;

    const usdCreate = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p0-usd-${runSuffix}`,
        name: `USD Pilot Shop ${runSuffix}`,
        defaultCurrency: "USD",
        timezone: "Asia/Singapore",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Main Shop",
        ownerEmail: `p0-usd-owner-${runSuffix}@example.local`,
        ownerFullName: "USD Owner",
        ownerPassword: "UsdOwner#2026!",
      })
      .expect(201);

    expect(usdCreate.body.defaultCurrency).toBe("USD");
    expect(usdCreate.body.currencyScale).toBe(2);

    // Log in as MMK owner and confirm finance.currency setting mirrors scale 0
    const ownerLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: mmkDomainCode,
        email: mmkOwnerEmail,
        password: mmkOwnerPassword,
        surface: "staff",
      })
      .expect(200);
    mmkOwnerToken = ownerLogin.body.accessToken as string;

    const settingsRes = await request(app.getHttpServer())
      .get("/api/v1/settings")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .expect(200);
    expect(settingsRes.body.defaultCurrency).toBe("MMK");
    expect(settingsRes.body.currencyScale).toBe(0);

    const rolesRes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .expect(200);
    const cashierRole = (rolesRes.body as Array<{ id: string; name: string }>).find(
      (r) => r.name === "Cashier",
    );
    expect(cashierRole).toBeDefined();
    cashierRoleId = cashierRole!.id;

    const usersRes = await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .expect(200);
    mmkOwnerMembershipId = (usersRes.body.data as Array<{ membershipId: string }>)[0]!.membershipId;
  });

  it("P0-2: enforces maxUsers on inviteUser and suspended member reactivation, and syncs tenant SUSPENDED status on subscription suspension", async () => {
    // Tenant is on tightPlanCode (maxUsers = 2, currently 1 owner).
    // Invite 1 staff -> consumes seat 2 (1 active + 1 pending invitation == 2)
    await request(app.getHttpServer())
      .post("/api/v1/users/invitations")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({
        email: `p0-inv1-${runSuffix}@example.local`,
        isOwner: false,
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(202);

    // Second invite must be blocked by PLAN_USER_LIMIT_REACHED
    const blockedInvite = await request(app.getHttpServer())
      .post("/api/v1/users/invitations")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({
        email: `p0-inv2-${runSuffix}@example.local`,
        isOwner: false,
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(422);
    expect(blockedInvite.body.code).toBe("PLAN_USER_LIMIT_REACHED");

    // Direct addUser for 2nd active member succeeds (owner + cashier = 2)
    staffEmail = `p0-cashier-${runSuffix}@example.local`;
    const addStaffRes = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({
        email: staffEmail,
        fullName: "Pilot Cashier One",
        password: "CashierInit#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(201);
    staffMembershipId = addStaffRes.body.membershipId as string;

    // Suspend cashier, add replacement (now 2 active: owner + replacement), then try reactivating suspended cashier -> blocked!
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${staffMembershipId}`)
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({ status: "SUSPENDED" })
      .expect(200);

    const replacementRes = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({
        email: `p0-cashier-rep-${runSuffix}@example.local`,
        fullName: "Pilot Cashier Replacement",
        password: "CashierRep#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(201);
    const replacementMembershipId = replacementRes.body.membershipId as string;

    const reactivateBlocked = await request(app.getHttpServer())
      .patch(`/api/v1/users/${staffMembershipId}`)
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({ status: "ACTIVE" })
      .expect(422);
    expect(reactivateBlocked.body.code).toBe("PLAN_USER_LIMIT_REACHED");

    // Suspend replacement and reactivate original cashier so we can test P0-3 password reset next
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${replacementMembershipId}`)
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({ status: "SUSPENDED" })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${staffMembershipId}`)
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({ status: "ACTIVE" })
      .expect(200);

    // Suspending the subscription via PUT /platform/tenants/:id/subscription must sync tenant.status -> SUSPENDED and block owner JWT immediately
    await request(app.getHttpServer())
      .put(`/api/v1/platform/tenants/${mmkTenantId}/subscription`)
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ planCode: tightPlanCode, status: "SUSPENDED" })
      .expect(200);

    const tenantAfterSuspend = await request(app.getHttpServer())
      .get(`/api/v1/platform/tenants/${mmkTenantId}`)
      .set("Authorization", `Bearer ${platformToken}`)
      .expect(200);
    expect(tenantAfterSuspend.body.status).toBe("SUSPENDED");

    await request(app.getHttpServer())
      .get("/api/v1/settings")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .expect(403);

    // Reactivate subscription -> tenant.status syncs back to ACTIVE
    await request(app.getHttpServer())
      .put(`/api/v1/platform/tenants/${mmkTenantId}/subscription`)
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ planCode: tightPlanCode, status: "ACTIVE" })
      .expect(200);

    const tenantAfterReactivate = await request(app.getHttpServer())
      .get(`/api/v1/platform/tenants/${mmkTenantId}`)
      .set("Authorization", `Bearer ${platformToken}`)
      .expect(200);
    expect(tenantAfterReactivate.body.status).toBe("ACTIVE");

    // Re-login owner (previous refresh tokens were revoked during suspension)
    const ownerRelogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: mmkDomainCode,
        email: mmkOwnerEmail,
        password: mmkOwnerPassword,
        surface: "staff",
      })
      .expect(200);
    mmkOwnerToken = ownerRelogin.body.accessToken as string;
  });

  it("P0-3: allows Owner staff password reset with session revocation + blocks self/escalation, and allows Super-Admin owner password recovery", async () => {
    // Cashier logs in so they hold an active refresh session
    const cashierLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: mmkDomainCode,
        email: staffEmail,
        password: "CashierInit#2026!",
        surface: "staff",
      })
      .expect(200);
    staffToken = cashierLogin.body.accessToken as string;
    const setCookie = cashierLogin.headers["set-cookie"] as string[] | undefined;
    staffRefreshCookie =
      extractCookieValue(setCookie, "staff_rt") || extractCookieValue(setCookie, "__Host-staff_rt");
    staffCsrfCookie =
      extractCookieValue(setCookie, "csrf_token") ||
      extractCookieValue(setCookie, "__Host-csrf_token");

    // Owner cannot self-reset via admin endpoint
    const selfReset = await request(app.getHttpServer())
      .put(`/api/v1/users/${mmkOwnerMembershipId}/password`)
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({ newPassword: "SelfResetAttempt#2026!" })
      .expect(422);
    expect(selfReset.body.code).toBe("CANNOT_RESET_OWN_PASSWORD");

    // Cashier (lacking users.write) cannot reset owner password
    await request(app.getHttpServer())
      .put(`/api/v1/users/${mmkOwnerMembershipId}/password`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ newPassword: "EscalationAttempt#2026!" })
      .expect(403);

    // Owner resets cashier password -> revokes active sessions
    const resetRes = await request(app.getHttpServer())
      .put(`/api/v1/users/${staffMembershipId}/password`)
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .send({ newPassword: "CashierRecovered#2026!" })
      .expect(200);
    expect(resetRes.body.success).toBe(true);
    expect(resetRes.body.membershipId).toBe(staffMembershipId);
    expect(resetRes.body.revokedSessionsCount).toBeGreaterThanOrEqual(1);

    // Cashier's old access token and old refresh token are immediately invalid
    await request(app.getHttpServer())
      .get("/api/v1/users/me/profile")
      .set("Authorization", `Bearer ${staffToken}`)
      .expect(401);

    if (staffRefreshCookie && staffCsrfCookie) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/refresh")
        .set("Cookie", [`staff_rt=${staffRefreshCookie}`, `csrf_token=${staffCsrfCookie}`])
        .set("X-CSRF-Token", staffCsrfCookie)
        .expect(401);
    }

    // Old password fails; new password logs in cleanly
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: mmkDomainCode,
        email: staffEmail,
        password: "CashierInit#2026!",
        surface: "staff",
      })
      .expect(401);

    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: mmkDomainCode,
        email: staffEmail,
        password: "CashierRecovered#2026!",
        surface: "staff",
      })
      .expect(200);

    // Platform Super-Admin recovers the tenant owner's password
    const ownerResetRes = await request(app.getHttpServer())
      .put(`/api/v1/platform/tenants/${mmkTenantId}/owner-password`)
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        newPassword: "OwnerRecovered#2026!",
        reason: "Verified owner phone identity for lockout recovery",
      })
      .expect(200);
    expect(ownerResetRes.body.success).toBe(true);
    expect(ownerResetRes.body.tenantId).toBe(mmkTenantId);
    expect(ownerResetRes.body.revokedSessionsCount).toBeGreaterThanOrEqual(1);

    // Owner's old token is immediately revoked and new password works
    await request(app.getHttpServer())
      .get("/api/v1/settings")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .expect(401);

    mmkOwnerPassword = "OwnerRecovered#2026!";
    const newOwnerLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: mmkDomainCode,
        email: mmkOwnerEmail,
        password: mmkOwnerPassword,
        surface: "staff",
      })
      .expect(200);
    mmkOwnerToken = newOwnerLogin.body.accessToken as string;
  });

  it("P0-4: previews aligned OPENING_STOCK and HISTORICAL_INVOICES sample CSV templates with zero validation errors", async () => {
    // Seed a customer + product via aligned CUSTOMERS & PRODUCTS CSV templates first
    const customersCsv =
      "\uFEFFcode,name,name_secondary,phone,email,address,credit_limit\r\n" +
      "CUST-001,U Kyaw Min Electrical,ဦးကျော်မင်း လျှပ်စစ်ပစ္စည်း,09250001122,kyawmin@example.com,Yangon,500000\r\n";

    const custPreview = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .field("importType", "CUSTOMERS")
      .attach("file", Buffer.from(customersCsv, "utf8"), {
        filename: "customers-template.csv",
        contentType: "text/csv",
      })
      .expect(201);
    expect(custPreview.body.errorSummary).toEqual([]);
    expect(custPreview.body.validRows).toBe(1);

    await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .set("Idempotency-Key", `p0-cust-commit-${runSuffix}`)
      .send({ batchId: custPreview.body.id })
      .expect(200);

    const productsCsv =
      "\uFEFFsku,name,name_secondary,barcode,base_unit_code,category_name,brand_name,default_selling_price,tax_rate,is_tax_exempt,reorder_level\r\n" +
      "LED-9W-DL,LED Bulb 9W Daylight,LED မီးသီး 9W,8850000000011,PCS,,,3500,0,true,20\r\n";

    const prodPreview = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .field("importType", "PRODUCTS")
      .attach("file", Buffer.from(productsCsv, "utf8"), {
        filename: "products-template.csv",
        contentType: "text/csv",
      })
      .expect(201);
    expect(prodPreview.body.errorSummary).toEqual([]);
    expect(prodPreview.body.validRows).toBe(1);

    await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .set("Idempotency-Key", `p0-prod-commit-${runSuffix}`)
      .send({ batchId: prodPreview.body.id })
      .expect(200);

    // Preview OPENING_STOCK using canonical `quantity` column (not old broken `quantity_on_hand`)
    const openingStockCsv =
      "\uFEFFbranch_code,sku,quantity,unit_cost\r\nMAIN,LED-9W-DL,50,2600\r\n";
    const stockPreview = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .field("importType", "OPENING_STOCK")
      .attach("file", Buffer.from(openingStockCsv, "utf8"), {
        filename: "opening-stock-template.csv",
        contentType: "text/csv",
      })
      .expect(201);
    expect(stockPreview.body.errorSummary).toEqual([]);
    expect(stockPreview.body.validRows).toBe(1);

    // Preview HISTORICAL_INVOICES using canonical `unit_code`, `quantity`, `unit_price` columns
    const histInvCsv =
      "\uFEFForiginal_invoice_number,branch_code,customer_code,customer_phone,issued_at,due_at,sku,description,unit_code,quantity,unit_price,paid_total,tax_rate,notes\r\n" +
      "PAPER-2025-001,MAIN,CUST-001,09250001122,2026-01-15,2026-02-15,,Legacy Copper Coil,PCS,2,50000,40000,0,Carried forward\r\n";
    const histPreview = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${mmkOwnerToken}`)
      .field("importType", "HISTORICAL_INVOICES")
      .attach("file", Buffer.from(histInvCsv, "utf8"), {
        filename: "historical-invoices-template.csv",
        contentType: "text/csv",
      })
      .expect(201);
    expect(histPreview.body.errorSummary).toEqual([]);
    expect(histPreview.body.validRows).toBe(1);
  });
});
