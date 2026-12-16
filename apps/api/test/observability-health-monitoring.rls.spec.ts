import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { OperationalJobMonitor } from "../src/common/infrastructure/observability/operational-job-monitor.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";
import { resolveIntegrationTestDatabaseUrls } from "./test-env.js";

const { platformDatabaseUrl: PLATFORM_RUNTIME_DB_URL } = resolveIntegrationTestDatabaseUrls(
  "observability-health-monitoring.rls",
);

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Phase 3.5 — Live Health, Dependency Checks, Metrics, Correlation & Alert Observability", () => {
  let app: INestApplication;
  let platformPool: Pool;
  let platformAccessToken = "";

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
    const loginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
        mfaCode: generateTotpCode(totpSecret),
      })
      .expect(200);
    platformAccessToken = loginRes.body.accessToken as string;
  }, 30_000);

  afterAll(async () => {
    await platformPool?.end();
    await app?.close();
  });

  it("serves public liveness (/health & /health/live), readiness (/health/ready), and sanitized dependency health (/health/dependencies) with request correlation", async () => {
    const corrId = "req-phase35-health-001";

    const live1 = await request(app.getHttpServer())
      .get("/api/v1/health")
      .set("x-request-id", corrId)
      .expect(200);
    expect(live1.headers["x-request-id"]).toBe(corrId);
    expect(live1.body).toMatchObject({ status: "ok", service: "retail-erp-api" });

    const live2 = await request(app.getHttpServer()).get("/api/v1/health/live").expect(200);
    expect(live2.body).toMatchObject({ status: "ok", service: "retail-erp-api" });

    const ready = await request(app.getHttpServer()).get("/api/v1/health/ready").expect(200);
    expect(ready.body).toMatchObject({ status: "ok", service: "retail-erp-api" });

    const deps = await request(app.getHttpServer()).get("/api/v1/health/dependencies").expect(200);
    expect(deps.body).toMatchObject({
      status: "ok",
      service: "retail-erp-api",
      dependencies: {
        platformDb: { status: "up" },
        businessDb: { status: "up" },
      },
    });
    expect(["up", "not_configured"]).toContain(deps.body.dependencies.redis.status);

    // Public dependency response must never leak connection strings, hostnames, or DB names
    const serialized = JSON.stringify(deps.body);
    expect(serialized).not.toMatch(
      /postgres|localhost|127\.0\.0\.1|neon\.tech|duwunstar|retail_erp_app/i,
    );
  });

  it("protects /platform/metrics, /platform/metrics/prometheus, and /platform/observability/alerts and reports live DB/job/alert telemetry", async () => {
    await request(app.getHttpServer()).get("/api/v1/platform/metrics").expect(401);
    await request(app.getHttpServer()).get("/api/v1/platform/metrics/prometheus").expect(401);
    await request(app.getHttpServer()).get("/api/v1/platform/observability/alerts").expect(401);

    // Emit a simulated operational backup success & failure check without running real backup/restore
    const jobMonitor = app.get(OperationalJobMonitor);
    jobMonitor.recordStarted({
      jobType: "backup",
      runId: "bkp_obs_test_1",
      environment: "test",
      dbKey: "duwunstar_test",
    });
    jobMonitor.recordSucceeded({
      jobType: "backup",
      runId: "bkp_obs_test_1",
      environment: "test",
      dbKey: "duwunstar_test",
      durationMs: 120,
    });

    const metricsRes = await request(app.getHttpServer())
      .get("/api/v1/platform/metrics")
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .expect(200);

    expect(metricsRes.body.totalRequests).toBeGreaterThan(0);
    expect(metricsRes.body.dbQueryDuration.count).toBeGreaterThan(0);
    expect(metricsRes.body.dependencies.platformDb).toBe("up");
    expect(metricsRes.body.operationalJobs.backup.totalSucceeded).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(metricsRes.body.pools)).toBe(true);
    expect(metricsRes.body.pools[0]).toEqual(
      expect.objectContaining({
        key: "platform",
        activeCount: expect.any(Number),
        utilizationRatio: expect.any(Number),
      }),
    );

    const promRes = await request(app.getHttpServer())
      .get("/api/v1/platform/metrics/prometheus")
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .expect(200);

    expect(promRes.text).toContain('retail_erp_dependency_up{dependency="platform_db"} 1');
    expect(promRes.text).toContain("retail_erp_db_query_duration_ms");
    expect(promRes.text).toContain("retail_erp_db_pool_utilization_ratio");
    expect(promRes.text).toContain(
      'retail_erp_operational_job_runs_total{job_type="backup",status="succeeded"}',
    );
    expect(promRes.text).not.toMatch(/postgresql:\/\/|retail_erp_app:/i);

    const alertsRes = await request(app.getHttpServer())
      .get("/api/v1/platform/observability/alerts")
      .set("Authorization", `Bearer ${platformAccessToken}`)
      .expect(200);

    expect(["ok", "alerts_active"]).toContain(alertsRes.body.status);
    expect(Array.isArray(alertsRes.body.activeAlerts)).toBe(true);
    expect(alertsRes.body.configuredProviders).toContain("structured-log");
  });
});
