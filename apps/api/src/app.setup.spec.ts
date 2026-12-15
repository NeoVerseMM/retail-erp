import { Body, Controller, Get, Logger, Module, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { configureApp } from "./app.setup.js";
import {
  setRequestCorrelationDbKey,
  setRequestCorrelationTenant,
} from "./common/application/request-context.store.js";
import { MetricsRegistryService } from "./common/infrastructure/observability/metrics-registry.service.js";

@Controller("test-body-limit")
class TestBodyLimitController {
  @Post()
  echo(@Body() body: Record<string, unknown>): { readonly length: number } {
    const value = typeof body["payload"] === "string" ? body["payload"] : "";
    return { length: value.length };
  }

  @Get("correlated")
  correlated(): { readonly ok: boolean } {
    setRequestCorrelationTenant("tenant-access-log-1");
    setRequestCorrelationDbKey("pool_02");
    return { ok: true };
  }
}

@Module({
  controllers: [TestBodyLimitController],
  providers: [MetricsRegistryService],
})
class TestBodyLimitModule {}

describe("configureApp JSON body limit", () => {
  let closeApp: (() => Promise<void>) | undefined;
  let httpServer: unknown;
  let metricsRegistry: MetricsRegistryService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [TestBodyLimitModule],
    }).compile();

    const app = moduleRef.createNestApplication();
    metricsRegistry = app.get(MetricsRegistryService);
    configureApp(app);
    await app.init();
    httpServer = app.getHttpServer();
    closeApp = () => app.close();
  });

  afterAll(async () => {
    await closeApp?.();
  });

  it("accepts a ~140 KB JSON payload (above Express 100 KB default) and rejects >256 KB with 413", async () => {
    const okPayload = "A".repeat(140_000);
    const okRes = await request(httpServer as Parameters<typeof request>[0])
      .post("/api/v1/test-body-limit")
      .send({ payload: okPayload });

    expect(okRes.status).toBe(201);
    expect(okRes.body).toEqual({ length: 140_000 });

    const oversizedPayload = "A".repeat(270_000);
    const tooLargeRes = await request(httpServer as Parameters<typeof request>[0])
      .post("/api/v1/test-body-limit")
      .send({ payload: oversizedPayload });

    expect(tooLargeRes.status).toBe(413);
    expect(tooLargeRes.body).toMatchObject({
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
      path: "/api/v1/test-body-limit",
    });
    expect(typeof tooLargeRes.body.requestId).toBe("string");

    const invalidJsonRes = await request(httpServer as Parameters<typeof request>[0])
      .post("/api/v1/test-body-limit")
      .set("Content-Type", "application/json")
      .send("{ invalid-json ");

    expect(invalidJsonRes.status).toBe(400);
    expect(invalidJsonRes.body).toMatchObject({
      statusCode: 400,
      code: "INVALID_JSON_PAYLOAD",
      path: "/api/v1/test-body-limit",
    });
    expect(typeof invalidJsonRes.body.requestId).toBe("string");
  });

  it("wires ALS tenantId into MetricsRegistryService.recordHttpRequest and logs tenantId + dbKey without leaking secrets", async () => {
    const prevAccessLog = process.env["HTTP_ACCESS_LOG"];
    process.env["HTTP_ACCESS_LOG"] = "true";
    const logSpy = vi.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const moduleRef = await Test.createTestingModule({
      imports: [TestBodyLimitModule],
    }).compile();
    const app = moduleRef.createNestApplication();
    const localMetrics = app.get(MetricsRegistryService);
    configureApp(app);
    await app.init();

    try {
      const res = await request(app.getHttpServer() as Parameters<typeof request>[0])
        .get("/api/v1/test-body-limit/correlated?secret=do-not-log")
        .set("Authorization", "Bearer super-secret-jwt-value");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });

      const snap = localMetrics.getSnapshot();
      expect(snap.topTenants).toEqual([
        expect.objectContaining({
          tenantId: "tenant-access-log-1",
          requests: 1,
        }),
      ]);

      const allLogs = [...logSpy.mock.calls, ...warnSpy.mock.calls].map((args) =>
        String(args[0] ?? ""),
      );
      const accessEntryRaw = allLogs.find((line) =>
        line.includes("/api/v1/test-body-limit/correlated"),
      );
      expect(accessEntryRaw).toBeDefined();
      const accessEntry = JSON.parse(accessEntryRaw!) as Record<string, unknown>;
      expect(accessEntry).toMatchObject({
        method: "GET",
        path: "/api/v1/test-body-limit/correlated",
        statusCode: 200,
        tenantId: "tenant-access-log-1",
        dbKey: "pool_02",
      });
      expect(accessEntryRaw).not.toContain("super-secret-jwt-value");
      expect(accessEntryRaw).not.toContain("do-not-log");
    } finally {
      await app.close();
      logSpy.mockRestore();
      warnSpy.mockRestore();
      if (prevAccessLog === undefined) {
        delete process.env["HTTP_ACCESS_LOG"];
      } else {
        process.env["HTTP_ACCESS_LOG"] = prevAccessLog;
      }
    }

    // Ensure shared suite metrics registry was also populated cleanly
    expect(metricsRegistry.getSnapshot().totalRequests).toBeGreaterThanOrEqual(3);
  });
});
