import { compareDecimal, roundMoney, toDecimal } from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export const PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY = "procurement.three_way_match";
export const CONTROLS_MAKER_CHECKER_SETTING_KEY = "controls.maker_checker";

export interface ThreeWayMatchConfig {
  readonly requireGrnBeforeBill: boolean;
  readonly tolerancePercent: string;
  readonly toleranceAmount: string;
}

export interface MakerCheckerConfig {
  readonly enabled: boolean;
  readonly enforcePurchaseApproval: boolean;
  readonly purchaseApprovalThreshold: string;
  readonly enforceStockAdjustmentApproval: boolean;
  readonly enforceStockCountApproval: boolean;
}

export const DEFAULT_THREE_WAY_MATCH_CONFIG: ThreeWayMatchConfig = {
  requireGrnBeforeBill: false,
  tolerancePercent: "0.00",
  toleranceAmount: "0.00",
};

export const DEFAULT_MAKER_CHECKER_CONFIG: MakerCheckerConfig = {
  enabled: false,
  enforcePurchaseApproval: true,
  purchaseApprovalThreshold: "0.00",
  enforceStockAdjustmentApproval: true,
  enforceStockCountApproval: true,
};

function parseDecimalSetting(
  raw: unknown,
  fieldPath: string,
  options: { readonly min: string; readonly max?: string },
): string {
  if (typeof raw !== "string" && typeof raw !== "number") {
    throw new ValidationDomainError(
      `${fieldPath} must be a non-negative decimal string with up to 2 fractional digits.`,
      "INVALID_SETTING_VALUE",
    );
  }
  const text = typeof raw === "number" ? String(raw) : raw.trim();
  if (!text) {
    throw new ValidationDomainError(
      `${fieldPath} must be a non-negative decimal string with up to 2 fractional digits.`,
      "INVALID_SETTING_VALUE",
    );
  }
  let dec: ReturnType<typeof toDecimal>;
  try {
    dec = toDecimal(text);
  } catch {
    throw new ValidationDomainError(
      `${fieldPath} must be a valid decimal value.`,
      "INVALID_SETTING_VALUE",
    );
  }
  if (!dec.isFinite()) {
    throw new ValidationDomainError(
      `${fieldPath} must be a finite decimal value.`,
      "INVALID_SETTING_VALUE",
    );
  }
  const rounded = toDecimal(roundMoney(dec, 2));
  if (!dec.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldPath} cannot have more than 2 fractional digits.`,
      "INVALID_SETTING_VALUE",
    );
  }
  if (rounded.lt(toDecimal(options.min))) {
    throw new ValidationDomainError(
      `${fieldPath} cannot be less than ${options.min}.`,
      "INVALID_SETTING_VALUE",
    );
  }
  if (options.max !== undefined && rounded.gt(toDecimal(options.max))) {
    throw new ValidationDomainError(
      `${fieldPath} cannot exceed ${options.max}.`,
      "INVALID_SETTING_VALUE",
    );
  }
  return rounded.toFixed(2);
}

function parseBooleanSetting(raw: unknown, fieldPath: string): boolean {
  if (typeof raw !== "boolean") {
    throw new ValidationDomainError(`${fieldPath} must be a boolean.`, "INVALID_SETTING_VALUE");
  }
  return raw;
}

export function normalizeThreeWayMatchSettingValue(
  value: Record<string, unknown>,
): ThreeWayMatchConfig {
  const requireGrnBeforeBill =
    value["requireGrnBeforeBill"] !== undefined
      ? parseBooleanSetting(
          value["requireGrnBeforeBill"],
          `${PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY}.requireGrnBeforeBill`,
        )
      : DEFAULT_THREE_WAY_MATCH_CONFIG.requireGrnBeforeBill;

  const tolerancePercent =
    value["tolerancePercent"] !== undefined
      ? parseDecimalSetting(
          value["tolerancePercent"],
          `${PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY}.tolerancePercent`,
          { min: "0.00", max: "100.00" },
        )
      : DEFAULT_THREE_WAY_MATCH_CONFIG.tolerancePercent;

  const toleranceAmount =
    value["toleranceAmount"] !== undefined
      ? parseDecimalSetting(
          value["toleranceAmount"],
          `${PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY}.toleranceAmount`,
          { min: "0.00" },
        )
      : DEFAULT_THREE_WAY_MATCH_CONFIG.toleranceAmount;

  return {
    requireGrnBeforeBill,
    tolerancePercent,
    toleranceAmount,
  };
}

export function parseThreeWayMatchConfig(
  raw: Record<string, unknown> | null | undefined,
): ThreeWayMatchConfig {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_THREE_WAY_MATCH_CONFIG;
  }
  try {
    return normalizeThreeWayMatchSettingValue(raw);
  } catch {
    return DEFAULT_THREE_WAY_MATCH_CONFIG;
  }
}

export function normalizeMakerCheckerSettingValue(
  value: Record<string, unknown>,
): MakerCheckerConfig {
  const enabled =
    value["enabled"] !== undefined
      ? parseBooleanSetting(value["enabled"], `${CONTROLS_MAKER_CHECKER_SETTING_KEY}.enabled`)
      : DEFAULT_MAKER_CHECKER_CONFIG.enabled;

  const enforcePurchaseApproval =
    value["enforcePurchaseApproval"] !== undefined
      ? parseBooleanSetting(
          value["enforcePurchaseApproval"],
          `${CONTROLS_MAKER_CHECKER_SETTING_KEY}.enforcePurchaseApproval`,
        )
      : DEFAULT_MAKER_CHECKER_CONFIG.enforcePurchaseApproval;

  const purchaseApprovalThreshold =
    value["purchaseApprovalThreshold"] !== undefined
      ? parseDecimalSetting(
          value["purchaseApprovalThreshold"],
          `${CONTROLS_MAKER_CHECKER_SETTING_KEY}.purchaseApprovalThreshold`,
          { min: "0.00" },
        )
      : DEFAULT_MAKER_CHECKER_CONFIG.purchaseApprovalThreshold;

  const enforceStockAdjustmentApproval =
    value["enforceStockAdjustmentApproval"] !== undefined
      ? parseBooleanSetting(
          value["enforceStockAdjustmentApproval"],
          `${CONTROLS_MAKER_CHECKER_SETTING_KEY}.enforceStockAdjustmentApproval`,
        )
      : DEFAULT_MAKER_CHECKER_CONFIG.enforceStockAdjustmentApproval;

  const enforceStockCountApproval =
    value["enforceStockCountApproval"] !== undefined
      ? parseBooleanSetting(
          value["enforceStockCountApproval"],
          `${CONTROLS_MAKER_CHECKER_SETTING_KEY}.enforceStockCountApproval`,
        )
      : DEFAULT_MAKER_CHECKER_CONFIG.enforceStockCountApproval;

  return {
    enabled,
    enforcePurchaseApproval,
    purchaseApprovalThreshold,
    enforceStockAdjustmentApproval,
    enforceStockCountApproval,
  };
}

export function parseMakerCheckerConfig(
  raw: Record<string, unknown> | null | undefined,
): MakerCheckerConfig {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_MAKER_CHECKER_CONFIG;
  }
  try {
    return normalizeMakerCheckerSettingValue(raw);
  } catch {
    return DEFAULT_MAKER_CHECKER_CONFIG;
  }
}

export function requiresPurchaseMakerChecker(
  config: MakerCheckerConfig,
  purchaseTotalAmount: string,
): boolean {
  if (!config.enabled || !config.enforcePurchaseApproval) {
    return false;
  }
  return compareDecimal(purchaseTotalAmount, config.purchaseApprovalThreshold) >= 0;
}

export function requiresStockAdjustmentMakerChecker(config: MakerCheckerConfig): boolean {
  return config.enabled && config.enforceStockAdjustmentApproval;
}

export function requiresStockCountMakerChecker(config: MakerCheckerConfig): boolean {
  return config.enabled && config.enforceStockCountApproval;
}
