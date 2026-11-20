import { ServiceUnavailableException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import type { PrismaService } from "../../common/infrastructure/database/prisma.service.js";
import { HealthController } from "./health.controller.js";

describe("HealthController", () => {
  it("returns ok liveness and readiness payloads when DB is ready", async () => {
    const mockPrisma = {
      checkReadiness: async () => true,
    } as unknown as PrismaService;
    const controller = new HealthController(mockPrisma);

    const liveness = controller.getHealth();
    const readiness = await controller.getReadiness();

    expect(liveness.status).toBe("ok");
    expect(liveness.service).toBe("retail-erp-api");
    expect(Number.isNaN(Date.parse(liveness.timestamp))).toBe(false);
    expect(readiness.status).toBe("ok");
  });

  it("throws 503 ServiceUnavailableException when DB is unreachable", async () => {
    const mockPrisma = {
      checkReadiness: async () => false,
    } as unknown as PrismaService;
    const controller = new HealthController(mockPrisma);

    await expect(controller.getReadiness()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
