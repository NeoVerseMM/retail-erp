import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  DEFAULT_MAKER_CHECKER_CONFIG,
  DEFAULT_THREE_WAY_MATCH_CONFIG,
  normalizeMakerCheckerSettingValue,
  normalizeThreeWayMatchSettingValue,
  parseMakerCheckerConfig,
  parseThreeWayMatchConfig,
  requiresPurchaseMakerChecker,
  requiresStockAdjustmentMakerChecker,
  requiresStockCountMakerChecker,
} from "./internal-controls-config.js";

describe("internal-controls-config", () => {
  it("returns safe backwards-compatible defaults when settings are absent", () => {
    expect(parseThreeWayMatchConfig(null)).toEqual(DEFAULT_THREE_WAY_MATCH_CONFIG);
    expect(parseMakerCheckerConfig(undefined)).toEqual(DEFAULT_MAKER_CHECKER_CONFIG);
  });

  it("normalizes valid three-way match settings with exact 2dp decimals", () => {
    expect(
      normalizeThreeWayMatchSettingValue({
        requireGrnBeforeBill: true,
        tolerancePercent: "2.5",
        toleranceAmount: "1500",
      }),
    ).toEqual({
      requireGrnBeforeBill: true,
      tolerancePercent: "2.50",
      toleranceAmount: "1500.00",
    });
  });

  it("rejects invalid three-way match bounds and excess precision", () => {
    expect(() =>
      normalizeThreeWayMatchSettingValue({
        requireGrnBeforeBill: true,
        tolerancePercent: "100.01",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      normalizeThreeWayMatchSettingValue({
        toleranceAmount: "-1",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      normalizeThreeWayMatchSettingValue({
        tolerancePercent: "1.234",
      }),
    ).toThrow(ValidationDomainError);
  });

  it("normalizes maker-checker settings and evaluates purchase thresholds accurately", () => {
    const config = normalizeMakerCheckerSettingValue({
      enabled: true,
      enforcePurchaseApproval: true,
      purchaseApprovalThreshold: "500000",
      enforceStockAdjustmentApproval: true,
      enforceStockCountApproval: false,
    });

    expect(config).toEqual({
      enabled: true,
      enforcePurchaseApproval: true,
      purchaseApprovalThreshold: "500000.00",
      enforceStockAdjustmentApproval: true,
      enforceStockCountApproval: false,
    });

    expect(requiresPurchaseMakerChecker(config, "499999.99")).toBe(false);
    expect(requiresPurchaseMakerChecker(config, "500000.00")).toBe(true);
    expect(requiresPurchaseMakerChecker(config, "750000.00")).toBe(true);
    expect(requiresStockAdjustmentMakerChecker(config)).toBe(true);
    expect(requiresStockCountMakerChecker(config)).toBe(false);
  });

  it("disables all maker-checker gates when top-level enabled is false", () => {
    const config = normalizeMakerCheckerSettingValue({
      enabled: false,
      enforcePurchaseApproval: true,
      purchaseApprovalThreshold: "0.00",
      enforceStockAdjustmentApproval: true,
      enforceStockCountApproval: true,
    });

    expect(requiresPurchaseMakerChecker(config, "99999999.00")).toBe(false);
    expect(requiresStockAdjustmentMakerChecker(config)).toBe(false);
    expect(requiresStockCountMakerChecker(config)).toBe(false);
  });
});
