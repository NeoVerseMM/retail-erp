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
import { ReportsController } from "./reports.controller.js";

const REPORT_HANDLERS = [
  "getOwnerDashboard",
  "getDashboard",
  "getSalesSummary",
  "getInventoryValuation",
  "getArAging",
  "getApAging",
  "getSupplierDues",
  "getExpensesReport",
  "getLoyaltyReport",
  "getProfitLoss",
  "getPurchasesSummary",
  "getCashFlow",
  "getStockMovements",
] as const;

function makeExecutionContext(
  handlerName: (typeof REPORT_HANDLERS)[number],
  ip = "198.51.100.10",
): { context: ExecutionContext; setHeader: ReturnType<typeof vi.fn> } {
  const handler = ReportsController.prototype[handlerName];
  const setHeader = vi.fn();
  const req = {
    method: "GET",
    originalUrl: `/api/v1/reports/${handlerName}`,
    url: `/api/v1/reports/${handlerName}`,
    headers: {},
    ip,
  } as unknown as Request;
  const res = { setHeader } as unknown as Response;

  const context = {
    getType: () => "http",
    getClass: () => ReportsController,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ExecutionContext;

  return { context, setHeader };
}

describe("ReportsController throttle and security metadata", () => {
  it("applies 20 req/min default @Throttle override to every report handler", () => {
    const reflector = new Reflector();

    for (const handlerName of REPORT_HANDLERS) {
      const handler = ReportsController.prototype[handlerName];
      const overrides = reflector.getAllAndOverride<ThrottleOverrides>(THROTTLE_METADATA_KEY, [
        handler,
        ReportsController,
      ]);

      expect(overrides, `Expected @Throttle metadata for ${handlerName}`).toEqual({
        default: { limit: 20, ttl: 60_000 },
      });
    }
  });

  it("preserves STAFF audience and reports.read RBAC permission metadata", () => {
    const reflector = new Reflector();

    expect(reflector.get(REQUIRED_AUDIENCE_KEY, ReportsController)).toEqual(["STAFF"]);
    expect(reflector.get(REQUIRED_PERMISSIONS_KEY, ReportsController)).toEqual(["reports.read"]);
  });

  it("enforces 20 req/min via IdentityThrottlerGuard and rejects the 21st request with 429", async () => {
    const guard = new IdentityThrottlerGuard(new Reflector());
    const { context, setHeader } = makeExecutionContext("getSalesSummary");

    for (let i = 0; i < 20; i += 1) {
      await expect(guard.canActivate(context)).resolves.toBe(true);
    }

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(RateLimitExceededException);
    expect(setHeader).toHaveBeenCalledWith("X-RateLimit-Limit", "20");
    expect(setHeader).toHaveBeenCalledWith("Retry-After", expect.any(String));
  });
});
