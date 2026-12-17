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
  "saas-billing-and-lifecycle.rls",
);

const SEED_ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Commercial SaaS Billing & Subscription Lifecycle — Invoices, Payment Proofs, Tenant Self-Service & Grace-Period Sweep (Live RLS)", () => {
  let app: INestApplication;
  let platformPool: Pool;

  const runSuffix = `bil-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;
  let platformToken = "";
  let planCode = "";
  let shopATenantId = "";
  let shopADomainCode = "";
  let shopAOwnerEmail = "";
  let shopAOwnerToken = "";
  let shopBTenantId = "";
  let shopBDomainCode = "";
  let shopBOwnerEmail = "";
  let shopBOwnerToken = "";
  const ownerPassword = "BillingOwner#2026!";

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
  }, 60_000);

  afterAll(async () => {
    await platformPool?.end();
    await app?.close();
  });

  it("provisions trial/annual shops, runs manual MMK invoice + payment proof verification, enforces cross-tenant isolation, and returns Shop Owner quota telemetry", async () => {
    planCode = `saas-pro-${runSuffix}`;
    const planRes = await request(app.getHttpServer())
      .post("/api/v1/platform/plans")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        code: planCode,
        name: `SaaS Pro ${runSuffix}`,
        monthlyPrice: "45000.00",
        annualPrice: "450000.00",
        maxBranches: 4,
        maxUsers: 12,
      })
      .expect(201);
    expect(planRes.body.annualPrice).toBe("450000.00");

    shopADomainCode = `BILA_${runSuffix.toUpperCase().replace(/[^A-Z0-9]/g, "")}`.slice(0, 32);
    shopAOwnerEmail = `owner.a.${runSuffix}@example.com`;
    const shopARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `bill-shop-a-${runSuffix}`,
        domainCode: shopADomainCode,
        name: `Billing Shop A ${runSuffix}`,
        status: "TRIAL",
        planCode,
        trialDays: 14,
        gracePeriodDays: 7,
        ownerEmail: shopAOwnerEmail,
        ownerFullName: "Shop A Owner",
        ownerPassword,
      })
      .expect(201);
    shopATenantId = shopARes.body.id as string;
    expect(shopARes.body.activeSubscription.status).toBe("TRIAL");
    expect(shopARes.body.activeSubscription.endsAt).toBeTruthy();
    expect(shopARes.body.activeSubscription.gracePeriodDays).toBe(7);

    shopBDomainCode = `BILB_${runSuffix.toUpperCase().replace(/[^A-Z0-9]/g, "")}`.slice(0, 32);
    shopBOwnerEmail = `owner.b.${runSuffix}@example.com`;
    const shopBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `bill-shop-b-${runSuffix}`,
        domainCode: shopBDomainCode,
        name: `Billing Shop B ${runSuffix}`,
        status: "ACTIVE",
        planCode,
        billingCycle: "ANNUAL",
        gracePeriodDays: 7,
        ownerEmail: shopBOwnerEmail,
        ownerFullName: "Shop B Owner",
        ownerPassword,
      })
      .expect(201);
    shopBTenantId = shopBRes.body.id as string;
    expect(shopBRes.body.activeSubscription.billingCycle).toBe("ANNUAL");
    expect(shopBRes.body.activeSubscription.endsAt).toBeTruthy();

    const loginA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({ domainCode: shopADomainCode, email: shopAOwnerEmail, password: ownerPassword })
      .expect(200);
    shopAOwnerToken = loginA.body.accessToken as string;

    const loginB = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({ domainCode: shopBDomainCode, email: shopBOwnerEmail, password: ownerPassword })
      .expect(200);
    shopBOwnerToken = loginB.body.accessToken as string;

    // Audience guard: staff cannot call platform billing endpoints
    await request(app.getHttpServer())
      .get("/api/v1/platform/billing/invoices")
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .expect(403);

    // Master Admin issues ANNUAL invoice for Shop A -> auto-uses 450000.00 annualPrice
    const issueRes = await request(app.getHttpServer())
      .post("/api/v1/platform/billing/invoices")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        tenantId: shopATenantId,
        planCode,
        billingCycle: "ANNUAL",
        dueDays: 7,
        notes: "Upgrade from trial to annual plan",
      })
      .expect(201);
    const invoiceAId = issueRes.body.id as string;
    expect(issueRes.body.invoiceNumber).toMatch(/^SUB-\d{6}-\d{4}$/);
    expect(issueRes.body.amount).toBe("450000.00");
    expect(issueRes.body.status).toBe("OPEN");

    // Shop A self-service billing overview shows plan, quota usage, and open invoice
    const shopABilling = await request(app.getHttpServer())
      .get("/api/v1/settings/billing")
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .expect(200);
    expect(shopABilling.body.subscription.planCode).toBe(planCode);
    expect(shopABilling.body.usage.activeUsersCount).toBe(1);
    expect(shopABilling.body.usage.maxUsers).toBe(12);
    expect(shopABilling.body.usage.activeBranchesCount).toBe(1);
    expect(shopABilling.body.usage.maxBranches).toBe(4);
    expect(shopABilling.body.invoices).toHaveLength(1);
    expect(shopABilling.body.invoices[0].id).toBe(invoiceAId);

    // Cross-tenant isolation: Shop B cannot see or submit payment proof for Shop A's invoice
    const shopBBilling = await request(app.getHttpServer())
      .get("/api/v1/settings/billing")
      .set("Authorization", `Bearer ${shopBOwnerToken}`)
      .expect(200);
    expect(shopBBilling.body.invoices).toHaveLength(0);

    await request(app.getHttpServer())
      .post(`/api/v1/settings/billing/invoices/${invoiceAId}/payment-proof`)
      .set("Authorization", `Bearer ${shopBOwnerToken}`)
      .send({
        paymentMethod: "KBZPAY",
        referenceNumber: "FORGED-CROSS-TENANT-REF",
      })
      .expect(404);

    // Shop A submits KBZPay payment proof
    const submitProof1 = await request(app.getHttpServer())
      .post(`/api/v1/settings/billing/invoices/${invoiceAId}/payment-proof`)
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .send({
        paymentMethod: "KBZPAY",
        referenceNumber: "KBZ-WRONG-REF-001",
        payerName: "Shop A Owner",
        payerPhone: "09250001111",
      })
      .expect(201);
    expect(submitProof1.body.status).toBe("PENDING_VERIFICATION");
    const firstPaymentId = submitProof1.body.payments[0].id as string;

    // Duplicate proof while pending verification is rejected (409)
    await request(app.getHttpServer())
      .post(`/api/v1/settings/billing/invoices/${invoiceAId}/payment-proof`)
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .send({
        paymentMethod: "KBZPAY",
        referenceNumber: "KBZ-DUP-002",
      })
      .expect(409);

    // Master Admin rejects first proof -> invoice returns to OPEN
    const rejectRes = await request(app.getHttpServer())
      .post(`/api/v1/platform/billing/payments/${firstPaymentId}/reject`)
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ rejectionReason: "Reference ID does not match KBZPay settlement" })
      .expect(201);
    expect(rejectRes.body.status).toBe("OPEN");
    expect(rejectRes.body.payments[0].status).toBe("REJECTED");

    // Shop A submits corrected WavePay payment proof -> Master Admin confirms -> Shop A activated!
    const submitProof2 = await request(app.getHttpServer())
      .post(`/api/v1/settings/billing/invoices/${invoiceAId}/payment-proof`)
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .send({
        paymentMethod: "WAVEPAY",
        referenceNumber: "WAVE-VALID-998877",
        payerName: "Shop A Owner",
        payerPhone: "09250001111",
      })
      .expect(201);
    const secondPaymentId = submitProof2.body.payments[0].id as string;

    const confirmRes = await request(app.getHttpServer())
      .post(`/api/v1/platform/billing/payments/${secondPaymentId}/confirm`)
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ note: "Verified in WavePay merchant app" })
      .expect(201);
    expect(confirmRes.body.status).toBe("PAID");
    expect(confirmRes.body.tenantStatus).toBe("ACTIVE");

    // Paid invoice is immutable and cannot be voided
    await request(app.getHttpServer())
      .post(`/api/v1/platform/billing/invoices/${invoiceAId}/void`)
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ reason: "Attempt to void paid invoice" })
      .expect(409);

    // Verify Shop A subscription upgraded to ACTIVE + ANNUAL
    const shopAAfter = await request(app.getHttpServer())
      .get(`/api/v1/platform/tenants/${shopATenantId}`)
      .set("Authorization", `Bearer ${platformToken}`)
      .expect(200);
    expect(shopAAfter.body.status).toBe("ACTIVE");
    expect(shopAAfter.body.activeSubscription.status).toBe("ACTIVE");
    expect(shopAAfter.body.activeSubscription.billingCycle).toBe("ANNUAL");
  }, 30_000);

  it("executes dry-run and live subscription lifecycle sweep (ACTIVE -> PAST_DUE -> SUSPENDED) and reactivates shop upon direct confirmed renewal payment", async () => {
    // 1. Backdate Shop B ends_at to 2 days ago (still within 7-day grace period)
    await platformPool.query(
      `UPDATE platform.subscriptions
       SET ends_at = NOW() - INTERVAL '2 days', past_due_since = NULL, suspended_at = NULL
       WHERE tenant_id = $1 AND status = 'ACTIVE'`,
      [shopBTenantId],
    );

    // Dry-run previews transition without mutating DB
    const dryRunRes = await request(app.getHttpServer())
      .post("/api/v1/platform/billing/lifecycle/sweep")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ dryRun: true })
      .expect(201);
    expect(dryRunRes.body.dryRun).toBe(true);
    expect(
      dryRunRes.body.transitions.some(
        (t: { tenantId: string; nextStatus: string }) =>
          t.tenantId === shopBTenantId && t.nextStatus === "PAST_DUE",
      ),
    ).toBe(true);

    // Execute live sweep -> Shop B transitions ACTIVE -> PAST_DUE
    const pastDueSweep = await request(app.getHttpServer())
      .post("/api/v1/platform/billing/lifecycle/sweep")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ dryRun: false })
      .expect(201);
    expect(pastDueSweep.body.markedPastDueCount).toBeGreaterThanOrEqual(1);

    // Shop B shop-profile returns PAST_DUE warning notice for shell banner
    const profilePastDue = await request(app.getHttpServer())
      .get("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${shopBOwnerToken}`)
      .expect(200);
    expect(profilePastDue.body.subscriptionNotice.warningLevel).toBe("PAST_DUE");
    expect(profilePastDue.body.subscriptionNotice.graceDaysRemaining).toBeGreaterThan(0);

    // 2. Backdate past_due_since beyond 7-day grace window -> sweep suspends Shop B
    await platformPool.query(
      `UPDATE platform.subscriptions
       SET past_due_since = NOW() - INTERVAL '9 days', ends_at = NOW() - INTERVAL '10 days'
       WHERE tenant_id = $1 AND status = 'PAST_DUE'`,
      [shopBTenantId],
    );

    const suspendSweep = await request(app.getHttpServer())
      .post("/api/v1/platform/billing/lifecycle/sweep")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ dryRun: false })
      .expect(201);
    expect(suspendSweep.body.suspendedCount).toBeGreaterThanOrEqual(1);

    // Suspended shop owner login is blocked (403 TENANT_SUSPENDED)
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({ domainCode: shopBDomainCode, email: shopBOwnerEmail, password: ownerPassword })
      .expect(403);

    // 3. Master Admin issues renewal invoice and directly records confirmed payment -> reactivates Shop B!
    const renewalInv = await request(app.getHttpServer())
      .post("/api/v1/platform/billing/invoices")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        tenantId: shopBTenantId,
        planCode,
        billingCycle: "MONTHLY",
        dueDays: 7,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/platform/billing/invoices/${renewalInv.body.id}/payments`)
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        paymentMethod: "MMQR",
        referenceNumber: "MMQR-REACTIVATE-777",
        payerName: "Shop B Owner",
      })
      .expect(201);

    // Shop B owner can sign in immediately after payment confirmation!
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({ domainCode: shopBDomainCode, email: shopBOwnerEmail, password: ownerPassword })
      .expect(200);
  }, 30_000);
});
