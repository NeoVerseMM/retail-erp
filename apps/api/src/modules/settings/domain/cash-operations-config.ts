import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export const CASH_OPERATIONS_SETTING_KEY = "cash.operations";

export type DefaultCloseReasonSettingValue = "END_OF_DAY" | "HANDOVER";

export interface CashOperationsConfig {
  readonly blindCloseForCashiers: boolean;
  readonly defaultCloseReason: DefaultCloseReasonSettingValue;
  readonly singleDrawerQuickMode: boolean;
}

export const DEFAULT_CASH_OPERATIONS_CONFIG: CashOperationsConfig = {
  blindCloseForCashiers: false,
  defaultCloseReason: "END_OF_DAY",
  singleDrawerQuickMode: true,
};

function parseBooleanField(raw: unknown, fieldPath: string): boolean {
  if (typeof raw !== "boolean") {
    throw new ValidationDomainError(`${fieldPath} must be a boolean.`, "INVALID_SETTING_VALUE");
  }
  return raw;
}

export function normalizeCashOperationsSettingValue(
  value: Record<string, unknown>,
): CashOperationsConfig {
  const blindCloseForCashiers =
    value["blindCloseForCashiers"] !== undefined
      ? parseBooleanField(
          value["blindCloseForCashiers"],
          `${CASH_OPERATIONS_SETTING_KEY}.blindCloseForCashiers`,
        )
      : DEFAULT_CASH_OPERATIONS_CONFIG.blindCloseForCashiers;

  let defaultCloseReason: DefaultCloseReasonSettingValue =
    DEFAULT_CASH_OPERATIONS_CONFIG.defaultCloseReason;
  if (value["defaultCloseReason"] !== undefined) {
    const rawReason =
      typeof value["defaultCloseReason"] === "string"
        ? value["defaultCloseReason"].trim().toUpperCase()
        : "";
    if (rawReason !== "END_OF_DAY" && rawReason !== "HANDOVER") {
      throw new ValidationDomainError(
        `${CASH_OPERATIONS_SETTING_KEY}.defaultCloseReason must be END_OF_DAY or HANDOVER.`,
        "INVALID_SETTING_VALUE",
      );
    }
    defaultCloseReason = rawReason;
  }

  const singleDrawerQuickMode =
    value["singleDrawerQuickMode"] !== undefined
      ? parseBooleanField(
          value["singleDrawerQuickMode"],
          `${CASH_OPERATIONS_SETTING_KEY}.singleDrawerQuickMode`,
        )
      : DEFAULT_CASH_OPERATIONS_CONFIG.singleDrawerQuickMode;

  return {
    blindCloseForCashiers,
    defaultCloseReason,
    singleDrawerQuickMode,
  };
}

export function parseCashOperationsConfig(
  raw: Record<string, unknown> | null | undefined,
): CashOperationsConfig {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_CASH_OPERATIONS_CONFIG;
  }
  try {
    return normalizeCashOperationsSettingValue(raw);
  } catch {
    return DEFAULT_CASH_OPERATIONS_CONFIG;
  }
}
