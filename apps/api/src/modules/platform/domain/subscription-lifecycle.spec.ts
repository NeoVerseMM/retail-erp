import { describe, expect, it } from "vitest";
import {
  addBillingCycle,
  computeDefaultSubscriptionEndsAt,
  determineLifecycleTransition,
  evaluateSubscriptionNotice,
  resolvePlanCycleAmount,
} from "./subscription-lifecycle.js";

describe("subscription-lifecycle domain rules", () => {
  it("computes UTC month-end safe billing cycle extensions", () => {
    const jan31 = new Date("2026-01-31T00:00:00.000Z");
    expect(addBillingCycle(jan31, "MONTHLY").toISOString()).toBe("2026-02-28T00:00:00.000Z");
    expect(addBillingCycle(jan31, "ANNUAL").toISOString()).toBe("2027-01-31T00:00:00.000Z");
  });

  it("computes default endsAt for TRIAL and ACTIVE plans", () => {
    const start = new Date("2026-12-01T00:00:00.000Z");
    expect(computeDefaultSubscriptionEndsAt(start, "TRIAL", "MONTHLY", 14)?.toISOString()).toBe(
      "2026-12-15T00:00:00.000Z",
    );
    expect(computeDefaultSubscriptionEndsAt(start, "ACTIVE", "MONTHLY")?.toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
    expect(computeDefaultSubscriptionEndsAt(start, "ACTIVE", "ANNUAL")?.toISOString()).toBe(
      "2027-12-01T00:00:00.000Z",
    );
    expect(computeDefaultSubscriptionEndsAt(start, "SUSPENDED", "MONTHLY")).toBeNull();
  });

  it("uses exact decimal arithmetic for monthly and annual prices", () => {
    expect(resolvePlanCycleAmount("29000.00", null, "MONTHLY")).toBe("29000.00");
    expect(resolvePlanCycleAmount("29000.00", null, "ANNUAL")).toBe("348000.00");
    expect(resolvePlanCycleAmount("29000.00", "290000.00", "ANNUAL")).toBe("290000.00");
  });

  it("determines TRIAL/ACTIVE -> PAST_DUE -> SUSPENDED lifecycle transitions accurately", () => {
    const now = new Date("2026-12-20T00:00:00.000Z");
    expect(
      determineLifecycleTransition(
        {
          status: "ACTIVE",
          endsAt: new Date("2026-12-25T00:00:00.000Z"),
          gracePeriodDays: 7,
          pastDueSince: null,
        },
        now,
      ),
    ).toBe("NO_CHANGE");

    expect(
      determineLifecycleTransition(
        {
          status: "TRIAL",
          endsAt: new Date("2026-12-18T00:00:00.000Z"),
          gracePeriodDays: 7,
          pastDueSince: null,
        },
        now,
      ),
    ).toBe("MARK_PAST_DUE");

    expect(
      determineLifecycleTransition(
        {
          status: "ACTIVE",
          endsAt: new Date("2026-12-10T00:00:00.000Z"),
          gracePeriodDays: 7,
          pastDueSince: null,
        },
        now,
      ),
    ).toBe("SUSPEND");

    expect(
      determineLifecycleTransition(
        {
          status: "PAST_DUE",
          endsAt: new Date("2026-12-10T00:00:00.000Z"),
          gracePeriodDays: 7,
          pastDueSince: new Date("2026-12-12T00:00:00.000Z"),
        },
        now,
      ),
    ).toBe("SUSPEND");

    expect(
      determineLifecycleTransition(
        {
          status: "PAST_DUE",
          endsAt: new Date("2026-12-15T00:00:00.000Z"),
          gracePeriodDays: 7,
          pastDueSince: new Date("2026-12-15T00:00:00.000Z"),
        },
        now,
      ),
    ).toBe("NO_CHANGE");
  });

  it("evaluates renewal notice warning levels and remaining grace days", () => {
    const now = new Date("2026-12-20T00:00:00.000Z");

    const healthy = evaluateSubscriptionNotice(
      {
        status: "ACTIVE",
        endsAt: new Date("2027-01-10T00:00:00.000Z"),
        gracePeriodDays: 7,
        pastDueSince: null,
      },
      now,
    );
    expect(healthy.warningLevel).toBe("NONE");
    expect(healthy.daysUntilExpiry).toBe(21);

    const expiring = evaluateSubscriptionNotice(
      {
        status: "TRIAL",
        endsAt: new Date("2026-12-24T00:00:00.000Z"),
        gracePeriodDays: 7,
        pastDueSince: null,
      },
      now,
    );
    expect(expiring.warningLevel).toBe("EXPIRING_SOON");
    expect(expiring.daysUntilExpiry).toBe(4);

    const pastDue = evaluateSubscriptionNotice(
      {
        status: "PAST_DUE",
        endsAt: new Date("2026-12-18T00:00:00.000Z"),
        gracePeriodDays: 7,
        pastDueSince: new Date("2026-12-18T00:00:00.000Z"),
      },
      now,
    );
    expect(pastDue.warningLevel).toBe("PAST_DUE");
    expect(pastDue.graceDaysRemaining).toBe(5);
  });
});
