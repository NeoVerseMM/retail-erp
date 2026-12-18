import "reflect-metadata";
import type { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import type { PlatformBillingService } from "../application/platform-billing.service.js";
import { ScheduledBillingSweepController } from "./scheduled-billing-sweep.controller.js";

const VALID_TOKEN = "sweep-token-0123456789-abcdefghijklmnop";

function createController(token: string | undefined) {
  const runScheduledLifecycleSweep = vi.fn(async (dryRun: boolean) => ({
    dryRun,
    evaluatedAt: new Date("2026-12-18T00:00:00.000Z"),
    scannedSubscriptionsCount: 3,
    markedPastDueCount: 1,
    suspendedCount: 0,
    markedOverdueInvoicesCount: 2,
    transitions: [],
  }));
  const controller = new ScheduledBillingSweepController(
    { runScheduledLifecycleSweep } as unknown as PlatformBillingService,
    { get: (key: string) => (key === "BILLING_SWEEP_TOKEN" ? token : undefined) } as ConfigService,
  );
  return { controller, runScheduledLifecycleSweep };
}

describe("ScheduledBillingSweepController", () => {
  it("is disabled (404) when no sweep token is configured or the token is too short", async () => {
    for (const token of [undefined, "", "short-token"]) {
      const { controller, runScheduledLifecycleSweep } = createController(token);
      await expect(
        controller.runScheduledSweep(`Bearer ${VALID_TOKEN}`, { dryRun: false }),
      ).rejects.toMatchObject({ status: 404 });
      expect(runScheduledLifecycleSweep).not.toHaveBeenCalled();
    }
  });

  it("rejects missing, malformed, or wrong bearer credentials with 401 and never runs the sweep", async () => {
    const { controller, runScheduledLifecycleSweep } = createController(VALID_TOKEN);
    for (const header of [
      undefined,
      "",
      "Bearer ",
      "Basic abc",
      `Bearer ${VALID_TOKEN}x`,
      VALID_TOKEN,
    ]) {
      await expect(controller.runScheduledSweep(header, { dryRun: false })).rejects.toMatchObject({
        status: 401,
      });
    }
    expect(runScheduledLifecycleSweep).not.toHaveBeenCalled();
  });

  it("runs the sweep for a valid token, honouring dry-run, and returns the ISO DTO", async () => {
    const { controller, runScheduledLifecycleSweep } = createController(VALID_TOKEN);

    const dry = await controller.runScheduledSweep(`Bearer ${VALID_TOKEN}`, { dryRun: true });
    expect(runScheduledLifecycleSweep).toHaveBeenLastCalledWith(
      true,
      expect.stringMatching(/^sweep-/),
    );
    expect(dry).toMatchObject({
      dryRun: true,
      evaluatedAt: "2026-12-18T00:00:00.000Z",
      markedOverdueInvoicesCount: 2,
    });

    await controller.runScheduledSweep(`bearer ${VALID_TOKEN}`, {});
    expect(runScheduledLifecycleSweep).toHaveBeenLastCalledWith(false, expect.any(String));
  });
});
