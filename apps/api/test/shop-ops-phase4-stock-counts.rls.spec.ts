import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { PlatformPrismaService } from "../src/common/infrastructure/database/platform-prisma.service.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";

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
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run Phase 4 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Phase 4 — Physical Stock Counts, Cycle Counting, Blind Counting & Stock Adjustment Approval (RLS)", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `p4-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let tenantAId = "";
  let tenantBId = "";
  let ownerAToken = "";
  let managerAToken = "";
  let counterAToken = "";
  let adjusterOnlyAToken = "";
  let ownerBToken = "";

  let branchAId = "";
  let mtrUnitId = "";
  let yrdUnitId = "";
  let pcsUnitId = "";

  let wireProductId = "";
  let bulbProductId = "";
  let clipProductId = "";

  let pendingRejectedAdjId = "";
  let approvedCountId = "";
  let approvedCountLineId = "";
  let approvedAdjId = "";

  async function expectTenantTxPgError(
    tenantId: string,
    actorType: string,
    expectedCode: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<void> {
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', $2, true)",
        [tenantId, actorType],
      );
      let caughtCode: string | undefined;
      try {
        await client.query(sql, params);
      } catch (err) {
        caughtCode = (err as { code?: string }).code;
      }
      expect(caughtCode).toBe(expectedCode);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    pgPool = new Pool({ connectionString: RUNTIME_DB_URL });

    await app.get(PlatformPrismaService).user.updateMany({
      where: { email: "superadmin@retail-erp.local" },
      data: { lastTotpCounter: null },
    });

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
    const platformToken = platformLogin.body.accessToken as string;

    const ownerAEmail = `p4-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `p4-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p4-alpha-${runSuffix}`,
        name: `Alpha P4 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha Main Shop",
        ownerEmail: ownerAEmail,
        ownerFullName: "Alpha Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createARes.body.id as string;
    const tenantADomainCode = createARes.body.domainCode as string;

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p4-beta-${runSuffix}`,
        name: `Beta P4 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta Main Shop",
        ownerEmail: ownerBEmail,
        ownerFullName: "Beta Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantBId = createBRes.body.id as string;
    const tenantBDomainCode = createBRes.body.domainCode as string;

    ownerAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: ownerAEmail,
          password: "TenantPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    ownerBToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantBDomainCode,
          email: ownerBEmail,
          password: "TenantPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    branchAId = (
      await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body.data[0].id as string;

    const roles = (
      await request(app.getHttpServer())
        .get("/api/v1/roles")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; name: string }>;
    const managerRoleId = roles.find((r) => r.name === "Manager")!.id;
    const salesStaffRoleId = roles.find((r) => r.name === "Sales Staff")!.id;

    // Create custom role with inventory.adjust ONLY (without inventory.adjust.approve)
    const adjusterRoleId = (
      await request(app.getHttpServer())
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          name: "Stock Clerk (Submit Only)",
          description: "Can submit stock adjustments for manager approval",
          maxDiscountPercent: "0.00",
          permissionCodes: ["branches.read", "products.read", "inventory.read", "inventory.adjust"],
        })
        .expect(201)
    ).body.id as string;

    const managerEmail = `p4-mgr-${runSuffix}@example.local`;
    const counterEmail = `p4-counter-${runSuffix}@example.local`;
    const clerkEmail = `p4-clerk-${runSuffix}@example.local`;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: managerEmail,
        fullName: "Shop Manager",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: null }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: counterEmail,
        fullName: "Junior Counter",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: salesStaffRoleId, branchId: null }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: clerkEmail,
        fullName: "Stock Clerk",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: adjusterRoleId, branchId: null }],
      })
      .expect(201);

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

    counterAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: counterEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    adjusterOnlyAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: clerkEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    const units = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    mtrUnitId = units.find((u) => u.code === "MTR")!.id;
    yrdUnitId = units.find((u) => u.code === "YRD")!.id;
    pcsUnitId = units.find((u) => u.code === "PCS")!.id;

    wireProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "P4-WIRE-2.5",
          name: "Phase 4 Copper Wire 2.5mm",
          baseUnitId: mtrUnitId,
          defaultSellingPrice: "1500.00",
          reorderLevel: "5.0000",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .put(`/api/v1/products/${wireProductId}/unit-conversions`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        conversions: [{ unitId: yrdUnitId, factorToBase: "0.914400", defaultUnitPrice: "1370.00" }],
      })
      .expect(200);

    bulbProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "P4-BULB-12W",
          name: "LED Bulb 12W",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "4500.00",
          reorderLevel: "2.0000",
        })
        .expect(201)
    ).body.id as string;

    clipProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "P4-CLIP-6MM",
          name: "Cable Clip Pack",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "500.00",
          reorderLevel: "1.0000",
        })
        .expect(201)
    ).body.id as string;

    // Seed opening stock via Owner (immediate APPROVED):
    // Wire: 10.0000 m @ 1000.0000; Bulb: 5.0000 PCS @ 2000.0000; Clip: 3.0000 PCS @ 100.0000
    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        productId: wireProductId,
        reasonCode: "OPENING",
        quantityDelta: "10.0000",
        unitCost: "1000.0000",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        productId: bulbProductId,
        reasonCode: "OPENING",
        quantityDelta: "5",
        unitCost: "2000.0000",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        productId: clipProductId,
        reasonCode: "OPENING",
        quantityDelta: "3",
        unitCost: "100.0000",
      })
      .expect(201);
  });

  afterAll(async () => {
    await pgPool.end();
    await app.close();
  });

  it("1. Enforces stock adjustment approval queue, non-approver PENDING_APPROVAL, reject reason, and idempotent approve", async () => {
    // Non-approver submits a -3 damage adjustment -> PENDING_APPROVAL with zero stock impact
    const pendingRes1 = await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${adjusterOnlyAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        productId: bulbProductId,
        reasonCode: "DAMAGE",
        quantityDelta: "-3",
        notes: "Dropped carton",
      })
      .expect(201);
    pendingRejectedAdjId = pendingRes1.body.id as string;
    expect(pendingRes1.body.status).toBe("PENDING_APPROVAL");
    expect(pendingRes1.body.approvedById).toBeNull();
    expect(pendingRes1.body.createdByName).toBe("Stock Clerk");

    // Balance must still be 5.0000 PCS!
    const balBefore = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${bulbProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(balBefore.body.data[0].quantityOnHand).toBe("5.0000");

    // Non-approver cannot approve (403)
    await request(app.getHttpServer())
      .post(`/api/v1/stock-adjustments/${pendingRejectedAdjId}/approve`)
      .set("Authorization", `Bearer ${adjusterOnlyAToken}`)
      .set("Idempotency-Key", randomUUID())
      .expect(403);

    // Manager rejects pending adjustment with reason -> REJECTED, balance remains 5.0000
    const rejectedRes = await request(app.getHttpServer())
      .post(`/api/v1/stock-adjustments/${pendingRejectedAdjId}/reject`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ reason: "Verify broken bulbs in storeroom first" })
      .expect(200);
    expect(rejectedRes.body.status).toBe("REJECTED");
    expect(rejectedRes.body.rejectedByName).toBe("Shop Manager");
    expect(rejectedRes.body.rejectionReason).toBe("Verify broken bulbs in storeroom first");

    // Approving an already rejected adjustment returns 409 STOCK_ADJUSTMENT_NOT_PENDING
    const alreadyDecided = await request(app.getHttpServer())
      .post(`/api/v1/stock-adjustments/${pendingRejectedAdjId}/approve`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .expect(409);
    expect(alreadyDecided.body.code).toBe("STOCK_ADJUSTMENT_NOT_PENDING");

    // Second submission (-2.0000 m wire) approved by Manager (with idempotency replay)
    const pendingRes2 = await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${adjusterOnlyAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        productId: wireProductId,
        reasonCode: "SHRINKAGE",
        quantityDelta: "-2.0000",
        notes: "Damaged wire end",
      })
      .expect(201);
    approvedAdjId = pendingRes2.body.id as string;
    expect(pendingRes2.body.status).toBe("PENDING_APPROVAL");

    const approveKey = randomUUID();
    const approveRes = await request(app.getHttpServer())
      .post(`/api/v1/stock-adjustments/${approvedAdjId}/approve`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", approveKey)
      .expect(200);
    expect(approveRes.body.status).toBe("APPROVED");
    expect(approveRes.body.approvedByName).toBe("Shop Manager");

    const approveReplay = await request(app.getHttpServer())
      .post(`/api/v1/stock-adjustments/${approvedAdjId}/approve`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", approveKey)
      .expect(200);
    expect(approveReplay.body.id).toBe(approvedAdjId);

    // Wire balance decreased once: 10.0000 - 2.0000 = 8.0000 m; then restore +2.0000 by Owner immediately
    const wireAfterApprove = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${wireProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(wireAfterApprove.body.data[0].quantityOnHand).toBe("8.0000");

    const ownerRestore = await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        productId: wireProductId,
        reasonCode: "COUNT_CORRECTION",
        quantityDelta: "2.0000",
        unitCost: "1000.0000",
      })
      .expect(201);
    expect(ownerRestore.body.status).toBe("APPROVED");
  });

  it("2. Executes cycle suggestions, blind count masking, Yard-to-Meter & zero counts, recount history, approval without WAC distortion, and cancel", async () => {
    // Priority cycle-count suggestions: high-value wire ranks above bulb & low-value clip
    const suggestionsRes = await request(app.getHttpServer())
      .get(`/api/v1/stock-counts/suggestions?branchId=${branchAId}&limit=10`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    expect(suggestionsRes.body).toHaveLength(3);
    expect(suggestionsRes.body[0].sku).toBe("P4-WIRE-2.5");
    expect(suggestionsRes.body[0].priorityReasons).toContain("FREQUENT_MISMATCH");

    // Start blind SPOT stock count covering wire (10m), bulb (5 PCS), and clip (3 PCS)
    const createCountRes = await request(app.getHttpServer())
      .post("/api/v1/stock-counts")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        countType: "SPOT",
        isBlind: true,
        productIds: [wireProductId, bulbProductId, clipProductId],
        title: "Daily Shelf Check",
      })
      .expect(201);
    approvedCountId = createCountRes.body.id as string;
    expect(createCountRes.body.countNumber).toContain("SC-");
    expect(createCountRes.body.isBlind).toBe(true);
    expect(createCountRes.body.totalLines).toBe(3);

    // Counter (Sales Staff: inventory.count, NOT manage/approve) must see strictly blind-masked values
    const counterDetail = await request(app.getHttpServer())
      .get(`/api/v1/stock-counts/${approvedCountId}`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .expect(200);
    expect(counterDetail.body.blindMasked).toBe(true);
    expect(counterDetail.body.varianceLines).toBeNull();

    const counterLinesRes = await request(app.getHttpServer())
      .get(`/api/v1/stock-counts/${approvedCountId}/lines`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .expect(200);
    const counterLines = counterLinesRes.body.data as Array<{
      id: string;
      sku: string;
      systemQuantitySnapshot: string | null;
      liveQuantityOnHand: string | null;
      varianceBaseQuantity: string | null;
      varianceValue: string | null;
    }>;
    const wireLine = counterLines.find((l) => l.sku === "P4-WIRE-2.5")!;
    const bulbLine = counterLines.find((l) => l.sku === "P4-BULB-12W")!;
    const clipLine = counterLines.find((l) => l.sku === "P4-CLIP-6MM")!;
    approvedCountLineId = wireLine.id;

    expect(wireLine.systemQuantitySnapshot).toBeNull();
    expect(wireLine.liveQuantityOnHand).toBeNull();
    expect(wireLine.varianceBaseQuantity).toBeNull();
    expect(wireLine.varianceValue).toBeNull();

    // Record counts:
    // Wire: 3.25 YRD -> 2.9718 MTR
    const wireCount1 = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/lines/${wireLine.id}/count`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .send({ unitId: yrdUnitId, enteredQuantity: "3.25", notes: "Measured leftover coil" })
      .expect(200);
    expect(wireCount1.body.countedBaseQuantity).toBe("2.9718");
    expect(wireCount1.body.varianceBaseQuantity).toBeNull(); // still masked to counter

    // Bulb: 0 PCS allowed
    const bulbCount = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/lines/${bulbLine.id}/count`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .send({ unitId: pcsUnitId, enteredQuantity: "0" })
      .expect(200);
    expect(bulbCount.body.countedBaseQuantity).toBe("0.0000");

    // Clip: exact match 3 PCS -> 0 variance
    await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/lines/${clipLine.id}/count`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .send({ unitId: pcsUnitId, enteredQuantity: "3" })
      .expect(200);

    // Submit count
    const submittedRes = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/submit`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .send({ skipUncounted: false })
      .expect(200);
    expect(submittedRes.body.status).toBe("SUBMITTED");
    expect(submittedRes.body.blindMasked).toBe(true); // counter still blind-masked while SUBMITTED

    // Counter STILL cannot see system stock/variances while SUBMITTED
    const counterSubmittedLines = await request(app.getHttpServer())
      .get(`/api/v1/stock-counts/${approvedCountId}/lines`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .expect(200);
    expect(counterSubmittedLines.body.data[0].systemQuantitySnapshot).toBeNull();

    // Manager sees unmasked variances when SUBMITTED
    const mgrSubmittedLines = await request(app.getHttpServer())
      .get(`/api/v1/stock-counts/${approvedCountId}/lines`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    const mgrWireLine = (
      mgrSubmittedLines.body.data as Array<{
        id: string;
        systemQuantitySnapshot: string | null;
        varianceBaseQuantity: string | null;
        varianceValue: string | null;
      }>
    ).find((l) => l.id === wireLine.id)!;
    expect(mgrWireLine.systemQuantitySnapshot).toBe("10.0000");
    expect(mgrWireLine.varianceBaseQuantity).toBe("-7.0282");
    expect(mgrWireLine.varianceValue).toBe("-7028.20");

    // Manager requests recount on wire line -> session back to IN_PROGRESS, blindMasked again
    const recountReq = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/recount`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({
        lineIds: [wireLine.id],
        reason: "Double-check back shelf wire roll",
      })
      .expect(200);
    expect(recountReq.body.status).toBe("IN_PROGRESS");
    expect(recountReq.body.recountLines).toBe(1);

    // Submitting before recount completes fails 422
    const blockedSubmit = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/submit`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .send({ skipUncounted: false })
      .expect(422);
    expect(blockedSubmit.body.code).toBe("STOCK_COUNT_RECOUNT_PENDING");

    // Counter recounts wire as 4.0000 YRD -> 3.6576 MTR (variance -6.3424 MTR); 2 immutable entries recorded
    const wireRecount = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/lines/${wireLine.id}/count`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .send({ unitId: yrdUnitId, enteredQuantity: "4.0000", notes: "Found extra yard behind bin" })
      .expect(200);
    expect(wireRecount.body.recountCount).toBe(1);
    expect(wireRecount.body.entries).toHaveLength(2);
    expect(wireRecount.body.entries[0].attemptNumber).toBe(2);
    expect(wireRecount.body.entries[1].attemptNumber).toBe(1);
    expect(wireRecount.body.entries[0].systemQuantityAtCount).toBeNull(); // still blind!

    // Counter resubmits
    await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/submit`)
      .set("Authorization", `Bearer ${counterAToken}`)
      .send({ skipUncounted: false })
      .expect(200);

    // Manager approves with idempotency key -> posts 2 adjustments (wire & bulb), leaves clip unadjusted & WAC untouched
    const scApproveKey = randomUUID();
    const approveCountRes = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/approve`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", scApproveKey)
      .send({ notes: "Approved after wire recount" })
      .expect(200);
    expect(approveCountRes.body.status).toBe("APPROVED");
    expect(approveCountRes.body.adjustedLines).toBe(2);

    const approveCountReplay = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${approvedCountId}/approve`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", scApproveKey)
      .send({ notes: "Approved after wire recount" })
      .expect(200);
    expect(approveCountReplay.body.status).toBe("APPROVED");

    // Verify exact final balances and untouched WAC (1000.0000)
    const invFinal = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const invRows = invFinal.body.data as Array<{
      sku: string;
      quantityOnHand: string;
      averageCost: string;
    }>;
    const wireBal = invRows.find((r) => r.sku === "P4-WIRE-2.5")!;
    const bulbBal = invRows.find((r) => r.sku === "P4-BULB-12W")!;
    const clipBal = invRows.find((r) => r.sku === "P4-CLIP-6MM")!;

    expect(wireBal.quantityOnHand).toBe("3.6576");
    expect(wireBal.averageCost).toBe("1000.0000");
    expect(bulbBal.quantityOnHand).toBe("0.0000");
    expect(clipBal.quantityOnHand).toBe("3.0000");

    // Cancel workflow leaves stock untouched
    const toCancel = await request(app.getHttpServer())
      .post("/api/v1/stock-counts")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        countType: "CYCLE",
        cycleLimit: 3,
      })
      .expect(201);

    const cancelled = await request(app.getHttpServer())
      .post(`/api/v1/stock-counts/${toCancel.body.id}/cancel`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ reason: "Duplicate session" })
      .expect(200);
    expect(cancelled.body.status).toBe("CANCELLED");
  });

  it("3. Enforces PostgreSQL RLS, 42501 immutability triggers, and 23503 cross-tenant FKs across Phase 4 tables", async () => {
    // Tenant B HTTP isolation
    await request(app.getHttpServer())
      .get(`/api/v1/stock-counts/${approvedCountId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    const tenantBCounts = await request(app.getHttpServer())
      .get("/api/v1/stock-counts")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBCounts.body.data).toHaveLength(0);

    const tenantBAdjs = await request(app.getHttpServer())
      .get("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBAdjs.body.data).toHaveLength(0);

    // Direct SQL RLS checks under retail_erp_app
    const client = await pgPool.connect();
    try {
      for (const table of ["stock_counts", "stock_count_lines", "stock_count_entries"] as const) {
        const unsetRes = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(unsetRes.rows[0]?.count)).toBe(0);

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
          [tenantAId],
        );
        const tenantACount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(tenantACount.rows[0]?.count)).toBeGreaterThanOrEqual(1);
        await client.query("ROLLBACK");

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'CUSTOMER', true)",
          [tenantAId],
        );
        const customerCount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(customerCount.rows[0]?.count)).toBe(0);
        await client.query("ROLLBACK");

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
          [tenantBId],
        );
        const tenantBRows = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(tenantBRows.rows[0]?.count)).toBe(0);
        await client.query("ROLLBACK");
      }
    } finally {
      client.release();
    }

    // Immutability triggers (42501) across entries, approved counts, approved lines, and adjustments
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "UPDATE business.stock_count_entries SET notes = 'tamper'",
    );
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "DELETE FROM business.stock_count_entries",
    );
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "UPDATE business.stock_counts SET notes = 'tamper' WHERE id = $1::uuid",
      [approvedCountId],
    );
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "UPDATE business.stock_count_lines SET entered_quantity = 999 WHERE id = $1::uuid",
      [approvedCountLineId],
    );
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "UPDATE business.stock_adjustments SET notes = 'tamper' WHERE id = $1::uuid",
      [approvedAdjId],
    );
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "UPDATE business.stock_adjustments SET status = 'APPROVED' WHERE id = $1::uuid",
      [pendingRejectedAdjId],
    );

    // Cross-tenant composite FK violation (23503): Tenant B attempting to link Tenant A's stock_count
    await expectTenantTxPgError(
      tenantBId,
      "STAFF",
      "23503",
      `INSERT INTO business.stock_count_lines (
        id, tenant_id, stock_count_id, product_id, base_unit_id,
        system_quantity_snapshot, unit_cost_snapshot, updated_at
      ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 0, 0, NOW())`,
      [randomUUID(), tenantBId, approvedCountId, wireProductId, mtrUnitId],
    );
  });
});
