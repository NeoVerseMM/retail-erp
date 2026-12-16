import { JwtService } from "@nestjs/jwt";
import request from "supertest";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bootIsolatedSecurityHttpApp,
  SEC_TEST_JWT_SECRET,
  type IsolatedSecurityHttpHarness,
} from "./security-test-db.helper.js";

describe("Phase 3.4 — Tenant Identity, Forged Headers/DTOs & Auth Hardening (Live HTTP + PG)", () => {
  let harness: IsolatedSecurityHttpHarness;
  let tenantAId = "";
  let tenantBId = "";
  let ownerAToken = "";
  const ownerAPw = "OwnerA#2026!Sec";
  const ownerBPw = "OwnerB#2026!Sec";

  beforeAll(async () => {
    harness = await bootIsolatedSecurityHttpApp("ident");

    // Provision Tenant A & Tenant B through the trusted Platform Super-Admin API
    const createA = await request(harness.app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${harness.platformAccessToken}`)
      .send({
        slug: "sec-ident-a",
        domainCode: "SEC-IDENT-A",
        name: "Security Identity Shop A",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Main Branch A",
        ownerEmail: "owner-a@sec-ident.local",
        ownerFullName: "Owner A",
        ownerPassword: ownerAPw,
      })
      .expect(201);
    tenantAId = createA.body.id as string;

    const createB = await request(harness.app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${harness.platformAccessToken}`)
      .send({
        slug: "sec-ident-b",
        domainCode: "SEC-IDENT-B",
        name: "Security Identity Shop B",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Main Branch B",
        ownerEmail: "owner-b@sec-ident.local",
        ownerFullName: "Owner B",
        ownerPassword: ownerBPw,
      })
      .expect(201);
    tenantBId = createB.body.id as string;

    const loginA = await request(harness.app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "owner-a@sec-ident.local",
        password: ownerAPw,
        domainCode: "SEC-IDENT-A",
      })
      .expect(200);
    ownerAToken = loginA.body.accessToken as string;
  });

  afterAll(async () => {
    await harness?.close();
  });

  it("1. Rejects missing, tampered, and expired JWT tokens with 401", async () => {
    const server = harness.app.getHttpServer();

    await request(server).get("/api/v1/branches").expect(401);

    await request(server)
      .get("/api/v1/branches")
      .set("Authorization", "Bearer tampered.jwt.token")
      .expect(401);

    const jwtService = new JwtService({ secret: SEC_TEST_JWT_SECRET });
    const expiredToken = await jwtService.signAsync(
      {
        sub: uuidv7(),
        aud: "retail-erp:staff",
        actorType: "STAFF",
        tenantId: tenantAId,
        membershipId: uuidv7(),
        tv: 1,
        jti: uuidv7(),
      },
      { issuer: "retail-erp-api", expiresIn: "-5s" },
    );

    await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${expiredToken}`)
      .expect(401);
  });

  it("2. Ignores forged X-Tenant-Id header and rejects unknown tenantId / dbKey fields in request bodies (400)", async () => {
    const server = harness.app.getHttpServer();

    // Forged X-Tenant-Id header pointing to Tenant B is completely ignored — returns ONLY Tenant A's branch
    const branchRes = await request(server)
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("X-Tenant-Id", tenantBId)
      .expect(200);
    expect(branchRes.body.data).toHaveLength(1);
    expect(branchRes.body.data[0].name).toBe("Main Branch A");

    // Client-supplied tenantId or dbKey in body is rejected by global ValidationPipe (forbidNonWhitelisted: true)
    await request(server)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: "FORGED",
        name: "Forged Branch",
        tenantId: tenantBId,
      })
      .expect(400);

    await request(server)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: "FORGED2",
        name: "Forged Branch 2",
        dbKey: "other_db",
      })
      .expect(400);
  });

  it("3. Rejects unauthorized cross-tenant domainCode login (401) and confirms removed tenant-switching endpoint returns 404", async () => {
    const server = harness.app.getHttpServer();

    // Owner A attempting to authenticate against Tenant B's domainCode fails closed
    await request(server)
      .post("/api/v1/auth/staff/login")
      .send({
        email: "owner-a@sec-ident.local",
        password: ownerAPw,
        domainCode: "SEC-IDENT-B",
      })
      .expect(401);

    // Removed in-app tenant switch route remains 404
    await request(server)
      .post("/api/v1/auth/staff/switch-tenant")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ tenantId: tenantBId })
      .expect(404);
  });

  it("4. SEC-3.4-M01 regression: /auth/logout returns idempotent 204 and /auth/refresh returns 401 for fabricated pt_<unknownUuid>_... strings (no UUID oracle)", async () => {
    const server = harness.app.getHttpServer();
    const randomUnknownTenantId = uuidv7();
    const forgedPortalToken = `pt_${randomUnknownTenantId}_${"a".repeat(40)}`;

    // /auth/logout must NOT return 403 TENANT_INACTIVE; must return idempotent 204
    await request(server)
      .post("/api/v1/auth/logout")
      .send({ refreshToken: forgedPortalToken })
      .expect(204);

    // /auth/refresh must map unknown tenant UUID to 401 INVALID_REFRESH_TOKEN (not 403 TENANT_INACTIVE)
    const refreshRes = await request(server)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: forgedPortalToken })
      .expect(401);
    expect(refreshRes.body.code).toBe("INVALID_REFRESH_TOKEN");
  });
});
