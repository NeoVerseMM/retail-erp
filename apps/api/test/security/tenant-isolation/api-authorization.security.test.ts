import request from "supertest";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bootIsolatedSecurityHttpApp,
  type IsolatedSecurityHttpHarness,
} from "./security-test-db.helper.js";

describe("Phase 3.4 — API Authorization, Audience Isolation & H-01 / H-02 / M-02 Regressions (Live HTTP + PG)", () => {
  let harness: IsolatedSecurityHttpHarness;
  let tenantAId = "";
  let tenantBId = "";
  let ownerAToken = "";
  let ownerBToken = "";
  let branchA1Id = "";
  let branchA2Id = "";
  let branchB1Id = "";
  let customerBId = "";
  let unitAId = "";
  let productAId = "";
  let multiBranchStaffToken = "";
  let invOnlyStaffToken = "";

  const ownerAPw = "OwnerA#2026!Authz";
  const ownerBPw = "OwnerB#2026!Authz";
  const staffPw = "Staff#2026!Authz";

  beforeAll(async () => {
    harness = await bootIsolatedSecurityHttpApp("authz");
    const server = harness.app.getHttpServer();

    // 1. Provision Tenant A & Tenant B
    const createA = await request(server)
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${harness.platformAccessToken}`)
      .send({
        slug: "sec-authz-a",
        domainCode: "SEC-AUTHZ-A",
        name: "Authz Shop A",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Branch A1",
        ownerEmail: "owner-a@sec-authz.local",
        ownerFullName: "Owner A",
        ownerPassword: ownerAPw,
      })
      .expect(201);
    tenantAId = createA.body.id as string;

    const createB = await request(server)
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${harness.platformAccessToken}`)
      .send({
        slug: "sec-authz-b",
        domainCode: "SEC-AUTHZ-B",
        name: "Authz Shop B",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Branch B1",
        ownerEmail: "owner-b@sec-authz.local",
        ownerFullName: "Owner B",
        ownerPassword: ownerBPw,
      })
      .expect(201);
    tenantBId = createB.body.id as string;

    // 2. Login Owner A & Owner B
    const loginA = await request(server)
      .post("/api/v1/auth/staff/login")
      .send({ email: "owner-a@sec-authz.local", password: ownerAPw, domainCode: "SEC-AUTHZ-A" })
      .expect(200);
    ownerAToken = loginA.body.accessToken as string;

    const loginB = await request(server)
      .post("/api/v1/auth/staff/login")
      .send({ email: "owner-b@sec-authz.local", password: ownerBPw, domainCode: "SEC-AUTHZ-B" })
      .expect(200);
    ownerBToken = loginB.body.accessToken as string;

    // 3. Get Branch A1, create Branch A2, get Branch B1, create Customer B1
    const branchesA = await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    branchA1Id = branchesA.body.data[0].id as string;

    const createA2 = await request(server)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ code: "A2", name: "Branch A2" })
      .expect(201);
    branchA2Id = createA2.body.id as string;

    const branchesB = await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    branchB1Id = branchesB.body.data[0].id as string;

    const custB = await request(server)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ name: "Tenant B Private Customer", phone: "+959777777771" })
      .expect(201);
    customerBId = custB.body.id as string;

    // 4. Create unit & product in Tenant A for stock adjustment test
    const unitA = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ code: "SECUNIT", name: "Security Unit", allowsDecimal: false })
      .expect(201);
    unitAId = unitA.body.id as string;

    const prodA = await request(server)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "SEC-SKU-1",
        name: "Security Test Product",
        baseUnitId: unitAId,
        defaultSellingPrice: "1000.00",
      })
      .expect(201);
    productAId = prodA.body.id as string;

    // 5. Create custom roles in Tenant A:
    //    - clerkRole: inventory.read + inventory.adjust (NO inventory.adjust.approve, NO expenses.write, NO reports.read, NO cash.*)
    //    - branchMgrRole: inventory.read + inventory.adjust + inventory.adjust.approve + expenses.write + reports.read + cash.closing.confirm + cash.session.review
    const clerkRole = await request(server)
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Restricted Inventory Clerk",
        maxDiscountPercent: "0.00",
        permissionCodes: ["inventory.read", "inventory.adjust"],
      })
      .expect(201);

    const mgrRole = await request(server)
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Single-Branch Manager",
        maxDiscountPercent: "10.00",
        permissionCodes: [
          "inventory.read",
          "inventory.adjust",
          "inventory.adjust.approve",
          "expenses.write",
          "reports.read",
          "cash.closing.confirm",
          "cash.session.review",
        ],
      })
      .expect(201);

    // 6. Create multi-branch user: Restricted Clerk on Branch A1 + Manager on Branch A2
    const createMulti = await request(server)
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: "multibranch@sec-authz.local",
        fullName: "Multi Branch User",
        password: staffPw,
        roleAssignments: [
          { roleId: clerkRole.body.id, branchId: branchA1Id },
          { roleId: mgrRole.body.id, branchId: branchA2Id },
        ],
      })
      .expect(201);
    expect(createMulti.body.membershipId ?? createMulti.body.userId).toBeTruthy();

    const loginMulti = await request(server)
      .post("/api/v1/auth/staff/login")
      .send({ email: "multibranch@sec-authz.local", password: staffPw, domainCode: "SEC-AUTHZ-A" })
      .expect(200);
    multiBranchStaffToken = loginMulti.body.accessToken as string;

    // 7. Create inventory-only user on Branch A1 (for SEC-3.4-M02 regression)
    await request(server)
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: "invonly@sec-authz.local",
        fullName: "Inventory Only Clerk",
        password: staffPw,
        roleAssignments: [{ roleId: clerkRole.body.id, branchId: branchA1Id }],
      })
      .expect(201);

    const loginInvOnly = await request(server)
      .post("/api/v1/auth/staff/login")
      .send({ email: "invonly@sec-authz.local", password: staffPw, domainCode: "SEC-AUTHZ-A" })
      .expect(200);
    invOnlyStaffToken = loginInvOnly.body.accessToken as string;
  });

  afterAll(async () => {
    await harness?.close();
  });

  it("1. Enforces strict cross-tenant HTTP isolation and audience isolation (Staff vs Platform vs Customer Portal)", async () => {
    const server = harness.app.getHttpServer();

    // Tenant A cannot read Tenant B's customer or branch
    await request(server)
      .get(`/api/v1/customers/${customerBId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(404);

    // Ordinary Tenant Staff JWT is strictly blocked from Platform Super-Admin endpoints (403)
    await request(server)
      .get("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(403);

    // Ordinary Tenant Staff JWT is blocked from Customer Portal endpoints (403)
    await request(server)
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(403);

    // Platform Super-Admin JWT is blocked from tenant-scoped Staff Business endpoints (403)
    await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${harness.platformAccessToken}`)
      .expect(403);

    // Tenant B can still read its own customer
    const ownB = await request(server)
      .get(`/api/v1/customers/${customerBId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(ownB.body.id).toBe(customerBId);
    expect(branchB1Id).toBeTruthy();
  });

  it("2. SEC-3.4-H02 regression: prevents Manager@BranchA2 + Clerk@BranchA1 from escalating privileges on Branch A1", async () => {
    const server = harness.app.getHttpServer();

    // 2A. Stock adjustment on Branch A1 MUST become PENDING_APPROVAL (NOT auto-APPROVED using Branch A2's inventory.adjust.approve!)
    const adjA1 = await request(server)
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${multiBranchStaffToken}`)
      .set("Idempotency-Key", `sec-adj-a1-${uuidv7()}`)
      .send({
        branchId: branchA1Id,
        productId: productAId,
        reasonCode: "OPENING",
        quantityDelta: "5",
        unitCost: "600",
        notes: "Cross-branch auto-approval test",
      })
      .expect(201);
    expect(adjA1.body.status).toBe("PENDING_APPROVAL");

    // Whereas on Branch A2 (where user holds Manager role), it auto-approves cleanly
    const adjA2 = await request(server)
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${multiBranchStaffToken}`)
      .set("Idempotency-Key", `sec-adj-a2-${uuidv7()}`)
      .send({
        branchId: branchA2Id,
        productId: productAId,
        reasonCode: "OPENING",
        quantityDelta: "5",
        unitCost: "600",
        notes: "Authorized manager branch adjustment",
      })
      .expect(201);
    expect(adjA2.body.status).toBe("APPROVED");

    // 2B. Viewing expenses on Branch A1 MUST return 403 BRANCH_ACCESS_DENIED (user only has expenses.write/reports.read on Branch A2)
    await request(server)
      .get(`/api/v1/expenses?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${multiBranchStaffToken}`)
      .expect(403);

    // Allowed on Branch A2
    await request(server)
      .get(`/api/v1/expenses?branchId=${branchA2Id}`)
      .set("Authorization", `Bearer ${multiBranchStaffToken}`)
      .expect(200);

    // 2C. Previewing daily closing on Branch A1 MUST return 403 BRANCH_ACCESS_DENIED
    await request(server)
      .get(`/api/v1/daily-closings/preview?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${multiBranchStaffToken}`)
      .expect(403);

    // Allowed on Branch A2
    await request(server)
      .get(`/api/v1/daily-closings/preview?branchId=${branchA2Id}`)
      .set("Authorization", `Bearer ${multiBranchStaffToken}`)
      .expect(200);
  });

  it("3. SEC-3.4-M02 regression: inventory-only clerk receives 403 on GET /cash/drawers and GET /cashier-sessions/current", async () => {
    const server = harness.app.getHttpServer();

    await request(server)
      .get(`/api/v1/cash/drawers?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${invOnlyStaffToken}`)
      .expect(403);

    await request(server)
      .get(`/api/v1/cashier-sessions/current?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${invOnlyStaffToken}`)
      .expect(403);

    // Owner (with cash permissions) succeeds cleanly
    await request(server)
      .get(`/api/v1/cash/drawers?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
  });

  it("4. SEC-3.4-H01 regression: suspending tenant database or tenant status immediately rejects warm cached Staff JWTs with 403", async () => {
    const server = harness.app.getHttpServer();

    // Warm Owner B's AuthSessionVerifierAdapter + TenantConnectionManager caches
    await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    await request(server)
      .get("/api/v1/users/me/profile")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);

    // 4A. Super-Admin suspends Tenant B's database routing record (PATCH /platform/tenants/:id/database)
    await request(server)
      .patch(`/api/v1/platform/tenants/${tenantBId}/database`)
      .set("Authorization", `Bearer ${harness.platformAccessToken}`)
      .send({ status: "SUSPENDED", reason: "Phase 3.4 immediate invalidation drill" })
      .expect(200);

    // Immediately rejected (0ms wait — even on Platform-only /users/me/profile and Business /branches!)
    const dbSuspProfile = await request(server)
      .get("/api/v1/users/me/profile")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(403);
    expect(dbSuspProfile.body.code).toBe("TENANT_DATABASE_UNAVAILABLE");

    await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(403);

    // Restore DB to ACTIVE, re-warm caches, then test Tenant Status suspension
    await request(server)
      .patch(`/api/v1/platform/tenants/${tenantBId}/database`)
      .set("Authorization", `Bearer ${harness.platformAccessToken}`)
      .send({ status: "ACTIVE", reason: "Restore for status suspension test" })
      .expect(200);

    await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);

    // 4B. Super-Admin suspends Tenant B itself (PATCH /platform/tenants/:id/status)
    await request(server)
      .patch(`/api/v1/platform/tenants/${tenantBId}/status`)
      .set("Authorization", `Bearer ${harness.platformAccessToken}`)
      .send({ status: "SUSPENDED", reason: "Phase 3.4 status suspension drill" })
      .expect(200);

    const statusSusp = await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(403);
    expect(statusSusp.body.code).toBe("TENANT_SUSPENDED");
    expect(tenantAId).toBeTruthy();
  });
});
