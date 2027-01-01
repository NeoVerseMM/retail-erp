import { describe, expect, it } from "vitest";
import {
  DEFAULT_CASH_OPERATIONS_CONFIG,
  normalizeCashOperationsSettingValue,
  parseCashOperationsConfig,
} from "./cash-operations-config.js";

describe("cash-operations-config", () => {
  it("returns sensible single-drawer-friendly defaults", () => {
    expect(parseCashOperationsConfig(null)).toEqual(DEFAULT_CASH_OPERATIONS_CONFIG);
    expect(DEFAULT_CASH_OPERATIONS_CONFIG).toEqual({
      blindCloseForCashiers: false,
      defaultCloseReason: "END_OF_DAY",
      singleDrawerQuickMode: true,
    });
  });

  it("normalizes valid payloads and rejects invalid enum or boolean values", () => {
    expect(
      normalizeCashOperationsSettingValue({
        blindCloseForCashiers: true,
        defaultCloseReason: "handover",
        singleDrawerQuickMode: false,
      }),
    ).toEqual({
      blindCloseForCashiers: true,
      defaultCloseReason: "HANDOVER",
      singleDrawerQuickMode: false,
    });

    expect(() => normalizeCashOperationsSettingValue({ defaultCloseReason: "SHIFT_SWAP" })).toThrow(
      /END_OF_DAY or HANDOVER/,
    );

    expect(() => normalizeCashOperationsSettingValue({ blindCloseForCashiers: "yes" })).toThrow(
      /must be a boolean/,
    );
  });
});
