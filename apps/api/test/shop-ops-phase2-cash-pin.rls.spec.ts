import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { compareDecimal } from "@retail-erp/shared-utils";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";
import { computeSalesReturnItemsHash } from "../src/modules/invoices/domain/sales-return-calculator.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

// Never allow integration tests to execute under a BYPASSRLS or table-owner role.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

const PLATFORM_RUNTIME_DB_URL = process.env["PLATFORM_DATABASE_URL"];
const RUNTIME_DB_URL = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
if (!PLATFORM_RUNTIME_DB_URL || !RUNTIME_DB_URL) {
  throw new Error(
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run Phase 2A RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

function extractCookieValue(setCookieHeader: unknown, name: string): string {
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [];
  for (const raw of cookies) {
    if (typeof raw !== "string") continue;
    const firstPart = raw.split(";")[0] ?? "";
    const eqIndex = firstPart.indexOf("=");
    if (eqIndex > 0 && firstPart.slice(0, eqIndex).trim() === name) {
      return decodeURIComponent(firstPart.slice(eqIndex + 1));
    }
  }
  return "";
}

describe("Phase 2A — Cashier Sessions, Cash Float, POS PIN Terminals, Approvals & RLS", () => {
  let app: INestApplication;
  let pgPool: Pool;
  let platformPool: Pool;
  const runSuffix = `p2a-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let platformToken = "";
  let tenantAId = "";
  let tenantADomainCode = "";
  let tenantBId = "";
  let tenantBDomainCode = "";

  let ownerAToken = "";
  let ownerAMembershipId = "";
  let ownerBToken = "";
  let managerAToken = "";
  let managerAMembershipId = "";
  let cashierAToken = "";
  let cashierAMembershipId = "";
  let cashierB2Email = "";
  let cashierB2MembershipId = "";
  let cashierB2Token = "";
  let lockoutCashierMembershipId = "";

  let branchA1Id = "";
  let pcsUnitId = "";
  let wireProductId = "";
  let walkInCustomerAId = "";
  let creditCustomerAId = "";
  let supplierAId = "";
  let expenseCategoryId = "";

  let drawer1Id = "";
  let terminal1Id = "";
  let terminal1DeviceToken = "";
  let ownerPinToken = "";
  let cashier1PinToken = "";

  let session1Id = "";
  let mmqrKpayInvoiceId = "";
  let mmqrKpayPaymentId = "";
  let voidTargetInvoiceId = "";
  let returnTargetInvoiceId = "";
  let returnTargetItemId = "";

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
    platformToken = platformLogin.body.accessToken as string;

    const ownerAEmail = `p2a-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `p2a-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p2a-alpha-${runSuffix}`,
        name: `Alpha P2A Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha Main Counter",
        ownerEmail: ownerAEmail,
        ownerFullName: "Alpha Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createARes.body.id as string;
    tenantADomainCode = createARes.body.domainCode as string;

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p2a-beta-${runSuffix}`,
        name: `Beta P2A Shop ${runSuffix}`,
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
    tenantBId = createBRes.body.id as string;
    tenantBDomainCode = createBRes.body.domainCode as string;

    const loginARes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerAToken = loginARes.body.accessToken as string;
    ownerAMembershipId = loginARes.body.memberships[0].membershipId as string;

    const loginBRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: ownerBEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerBToken = loginBRes.body.accessToken as string;

    const branchesARes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    branchA1Id = branchesARes.body.data[0].id as string;

    const rolesRes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const roles = rolesRes.body as Array<{ id: string; name: string }>;
    const managerRoleId = roles.find((r) => r.name === "Manager")!.id;
    const cashierRoleId = roles.find((r) => r.name === "Cashier")!.id;

    const managerEmail = `p2a-mgr-${runSuffix}@example.local`;
    const cashierEmail = `p2a-cash1-${runSuffix}@example.local`;
    cashierB2Email = `p2a-cash2-${runSuffix}@example.local`;
    const lockoutEmail = `p2a-lock-${runSuffix}@example.local`;

    const mgrRes = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: managerEmail,
        fullName: "Shop Manager",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: null }],
      })
      .expect(201);
    managerAMembershipId = mgrRes.body.membershipId as string;

    const cash1Res = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: cashierEmail,
        fullName: "Senior Cashier",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(201);
    cashierAMembershipId = cash1Res.body.membershipId as string;

    const cash2Res = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: cashierB2Email,
        fullName: "Handover Cashier",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(201);
    cashierB2MembershipId = cash2Res.body.membershipId as string;

    const lockUserRes = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: lockoutEmail,
        fullName: "Lockout Cashier",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(201);
    lockoutCashierMembershipId = lockUserRes.body.membershipId as string;

    managerAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: managerEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    cashierAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: cashierEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    cashierB2Token = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: cashierB2Email,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    const unitsRes = await request(app.getHttpServer())
      .get("/api/v1/units")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    pcsUnitId = (unitsRes.body as Array<{ id: string; code: string }>).find(
      (u) => u.code === "PCS",
    )!.id;

    wireProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: `SW-${runSuffix}`,
          name: "Schneider Wall Switch 2-Gang",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "5000.00",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: wireProductId,
        reasonCode: "OPENING",
        quantityDelta: "100.0",
        unitCost: "3000.0000",
      })
      .expect(201);

    const custList = await request(app.getHttpServer())
      .get("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    walkInCustomerAId = (custList.body.data as Array<{ id: string; isWalkIn: boolean }>).find(
      (c) => c.isWalkIn,
    )!.id;

    creditCustomerAId = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: `C-${runSuffix}`,
          name: "U Ba Contractor",
          phone: `0977${Math.floor(1000000 + Math.random() * 8999999)}`,
          creditLimit: "500000.00",
        })
        .expect(201)
    ).body.id as string;

    supplierAId = (
      await request(app.getHttpServer())
        .post("/api/v1/suppliers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: `SUP-${runSuffix}`,
          name: "Yangon Cable Mfg",
          paymentTermsDays: 30,
        })
        .expect(201)
    ).body.id as string;

    expenseCategoryId = (
      await request(app.getHttpServer())
        .post("/api/v1/expense-categories")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ name: `Utility ${runSuffix}`, isActive: true })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await platformPool
      ?.query(
        "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
      )
      .catch(() => undefined);
    await platformPool?.end();
    await pgPool.end();
    await app.close();
  });

  it("1. Configures cash drawers with simple default opening float (no denomination routes)", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/cash/denominations")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(404);

    // Negative or fractional MMK defaultOpeningFloat rejected
    await request(app.getHttpServer())
      .post("/api/v1/cash/drawers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        code: "BAD-FLOAT",
        name: "Invalid Float Drawer",
        defaultOpeningFloat: "50000.5",
      })
      .expect(422);

    const drawerRes = await request(app.getHttpServer())
      .post("/api/v1/cash/drawers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        code: "COUNTER-1",
        name: "Front Counter Drawer #1",
        defaultOpeningFloat: "50000",
      })
      .expect(201);
    drawer1Id = drawerRes.body.id as string;
    expect(drawerRes.body.code).toBe("COUNTER-1");
    expect(drawerRes.body.defaultOpeningFloat).toBe("50000.00");

    const updatedDrawer = await request(app.getHttpServer())
      .patch(`/api/v1/cash/drawers/${drawer1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Front Counter Main Drawer", defaultOpeningFloat: "0" })
      .expect(200);
    expect(updatedDrawer.body.name).toBe("Front Counter Main Drawer");
    expect(updatedDrawer.body.defaultOpeningFloat).toBe("0.00");

    // Cashier lacks cash.settings.manage -> 403
    await request(app.getHttpServer())
      .post("/api/v1/cash/drawers")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({ branchId: branchA1Id, code: "COUNTER-2", name: "Denied" })
      .expect(403);
  });

  it("2. Registers POS terminal, enforces PIN strength/lockout/refresh & POS_PIN permission intersection", async () => {
    const regRes = await request(app.getHttpServer())
      .post("/api/v1/pos/terminals")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Counter Tablet #1",
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
      })
      .expect(201);
    terminal1Id = regRes.body.terminal.id as string;
    terminal1DeviceToken = regRes.body.deviceToken as string;
    expect(terminal1DeviceToken.length).toBeGreaterThanOrEqual(16);
    expect(regRes.body.domainCode).toBe(tenantADomainCode);

    // Register a second terminal later for revocation test
    const regRevokeRes = await request(app.getHttpServer())
      .post("/api/v1/pos/terminals")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Temp Tablet To Revoke",
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
      })
      .expect(201);
    const revokeTerminalId = regRevokeRes.body.terminal.id as string;
    const revokeDeviceToken = regRevokeRes.body.deviceToken as string;

    // 4-digit, weak, and sequential PINs rejected (4829, 123456, 111111)
    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "4829" })
      .expect(400);

    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "123456" })
      .expect(422);

    await request(app.getHttpServer())
      .put(`/api/v1/users/${lockoutCashierMembershipId}/pos-pin`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ pin: "111111" })
      .expect(422);

    // Valid 6-digit PINs set: self-service + admin reset
    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ currentPassword: "TenantPassword#2026!", pin: "258014" })
      .expect(200);

    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "369025" })
      .expect(200);

    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "482910" })
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/v1/users/${cashierB2MembershipId}/pos-pin`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ pin: "591738" })
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/v1/users/${lockoutCashierMembershipId}/pos-pin`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ pin: "739104" })
      .expect(200);

    // Pin roster requires valid deviceToken (in body or HttpOnly cookie)
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-roster")
      .send({
        domainCode: tenantADomainCode,
        terminalId: terminal1Id,
      })
      .expect(401);

    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-roster")
      .send({
        domainCode: tenantADomainCode,
        terminalId: terminal1Id,
        deviceToken: "invalid-device-token-value-12345",
      })
      .expect(401);

    const rosterRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-roster")
      .send({
        domainCode: tenantADomainCode,
        terminalId: terminal1Id,
        deviceToken: terminal1DeviceToken,
      })
      .expect(200);
    expect(rosterRes.body.length).toBeGreaterThanOrEqual(5);

    const posDtCookie =
      extractCookieValue(rosterRes.headers["set-cookie"], "pos_dt") ||
      extractCookieValue(rosterRes.headers["set-cookie"], "__Host-pos_dt");
    expect(posDtCookie).toBe(terminal1DeviceToken);

    // Subsequent pin-roster & pin-login succeed using only the HttpOnly pos_dt cookie
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-roster")
      .set("Cookie", [`pos_dt=${posDtCookie}`])
      .send({
        domainCode: tenantADomainCode,
        terminalId: terminal1Id,
      })
      .expect(200);

    // 5 failed attempts lock out on 6th try (423)
    for (let i = 0; i < 5; i += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/pin-login")
        .set("Cookie", [`pos_dt=${posDtCookie}`])
        .send({
          domainCode: tenantADomainCode,
          terminalId: terminal1Id,
          membershipId: lockoutCashierMembershipId,
          pin: "999911",
        })
        .expect(401);
    }
    const lockRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-login")
      .set("Cookie", [`pos_dt=${posDtCookie}`])
      .send({
        domainCode: tenantADomainCode,
        terminalId: terminal1Id,
        membershipId: lockoutCashierMembershipId,
        pin: "739104",
      })
      .expect(423);
    expect(lockRes.body.code).toBe("ACCOUNT_LOCKED");

    // Admin reset unlocks lockout user
    await request(app.getHttpServer())
      .put(`/api/v1/users/${lockoutCashierMembershipId}/pos-pin`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ pin: "739205" })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-login")
      .send({
        domainCode: tenantADomainCode,
        terminalId: terminal1Id,
        deviceToken: terminal1DeviceToken,
        membershipId: lockoutCashierMembershipId,
        pin: "739205",
      })
      .expect(200);

    // terminal-unbind clears pos_dt cookie
    const unbindRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/terminal-unbind")
      .expect(200);
    expect(unbindRes.body.success).toBe(true);

    // Owner logs in via PIN -> POS_PIN session intersection strips Owner-only backoffice permissions!
    const ownerPinRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-login")
      .send({
        domainCode: tenantADomainCode,
        terminalId: terminal1Id,
        deviceToken: terminal1DeviceToken,
        membershipId: ownerAMembershipId,
        pin: "258014",
      })
      .expect(200);
    ownerPinToken = ownerPinRes.body.accessToken as string;
    expect(ownerPinRes.body.sessionKind).toBe("POS_PIN");

    // Even Owner logged in via POS_PIN gets 403 on /roles and /reports/dashboard
    await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerPinToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/reports/dashboard?fromDate=2026-11-01&toDate=2026-11-30")
      .set("Authorization", `Bearer ${ownerPinToken}`)
      .expect(403);

    // Cashier PIN login & refresh preserves sessionKind: "POS_PIN"
    const cash1PinRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-login")
      .send({
        domainCode: tenantADomainCode,
        terminalId: terminal1Id,
        deviceToken: terminal1DeviceToken,
        membershipId: cashierAMembershipId,
        pin: "482910",
      })
      .expect(200);
    cashier1PinToken = cash1PinRes.body.accessToken as string;
    const cash1Cookies = cash1PinRes.headers["set-cookie"];
    const cash1Rt =
      extractCookieValue(cash1Cookies, "staff_rt") ||
      extractCookieValue(cash1Cookies, "__Host-staff_rt");
    const cash1Csrf =
      extractCookieValue(cash1Cookies, "csrf_token") ||
      extractCookieValue(cash1Cookies, "__Host-csrf_token");

    const refreshed = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("x-csrf-token", cash1Csrf)
      .set("Cookie", [`staff_rt=${cash1Rt}; csrf_token=${cash1Csrf}`])
      .send({})
      .expect(200);
    expect(refreshed.body.sessionKind).toBe("POS_PIN");
    cashier1PinToken = refreshed.body.accessToken as string;

    // Terminal revocation immediately invalidates active POS_PIN JWT (401 POS_TERMINAL_REVOKED)
    const tempPinRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/pin-login")
      .send({
        domainCode: tenantADomainCode,
        terminalId: revokeTerminalId,
        deviceToken: revokeDeviceToken,
        membershipId: cashierAMembershipId,
        pin: "482910",
      })
      .expect(200);
    const tempPinToken = tempPinRes.body.accessToken as string;

    // Owner on POS_PIN cannot revoke terminal; Owner on password session can
    await request(app.getHttpServer())
      .post(`/api/v1/pos/terminals/${revokeTerminalId}/revoke`)
      .set("Authorization", `Bearer ${ownerPinToken}`)
      .send({ reason: "Should be denied on POS_PIN" })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/pos/terminals/${revokeTerminalId}/revoke`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ reason: "Decommissioned tablet" })
      .expect(200);

    const revokedErr = await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${tempPinToken}`)
      .expect(401);
    expect(revokedErr.body.code).toBe("POS_TERMINAL_REVOKED");
  }, 15_000);

  it("3. Opens session, enforces single drawer, posts Cash/MMQR/KPAY sales, collections, expenses, supplier cash payments, drop & approvals", async () => {
    // Verify GET /api/v1/approvals/approvers returns Manager + Owner (with PIN & permission) and excludes Cashier + Tenant B staff
    const cashDropApproversRes = await request(app.getHttpServer())
      .get(`/api/v1/approvals/approvers?branchId=${branchA1Id}&action=CASH_DROP`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .expect(200);
    const cashDropApproverIds = (cashDropApproversRes.body as Array<{ membershipId: string }>).map(
      (a) => a.membershipId,
    );
    expect(cashDropApproverIds).toContain(managerAMembershipId);
    expect(cashDropApproverIds).toContain(ownerAMembershipId);
    expect(cashDropApproverIds).not.toContain(cashierAMembershipId);

    // Before session open, /cashier-sessions/current returns null session and null pendingHandover
    const currentBeforeOpen = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/current?branchId=${branchA1Id}&cashDrawerId=${drawer1Id}`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .expect(200);
    expect(currentBeforeOpen.body.session).toBeNull();
    expect(currentBeforeOpen.body.pendingHandover).toBeNull();

    // Negative or fractional MMK openingFloatAmount rejected
    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
        openingFloatAmount: "-5000",
      })
      .expect(400);

    // Open session 1 as Cashier 1 via POS_PIN: 60,000 MMK simple total
    const openRes = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
        openingFloatAmount: "60000",
        openingNote: "Morning shift start",
      })
      .expect(201);
    session1Id = openRes.body.id as string;
    expect(openRes.body.openingFloat).toBe("60000.00");
    expect(openRes.body.openingNote).toBe("Morning shift start");
    expect(openRes.body.status).toBe("OPEN");

    const currentWhileOpen = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/current?branchId=${branchA1Id}&cashDrawerId=${drawer1Id}`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .expect(200);
    expect(currentWhileOpen.body.session.id).toBe(session1Id);
    expect(currentWhileOpen.body.activeDrawerSession?.sessionId).toBe(session1Id);
    expect(currentWhileOpen.body.activeDrawerSession?.isCurrentUser).toBe(true);
    expect(currentWhileOpen.body.openDrawerSessions).toHaveLength(1);
    expect(currentWhileOpen.body.activeDrawerCount).toBeGreaterThanOrEqual(1);
    expect(currentWhileOpen.body.pendingHandover).toBeNull();

    // Another staff member (Cashier B2) querying current session sees open drawer occupancy upfront without leaking financial totals
    const otherStaffCurrent = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/current?branchId=${branchA1Id}&cashDrawerId=${drawer1Id}`)
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .expect(200);
    expect(otherStaffCurrent.body.session).toBeNull();
    expect(otherStaffCurrent.body.activeDrawerSession).toMatchObject({
      sessionId: session1Id,
      cashDrawerId: drawer1Id,
      isCurrentUser: false,
    });
    expect(otherStaffCurrent.body.activeDrawerSession.openingFloat).toBeUndefined();
    expect(otherStaffCurrent.body.openDrawerSessions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sessionId: session1Id,
          cashDrawerId: drawer1Id,
          isCurrentUser: false,
        }),
      ]),
    );
    expect(otherStaffCurrent.body.pendingHandover).toBeNull();
    expect(otherStaffCurrent.body.openingFloatSuggestion).toBeNull();

    // Cross-tenant RLS check: Tenant B never sees Tenant A's open drawer sessions
    const branchesBRes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    const branchB1Id = branchesBRes.body.data[0].id as string;
    const tenantBCurrent = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/current?branchId=${branchB1Id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBCurrent.body.openDrawerSessions).toEqual([]);
    expect(tenantBCurrent.body.activeDrawerSession).toBeNull();

    // Duplicate open session on same drawer rejected (409 DRAWER_SESSION_ALREADY_OPEN with cashier & session details)
    const dupOpenRes = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
        openingFloatAmount: "10000",
      })
      .expect(409);
    expect(dupOpenRes.body.code).toBe("DRAWER_SESSION_ALREADY_OPEN");
    expect(dupOpenRes.body.message).toContain(openRes.body.sessionNumber as string);

    // CASH_REFUND without open session as Cashier B2 fails 409 CASHIER_SESSION_REQUIRED later; prepare an invoice to test refund first
    // 1) CASH checkout by Cashier 1 -> 20,000 MMK -> CASH_SALE movement
    const cashSaleRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "4" }],
        payments: [{ paymentMethod: "CASH", amount: "20000" }],
      })
      .expect(201);
    voidTargetInvoiceId = cashSaleRes.body.invoice.id as string;

    // Also create a paid invoice on another flow for testing CASH_REFUND + SALE_VOID + return
    const retSaleRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "2" }],
        payments: [{ paymentMethod: "CASH", amount: "10000" }],
      })
      .expect(201);
    returnTargetInvoiceId = retSaleRes.body.invoice.id as string;
    returnTargetItemId = retSaleRes.body.invoice.items[0].id as string;

    // 2) MMQR + KPAY checkout by Cashier 1 -> 25,000 MMK (15,000 MMQR + 10,000 KPAY) -> NO cash movement
    const digitalSaleRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "5" }],
        payments: [
          { paymentMethod: "MMQR", amount: "15000", referenceNo: "MMQR-001" },
          { paymentMethod: "KPAY", amount: "10000", referenceNo: "KPAY-001" },
        ],
      })
      .expect(201);
    mmqrKpayInvoiceId = digitalSaleRes.body.invoice.id as string;
    mmqrKpayPaymentId = digitalSaleRes.body.payments[0].id as string;

    // 3) Unpaid credit sale + CASH customer collection by Cashier 1 -> CUSTOMER_COLLECTION (+15,000)
    const creditSaleRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "3" }],
        payments: [],
      })
      .expect(201);
    const creditInvId = creditSaleRes.body.invoice.id as string;

    const collectionRes = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: creditCustomerAId,
        paymentMethod: "CASH",
        amount: "15000",
        allocations: [{ invoiceId: creditInvId, amount: "15000" }],
      })
      .expect(201);
    const collectionPayId = collectionRes.body.id as string;

    // 4) CASH expense by Cashier 1 -> CASH_EXPENSE (-5,000)
    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: expenseCategoryId,
        paymentMethod: "CASH",
        amount: "5000",
        incurredAt: new Date().toISOString(),
        description: "Counter packing tape",
      })
      .expect(201);

    // 5) Supplier PO + CASH supplier payment: note Cashier lacks purchases.write -> create PO & receive as Owner, pay cash as Cashier (Wait: let's pay via Owner opening? No, Cashier needs to have session1 open! Since only Cashier 1 owns session1, let's check Cashier permissions: does Manager or Owner hold suppliers.payments.write & cash? Here test cashier1 doesn't hold suppliers.payments.write unless granted OR owner opens on another drawer. Better: test PO cash payment when Manager opens/receives OR grant Cashier custom role / check Manager on drawer2! Actually let's create PO & receive via Owner, and have Owner open drawer #2 OR create a second drawer for Owner cash supplier payment, OR check that session summary reflects SUPPLIER_PAYMENT!)
    const drawer2Res = await request(app.getHttpServer())
      .post("/api/v1/cash/drawers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ branchId: branchA1Id, code: "SAFE-DESK", name: "Backoffice Desk Drawer" })
      .expect(201);
    const drawer2Id = drawer2Res.body.id as string;

    const mgrSessionRes = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer2Id,
        openingFloatAmount: "100000",
      })
      .expect(201);
    const mgrSessionId = mgrSessionRes.body.id as string;

    const poRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({
        branchId: branchA1Id,
        supplierId: supplierAId,
        items: [{ productId: wireProductId, orderedQuantity: "10", unitCost: "3000.00" }],
      })
      .expect(201);
    const poId = poRes.body.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poId}/receive`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poId}/payments`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ paymentMethod: "CASH", amount: "12000" })
      .expect(201);

    const mgrSummary = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/${mgrSessionId}/summary`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    expect(compareDecimal(mgrSummary.body.expectedCash, "88000")).toBe(0); // 100,000 - 12,000 supplier cash payment
    expect(
      (mgrSummary.body.movements as Array<{ movementType: string }>).some(
        (m) => m.movementType === "SUPPLIER_PAYMENT",
      ),
    ).toBe(true);

    // 6) Manager PIN approval for CASH_DROP on session1 (15,000 MMK)
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/cash-movements`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ type: "CASH_DROP", amount: "15000", reason: "Safe drop without approval" })
      .expect(403);

    const dropApproval = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .send({
        action: "CASH_DROP",
        branchId: branchA1Id,
        binding: { cashierSessionId: session1Id, amount: "15000" },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Mid-day cash drop to safe",
      })
      .expect(201);
    const dropToken = dropApproval.body.approvalToken as string;

    // Binding mismatch rejected (wrong amount -> 403)
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/cash-movements`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        type: "CASH_DROP",
        amount: "16000",
        reason: "Tampered drop amount",
        approvalToken: dropToken,
      })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/cash-movements`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        type: "CASH_DROP",
        amount: "15000",
        reason: "Mid-day safe drop",
        approvalToken: dropToken,
      })
      .expect(201);

    // One-time reuse blocked (409)
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/cash-movements`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        type: "CASH_DROP",
        amount: "15000",
        reason: "Reuse same token",
        approvalToken: dropToken,
      })
      .expect(409);

    // 7) PAYMENT_REVERSAL with Manager PIN approval -> reverses CASH payment & posts CASH_PAYMENT_REVERSAL (-15,000)
    const revApproval = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .send({
        action: "PAYMENT_REVERSAL",
        branchId: branchA1Id,
        binding: { paymentId: collectionPayId },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Mistyped receipt reversal",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/payments/${collectionPayId}/reverse`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .set("X-Approval-Token", revApproval.body.approvalToken as string)
      .send({ reason: "Entered against wrong customer" })
      .expect(200);

    // 8) SALES_RETURN CASH_REFUND without open session blocked 409 CASHIER_SESSION_REQUIRED (use Cashier B2 with manager approval & no session)
    const returnItems = [{ invoiceItemId: returnTargetItemId, quantity: "1" }];
    const itemsHash = computeSalesReturnItemsHash(returnItems);

    const b2ReturnApproval = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .send({
        action: "SALES_RETURN",
        branchId: branchA1Id,
        binding: { invoiceId: returnTargetInvoiceId, itemsHash },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Cash return requires open drawer",
      })
      .expect(201);

    const noSessRefund = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .set("Idempotency-Key", randomUUID())
      .set("X-Approval-Token", b2ReturnApproval.body.approvalToken as string)
      .send({
        invoiceId: returnTargetInvoiceId,
        reason: "Damaged switch",
        settlementType: "CASH_REFUND",
        refundPaymentMethod: "CASH",
        items: returnItems,
      })
      .expect(409);
    expect(noSessRefund.body.code).toBe("CASHIER_SESSION_REQUIRED");

    // Cashier 1 (who HAS open session1) executes CASH_REFUND (-5,000) with Manager approval
    const c1ReturnApproval = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .send({
        action: "SALES_RETURN",
        branchId: branchA1Id,
        binding: { invoiceId: returnTargetInvoiceId, itemsHash },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Customer returned 1 switch",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .set("X-Approval-Token", c1ReturnApproval.body.approvalToken as string)
      .send({
        invoiceId: returnTargetInvoiceId,
        reason: "Defective switch refund",
        settlementType: "CASH_REFUND",
        refundPaymentMethod: "CASH",
        items: returnItems,
      })
      .expect(201);

    // 9) SALE_VOID approval flow (create an unpaid credit invoice so void is permitted)
    const unpaidSaleRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "1" }],
        payments: [],
      })
      .expect(201);
    const unpaidInvId = unpaidSaleRes.body.invoice.id as string;

    const voidApproval = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .send({
        action: "SALE_VOID",
        branchId: branchA1Id,
        binding: { invoiceId: unpaidInvId },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Wrong customer on unpaid invoice",
      })
      .expect(201);

    const voidedInv = await request(app.getHttpServer())
      .post(`/api/v1/invoices/${unpaidInvId}/void`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .set("X-Approval-Token", voidApproval.body.approvalToken as string)
      .send({ reason: "Customer cancelled order" })
      .expect(200);
    expect(voidedInv.body.status).toBe("VOIDED");

    // Verify session1 summary math:
    // Opening: 60,000
    // + CASH_SALE: 20,000 + 10,000 = 30,000
    // + CUSTOMER_COLLECTION: +15,000
    // - CASH_PAYMENT_REVERSAL: -15,000
    // - CASH_EXPENSE: -5,000
    // - CASH_DROP: -15,000
    // - CASH_REFUND: -5,000
    // Expected = 60,000 + 30,000 + 15,000 - 15,000 - 5,000 - 15,000 - 5,000 = 65,000.00!
    // MMQR (15,000) & KPAY (10,000) appear in paymentsByMethod separately and NOT in cash movements.
    const summary1 = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/${session1Id}/summary`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .expect(200);
    expect(compareDecimal(summary1.body.expectedCash, "65000")).toBe(0);
    const methodMap = new Map<string, string>(
      (summary1.body.paymentsByMethod as Array<{ paymentMethod: string; totalAmount: string }>).map(
        (m) => [m.paymentMethod, m.totalAmount],
      ),
    );
    expect(methodMap.get("MMQR")).toBe("15000.00");
    expect(methodMap.get("KPAY")).toBe("10000.00");

    // Verify manager's close of session 2 before moving on (expected 88,000; test designatedNextFloat > actual rejected)
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${mgrSessionId}/close`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        closeReason: "END_OF_DAY",
        actualClosingCash: "88000",
        designatedNextFloat: "90000",
      })
      .expect(422);

    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${mgrSessionId}/close`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        closeReason: "END_OF_DAY",
        actualClosingCash: "88000",
        designatedNextFloat: "35000",
        closingNote: "Keep 35,000 float for tomorrow",
      })
      .expect(200);

    // Carry-forward suggestion returns 35,000 designatedNextFloat (NEVER 88,000 actualClosingCash)
    const suggestRes = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/current?branchId=${branchA1Id}&cashDrawerId=${drawer2Id}`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    expect(suggestRes.body.openingFloatSuggestion).toMatchObject({
      source: "PREVIOUS_DESIGNATED_FLOAT",
      suggestedOpeningFloat: "35000",
    });

    // unused variables silence check
    expect(mmqrKpayInvoiceId).toBeTruthy();
    expect(mmqrKpayPaymentId).toBeTruthy();
    expect(voidTargetInvoiceId).toBeTruthy();
  }, 15_000);

  it("4. Enforces variance explanation, handover difference note, manager reject/correction, blocks self-review & RLS isolation", async () => {
    // 1) Closing session1 with variance (actual 64,000 vs expected 65,000 = -1,000) without varianceReason -> 422
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/close`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        closeReason: "HANDOVER",
        actualClosingCash: "64000",
      })
      .expect(422);

    const closed1 = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/close`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        closeReason: "HANDOVER",
        actualClosingCash: "64000",
        varianceReason: "Two 500 MMK notes torn and kept separately",
        closingNote: "Handover bag sealed",
      })
      .expect(200);
    expect(closed1.body.expectedClosingCash).toBe("65000.00");
    expect(closed1.body.actualClosingCash).toBe("64000.00");
    expect(closed1.body.cashVariance).toBe("-1000.00");
    expect(closed1.body.closingNote).toBe("Handover bag sealed");
    expect(closed1.body.handoverAcknowledgedByOutgoingAt).toBeTruthy();
    expect(closed1.body.status).toBe("CLOSED");

    // 2) Manager REJECTS without reason -> 422, with reason -> REJECTED preserving original expected/actual, then controlled correction -> CLOSED, then APPROVED -> REVIEWED
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/review`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ decision: "REJECTED", notes: "no" })
      .expect(422);

    const rejected1 = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/review`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ decision: "REJECTED", notes: "Recount shelf tray for missing 1,000 note" })
      .expect(200);
    expect(rejected1.body.status).toBe("REJECTED");
    expect(rejected1.body.reviewDecision).toBe("REJECTED");
    expect(rejected1.body.expectedClosingCash).toBe("65000.00");
    expect(rejected1.body.actualClosingCash).toBe("64000.00");

    // Re-rejecting already REJECTED session blocked -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/review`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ decision: "APPROVED", notes: "Cannot approve without correction" })
      .expect(409);

    // Controlled closing correction resets status to CLOSED for re-review
    const corrected1 = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/closing-corrections`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({
        actualClosingCash: "64000",
        reason: "Confirmed torn notes stay excluded",
      })
      .expect(200);
    expect(corrected1.body.status).toBe("CLOSED");
    expect(corrected1.body.reviewDecision).toBeNull();

    // Approve session1 after correction
    const reviewed1 = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/review`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ decision: "APPROVED", notes: "Verified variance note" })
      .expect(200);
    expect(reviewed1.body.status).toBe("REVIEWED");
    expect(reviewed1.body.reviewDecision).toBe("APPROVED");

    // 3) Incoming cashier sees blind pendingHandover via /cashier-sessions/current (no actualClosingCash leaked)
    const handoverCheckRes = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/current?branchId=${branchA1Id}&cashDrawerId=${drawer1Id}`)
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .expect(200);
    expect(handoverCheckRes.body.session).toBeNull();
    expect(handoverCheckRes.body.pendingHandover).toMatchObject({
      sessionId: session1Id,
      cashDrawerId: drawer1Id,
      cashierName: "Senior Cashier",
    });
    expect(handoverCheckRes.body.pendingHandover.actualClosingCash).toBeUndefined();

    // Next cashier opens drawer1 after HANDOVER: without handoverFromSessionId -> 409; different amount without note -> 422
    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
        openingFloatAmount: "60000",
      })
      .expect(409);

    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
        handoverFromSessionId: session1Id,
        openingFloatAmount: "60000",
      })
      .expect(422);

    const handoverOpen = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
        handoverFromSessionId: session1Id,
        handoverNote: "Owner removed 4,000 small change for petty bank deposit",
        openingFloatAmount: "60000",
      })
      .expect(201);
    const sessionB2Id = handoverOpen.body.id as string;
    expect(handoverOpen.body.openingFloat).toBe("60000.00");
    expect(handoverOpen.body.handoverExpectedAmount).toBe("64000.00");
    expect(handoverOpen.body.handoverDifference).toBe("-4000.00");
    expect(handoverOpen.body.handoverAcknowledgedByIncomingAt).toBeTruthy();

    // Self-review check on a manager-operated session
    const drawer3Res = await request(app.getHttpServer())
      .post("/api/v1/cash/drawers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ branchId: branchA1Id, code: "MGR-DESK", name: "Manager Desk Drawer" })
      .expect(201);
    const mgrSelfSess = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer3Res.body.id as string,
        openingFloatAmount: "10000",
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${mgrSelfSess.body.id}/close`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ closeReason: "END_OF_DAY", actualClosingCash: "10000" })
      .expect(200);
    const selfRevRes = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${mgrSelfSess.body.id}/review`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ notes: "Trying to self-approve" })
      .expect(403);
    expect(selfRevRes.body.code).toBe("SELF_REVIEW_NOT_ALLOWED");

    // Close Cashier B2's session cleanly (END_OF_DAY) -> Staff close requires Owner/Admin or Manager review (status = CLOSED)
    const b2CloseRes = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${sessionB2Id}/close`)
      .set("Authorization", `Bearer ${cashierB2Token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ closeReason: "END_OF_DAY", actualClosingCash: "60000" })
      .expect(200);
    expect(b2CloseRes.body.status).toBe("CLOSED");
    expect(b2CloseRes.body.reviewDecision).toBeNull();

    // Owner/Admin approves Staff (Cashier B2) session -> REVIEWED
    const b2ApprovedByOwner = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${sessionB2Id}/review`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ decision: "APPROVED", reviewNotes: "Owner verified evening cashier close" })
      .expect(200);
    expect(b2ApprovedByOwner.body.status).toBe("REVIEWED");
    expect(b2ApprovedByOwner.body.reviewDecision).toBe("APPROVED");

    // Owner/Admin opening & closing a drawer session auto-approves immediately (no separate Manager review needed)
    const ownerSelfSess = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer3Res.body.id as string,
        openingFloatAmount: "20000",
      })
      .expect(201);
    const ownerSelfClose = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${ownerSelfSess.body.id}/close`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ closeReason: "END_OF_DAY", actualClosingCash: "20000" })
      .expect(200);
    expect(ownerSelfClose.body.status).toBe("REVIEWED");
    expect(ownerSelfClose.body.reviewDecision).toBe("APPROVED");
    expect(ownerSelfClose.body.reviewedById).toBeTruthy();

    // If Owner/Admin records a closing correction (resetting to CLOSED), Owner/Admin is allowed to approve without SELF_REVIEW_NOT_ALLOWED
    const ownerCorrected = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${ownerSelfSess.body.id}/closing-corrections`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ actualClosingCash: "20000", reason: "Owner double-checked tray notes" })
      .expect(200);
    expect(ownerCorrected.body.status).toBe("CLOSED");
    const ownerReApproved = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${ownerSelfSess.body.id}/review`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ decision: "APPROVED" })
      .expect(200);
    expect(ownerReApproved.body.status).toBe("REVIEWED");

    // 4) Tenant B RLS API isolation
    await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/${session1Id}/summary`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);
    const bSessions = await request(app.getHttpServer())
      .get("/api/v1/cashier-sessions")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(bSessions.body.data).toHaveLength(0);
    const bTerminals = await request(app.getHttpServer())
      .get("/api/v1/pos/terminals")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(bTerminals.body).toHaveLength(0);

    // 5) Direct PostgreSQL RLS + immutability checks using retail_erp_app
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantBId],
      );
      const bMov = await client.query(
        `SELECT count(*)::int AS cnt FROM business.cash_movements WHERE tenant_id = $1::uuid`,
        [tenantAId],
      );
      expect(bMov.rows[0].cnt).toBe(0);
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
      );
      await expect(
        client.query(`UPDATE business.cash_movements SET amount = 1 WHERE tenant_id = $1::uuid`, [
          tenantAId,
        ]),
      ).rejects.toThrow();
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
      );
      await expect(
        client.query(`DELETE FROM business.cash_counts WHERE tenant_id = $1::uuid`, [tenantAId]),
      ).rejects.toThrow();
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    // 6) Audit log entries recorded for cash session lifecycle, terminal registration, and approvals
    const auditsRes = await request(app.getHttpServer())
      .get("/api/v1/audit-logs?limit=100")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const actions = new Set(
      (auditsRes.body.data as Array<{ action: string }>).map((a) => a.action),
    );
    expect(actions.has("POS_TERMINAL_REGISTERED")).toBe(true);
    expect(actions.has("POS_TERMINAL_REVOKED")).toBe(true);
    expect(actions.has("CASHIER_SESSION_OPENED")).toBe(true);
    expect(actions.has("CASHIER_SESSION_CLOSED")).toBe(true);
    expect(actions.has("CASHIER_SESSION_REVIEWED")).toBe(true);
    expect(actions.has("MANAGER_APPROVAL_CONSUMED")).toBe(true);
    expect(compareDecimal("1", "1")).toBe(0);
  }, 15_000);
});
