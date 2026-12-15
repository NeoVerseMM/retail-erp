import "reflect-metadata";
import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  REQUIRED_AUDIENCE_KEY,
  REQUIRED_PERMISSIONS_KEY,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { IdentityThrottlerGuard } from "../../../common/presentation/guards/identity-throttler.guard.js";
import {
  RateLimitExceededException,
  THROTTLE_METADATA_KEY,
  type ThrottleOverrides,
} from "../../../common/presentation/guards/throttle.decorator.js";
import { ImportsController } from "./imports.controller.js";

function makeExecutionContext(
  handlerName: "preview" | "commit" | "listBatches" | "getBatch",
  method: "GET" | "POST",
  url: string,
  ip = "198.51.100.20",
): { context: ExecutionContext; setHeader: ReturnType<typeof vi.fn> } {
  const handler = ImportsController.prototype[handlerName];
  const setHeader = vi.fn();
  const req = {
    method,
    originalUrl: url,
    url,
    headers: {},
    ip,
  } as unknown as Request;
  const res = { setHeader } as unknown as Response;

  const context = {
    getType: () => "http",
    getClass: () => ImportsController,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ExecutionContext;

  return { context, setHeader };
}

describe("ImportsController throttle and security metadata", () => {
  it("applies 10 req/min on preview, 5 req/min on commit, and leaves read queries unthrottled below global default", () => {
    const reflector = new Reflector();

    const previewThrottle = reflector.getAllAndOverride<ThrottleOverrides>(THROTTLE_METADATA_KEY, [
      ImportsController.prototype.preview,
      ImportsController,
    ]);
    const commitThrottle = reflector.getAllAndOverride<ThrottleOverrides>(THROTTLE_METADATA_KEY, [
      ImportsController.prototype.commit,
      ImportsController,
    ]);
    const listThrottle = reflector.getAllAndOverride<ThrottleOverrides>(THROTTLE_METADATA_KEY, [
      ImportsController.prototype.listBatches,
      ImportsController,
    ]);
    const getThrottle = reflector.getAllAndOverride<ThrottleOverrides>(THROTTLE_METADATA_KEY, [
      ImportsController.prototype.getBatch,
      ImportsController,
    ]);

    expect(previewThrottle).toEqual({ default: { limit: 10, ttl: 60_000 } });
    expect(commitThrottle).toEqual({ default: { limit: 5, ttl: 60_000 } });
    expect(listThrottle).toBeUndefined();
    expect(getThrottle).toBeUndefined();
  });

  it("preserves STAFF audience and settings.read RBAC permission metadata on read handlers", () => {
    const reflector = new Reflector();

    expect(reflector.get(REQUIRED_AUDIENCE_KEY, ImportsController)).toEqual(["STAFF"]);
    expect(
      reflector.get(REQUIRED_PERMISSIONS_KEY, ImportsController.prototype.listBatches),
    ).toEqual(["settings.read"]);
    expect(reflector.get(REQUIRED_PERMISSIONS_KEY, ImportsController.prototype.getBatch)).toEqual([
      "settings.read",
    ]);
  });

  it("enforces 10 req/min on preview and 5 req/min on commit via IdentityThrottlerGuard", async () => {
    const guard = new IdentityThrottlerGuard(new Reflector());
    const previewCtx = makeExecutionContext("preview", "POST", "/api/v1/imports/excel/preview");
    const commitCtx = makeExecutionContext("commit", "POST", "/api/v1/imports/excel/commit");

    for (let i = 0; i < 10; i += 1) {
      await expect(guard.canActivate(previewCtx.context)).resolves.toBe(true);
    }
    await expect(guard.canActivate(previewCtx.context)).rejects.toBeInstanceOf(
      RateLimitExceededException,
    );
    expect(previewCtx.setHeader).toHaveBeenCalledWith("X-RateLimit-Limit", "10");

    for (let i = 0; i < 5; i += 1) {
      await expect(guard.canActivate(commitCtx.context)).resolves.toBe(true);
    }
    await expect(guard.canActivate(commitCtx.context)).rejects.toBeInstanceOf(
      RateLimitExceededException,
    );
    expect(commitCtx.setHeader).toHaveBeenCalledWith("X-RateLimit-Limit", "5");
  });
});
