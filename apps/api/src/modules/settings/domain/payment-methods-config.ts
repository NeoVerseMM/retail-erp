import { normalizeBilingualText } from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export const PAYMENT_METHODS_SETTING_KEY = "payments.methods";

export const CONFIGURABLE_PAYMENT_METHODS = [
  "CASH",
  "MMQR",
  "KPAY",
  "BANK_TRANSFER",
  "CARD",
  "CREDIT_NOTE",
  "OTHER",
] as const;

export type ConfigurablePaymentMethodCode = (typeof CONFIGURABLE_PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL_MAX_LENGTH = 40;

export interface PaymentMethodConfigItem {
  readonly method: ConfigurablePaymentMethodCode;
  readonly enabled: boolean;
  readonly label: string;
}

const CONFIGURABLE_METHOD_SET = new Set<string>(CONFIGURABLE_PAYMENT_METHODS);

export const DEFAULT_PAYMENT_METHODS_CONFIG: readonly PaymentMethodConfigItem[] =
  CONFIGURABLE_PAYMENT_METHODS.map((method) => ({
    method,
    enabled: true,
    label: "",
  }));

function validateLabel(method: ConfigurablePaymentMethodCode, raw: unknown): string {
  if (raw === undefined || raw === null) {
    return "";
  }
  if (typeof raw !== "string") {
    throw new ValidationDomainError(
      `payments.methods[${method}].label must be a string.`,
      "INVALID_SETTING_VALUE",
    );
  }
  const normalized = normalizeBilingualText(raw);
  if (normalized.length > PAYMENT_METHOD_LABEL_MAX_LENGTH) {
    throw new ValidationDomainError(
      `payments.methods[${method}].label must be at most ${PAYMENT_METHOD_LABEL_MAX_LENGTH} characters.`,
      "INVALID_SETTING_VALUE",
    );
  }
  return normalized;
}

function validateConfigArray(
  items: unknown,
  existingMap?: ReadonlyMap<ConfigurablePaymentMethodCode, PaymentMethodConfigItem>,
): readonly PaymentMethodConfigItem[] {
  if (!Array.isArray(items)) {
    throw new ValidationDomainError(
      "payments.methods must contain a methods array.",
      "INVALID_SETTING_VALUE",
    );
  }
  if (items.length === 0 || items.length > CONFIGURABLE_PAYMENT_METHODS.length) {
    throw new ValidationDomainError(
      `payments.methods must contain between 1 and ${CONFIGURABLE_PAYMENT_METHODS.length} entries.`,
      "INVALID_SETTING_VALUE",
    );
  }

  const overrides = new Map<ConfigurablePaymentMethodCode, PaymentMethodConfigItem>();

  for (const rawItem of items) {
    if (typeof rawItem !== "object" || rawItem === null || Array.isArray(rawItem)) {
      throw new ValidationDomainError(
        "Each payment method entry must be an object.",
        "INVALID_SETTING_VALUE",
      );
    }
    const obj = rawItem as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      if (key !== "method" && key !== "enabled" && key !== "label") {
        throw new ValidationDomainError(
          `Unknown field "${key}" in payment method configuration.`,
          "INVALID_SETTING_VALUE",
        );
      }
    }

    const rawMethod = obj["method"];
    if (typeof rawMethod !== "string" || !CONFIGURABLE_METHOD_SET.has(rawMethod)) {
      throw new ValidationDomainError(
        `Unsupported configurable payment method "${String(rawMethod)}".`,
        "INVALID_SETTING_VALUE",
      );
    }
    const method = rawMethod as ConfigurablePaymentMethodCode;
    if (overrides.has(method)) {
      throw new ValidationDomainError(
        `Duplicate payment method entry "${method}".`,
        "INVALID_SETTING_VALUE",
      );
    }

    const prev = existingMap?.get(method);
    const rawEnabled = obj["enabled"] !== undefined ? obj["enabled"] : (prev?.enabled ?? true);
    if (typeof rawEnabled !== "boolean") {
      throw new ValidationDomainError(
        `payments.methods[${method}].enabled must be a boolean.`,
        "INVALID_SETTING_VALUE",
      );
    }
    if (method === "CASH" && !rawEnabled) {
      throw new ValidationDomainError(
        "CASH payment method cannot be disabled.",
        "INVALID_SETTING_VALUE",
      );
    }

    const label =
      obj["label"] !== undefined ? validateLabel(method, obj["label"]) : (prev?.label ?? "");

    overrides.set(method, {
      method,
      enabled: rawEnabled,
      label,
    });
  }

  return CONFIGURABLE_PAYMENT_METHODS.map((method) => {
    const updated = overrides.get(method);
    if (updated) {
      return updated;
    }
    const prev = existingMap?.get(method);
    return prev ?? { method, enabled: true, label: "" };
  });
}

/**
 * Validates a `"payments.methods"` JSON setting object (`{ methods: [...] }`).
 */
export function normalizePaymentMethodsSettingValue(raw: unknown): {
  readonly methods: readonly PaymentMethodConfigItem[];
} {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new ValidationDomainError(
      "payments.methods must be a JSON object with a methods array.",
      "INVALID_SETTING_VALUE",
    );
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key !== "methods") {
      throw new ValidationDomainError(
        `Unknown field "${key}" in payments.methods setting.`,
        "INVALID_SETTING_VALUE",
      );
    }
  }
  return {
    methods: validateConfigArray(obj["methods"]),
  };
}

/**
 * Merges and validates a partial or full `paymentMethods` array patch over existing state.
 */
export function mergeAndValidatePaymentMethods(
  existing: readonly PaymentMethodConfigItem[],
  patchItems: unknown,
): readonly PaymentMethodConfigItem[] {
  const existingMap = new Map<ConfigurablePaymentMethodCode, PaymentMethodConfigItem>(
    existing.map((item) => [item.method, item]),
  );
  return validateConfigArray(patchItems, existingMap);
}

/**
 * Safely parses stored `"payments.methods"` JSON from DB without throwing on legacy/missing rows.
 */
export function parsePaymentMethodsConfig(raw: unknown): readonly PaymentMethodConfigItem[] {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return DEFAULT_PAYMENT_METHODS_CONFIG.map((item) => ({ ...item }));
  }
  const obj = raw as Record<string, unknown>;
  const rawMethods = obj["methods"];
  if (!Array.isArray(rawMethods)) {
    return DEFAULT_PAYMENT_METHODS_CONFIG.map((item) => ({ ...item }));
  }

  const byMethod = new Map<ConfigurablePaymentMethodCode, PaymentMethodConfigItem>();
  for (const entry of rawMethods) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      continue;
    }
    const rec = entry as Record<string, unknown>;
    const method = rec["method"];
    if (typeof method !== "string" || !CONFIGURABLE_METHOD_SET.has(method)) {
      continue;
    }
    const typedMethod = method as ConfigurablePaymentMethodCode;
    const enabled =
      typedMethod === "CASH" ? true : typeof rec["enabled"] === "boolean" ? rec["enabled"] : true;
    const rawLabel = typeof rec["label"] === "string" ? normalizeBilingualText(rec["label"]) : "";
    const label = rawLabel.slice(0, PAYMENT_METHOD_LABEL_MAX_LENGTH);
    byMethod.set(typedMethod, { method: typedMethod, enabled, label });
  }

  return CONFIGURABLE_PAYMENT_METHODS.map(
    (method) => byMethod.get(method) ?? { method, enabled: true, label: "" },
  );
}

/**
 * Checks whether a payment method code is enabled for new transactions.
 * `CASH` is always enabled; `LOYALTY` is governed by the loyalty program setting.
 */
export function isPaymentMethodEnabled(
  config: readonly PaymentMethodConfigItem[],
  method: string,
): boolean {
  if (method === "CASH" || method === "LOYALTY") {
    return true;
  }
  const found = config.find((item) => item.method === method);
  return found ? found.enabled : true;
}
