import type { components } from "@retail-erp/api-client";

export type PaymentMethodSettingDto = components["schemas"]["PaymentMethodSettingDto"];
export type ConfigurablePaymentMethodCode = PaymentMethodSettingDto["method"];

export const CONFIGURABLE_PAYMENT_METHODS: readonly ConfigurablePaymentMethodCode[] = [
  "CASH",
  "MMQR",
  "KPAY",
  "BANK_TRANSFER",
  "CARD",
  "CREDIT_NOTE",
  "OTHER",
] as const;

export const PAYMENT_METHOD_LABEL_MAX_LENGTH = 40;

export const DEFAULT_PAYMENT_METHODS: readonly PaymentMethodSettingDto[] =
  CONFIGURABLE_PAYMENT_METHODS.map((method) => ({
    method,
    enabled: true,
    label: "",
  }));

export function normalizePaymentMethodsList(
  items?: readonly PaymentMethodSettingDto[] | null,
): readonly PaymentMethodSettingDto[] {
  if (!items || items.length === 0) {
    return DEFAULT_PAYMENT_METHODS.map((item) => ({ ...item }));
  }
  const byMethod = new Map<ConfigurablePaymentMethodCode, PaymentMethodSettingDto>();
  for (const item of items) {
    if (!CONFIGURABLE_PAYMENT_METHODS.includes(item.method)) {
      continue;
    }
    byMethod.set(item.method, {
      method: item.method,
      enabled: item.method === "CASH" ? true : Boolean(item.enabled),
      label: typeof item.label === "string" ? item.label : "",
    });
  }
  return CONFIGURABLE_PAYMENT_METHODS.map(
    (method) => byMethod.get(method) ?? { method, enabled: true, label: "" },
  );
}

export function isTenantPaymentMethodEnabled(
  items: readonly PaymentMethodSettingDto[] | null | undefined,
  method: string,
): boolean {
  if (method === "CASH" || method === "LOYALTY") {
    return true;
  }
  if (!items || items.length === 0) {
    return true;
  }
  const match = items.find((item) => item.method === method);
  return match ? Boolean(match.enabled) : true;
}

export function resolveTenantPaymentMethodLabel(
  items: readonly PaymentMethodSettingDto[] | null | undefined,
  method: string,
  defaultLabel: string,
): string {
  if (!items || items.length === 0) {
    return defaultLabel;
  }
  const match = items.find((item) => item.method === method);
  const custom = match?.label?.trim() ?? "";
  return custom.length > 0 ? custom : defaultLabel;
}

export function filterEnabledPaymentMethods<T extends string>(
  candidates: readonly T[],
  items: readonly PaymentMethodSettingDto[] | null | undefined,
): readonly T[] {
  const filtered = candidates.filter((method) => isTenantPaymentMethodEnabled(items, method));
  return filtered.length > 0 ? filtered : (["CASH"] as unknown as readonly T[]);
}

export function hasCustomPaymentMethodChanges(items: readonly PaymentMethodSettingDto[]): boolean {
  return items.some((item) => !item.enabled || item.label.trim().length > 0);
}

export function getCustomPaymentMethodLabel(
  items: readonly PaymentMethodSettingDto[] | null | undefined,
  method: string,
): string | null {
  if (!items || items.length === 0) {
    return null;
  }
  const match = items.find((item) => item.method === method);
  const trimmed = match?.label?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}
