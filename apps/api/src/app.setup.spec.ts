import { Body, Controller, Module, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureApp } from "./app.setup.js";

@Controller("test-body-limit")
class TestBodyLimitController {
  @Post()
  echo(@Body() body: Record<string, unknown>): { readonly length: number } {
    const value = typeof body["payload"] === "string" ? body["payload"] : "";
    return { length: value.length };
  }
}

@Module({
  controllers: [TestBodyLimitController],
})
class TestBodyLimitModule {}

describe("configureApp JSON body limit", () => {
  let closeApp: (() => Promise<void>) | undefined;
  let httpServer: unknown;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [TestBodyLimitModule],
    }).compile();

    const app = moduleRef.createNestApplication();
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
  });
});
