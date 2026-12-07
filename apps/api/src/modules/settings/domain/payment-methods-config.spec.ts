import { describe, expect, it } from "vitest";
import {
  CONFIGURABLE_PAYMENT_METHODS,
  DEFAULT_PAYMENT_METHODS_CONFIG,
  isPaymentMethodEnabled,
  mergeAndValidatePaymentMethods,
  normalizePaymentMethodsSettingValue,
  parsePaymentMethodsConfig,
} from "./payment-methods-config.js";

describe("payment-methods-config domain rules", () => {
  it("normalizes valid payments.methods settings and fills omitted defaults in canonical order", () => {
    const normalized = normalizePaymentMethodsSettingValue({
      methods: [
        { method: "BANK_TRANSFER", enabled: true, label: "  AYA Pay / CB Pay  " },
        { method: "CARD", enabled: false, label: "" },
        { method: "MMQR", enabled: false },
      ],
    });

    expect(normalized.methods.map((m) => m.method)).toEqual([...CONFIGURABLE_PAYMENT_METHODS]);
    expect(normalized.methods.find((m) => m.method === "CASH")).toEqual({
      method: "CASH",
      enabled: true,
      label: "",
    });
    expect(normalized.methods.find((m) => m.method === "BANK_TRANSFER")).toEqual({
      method: "BANK_TRANSFER",
      enabled: true,
      label: "AYA Pay / CB Pay",
    });
    expect(normalized.methods.find((m) => m.method === "CARD")).toEqual({
      method: "CARD",
      enabled: false,
      label: "",
    });
    expect(normalized.methods.find((m) => m.method === "MMQR")).toEqual({
      method: "MMQR",
      enabled: false,
      label: "",
    });
  });

  it("rejects disabling CASH, duplicate entries, unknown methods, or over-length labels", () => {
    expect(() =>
      normalizePaymentMethodsSettingValue({
        methods: [{ method: "CASH", enabled: false }],
      }),
    ).toThrowError(/CASH payment method cannot be disabled/);

    expect(() =>
      normalizePaymentMethodsSettingValue({
        methods: [
          { method: "KPAY", enabled: false },
          { method: "KPAY", enabled: true },
        ],
      }),
    ).toThrowError(/Duplicate payment method/);

    expect(() =>
      normalizePaymentMethodsSettingValue({
        methods: [{ method: "CRYPTO", enabled: true }],
      }),
    ).toThrowError(/Unsupported configurable payment method/);

    expect(() =>
      normalizePaymentMethodsSettingValue({
        methods: [{ method: "KPAY", enabled: true, label: "A".repeat(41) }],
      }),
    ).toThrowError(/at most 40 characters/);
  });

  it("merges partial updates over existing config and parses legacy/malformed DB JSON safely", () => {
    const first = mergeAndValidatePaymentMethods(DEFAULT_PAYMENT_METHODS_CONFIG, [
      { method: "KPAY", enabled: false, label: "KBZPay Direct" },
    ]);
    const second = mergeAndValidatePaymentMethods(first, [
      { method: "CARD", enabled: false, label: "Visa / MPU" },
    ]);

    expect(second.find((m) => m.method === "KPAY")).toEqual({
      method: "KPAY",
      enabled: false,
      label: "KBZPay Direct",
    });
    expect(second.find((m) => m.method === "CARD")).toEqual({
      method: "CARD",
      enabled: false,
      label: "Visa / MPU",
    });

    const parsedFallback = parsePaymentMethodsConfig(null);
    expect(parsedFallback).toEqual(DEFAULT_PAYMENT_METHODS_CONFIG);

    const parsedLegacyCashDisabled = parsePaymentMethodsConfig({
      methods: [{ method: "CASH", enabled: false, label: "  ငွေသား  " }],
    });
    expect(parsedLegacyCashDisabled.find((m) => m.method === "CASH")).toEqual({
      method: "CASH",
      enabled: true,
      label: "ငွေသား",
    });

    expect(isPaymentMethodEnabled(second, "CASH")).toBe(true);
    expect(isPaymentMethodEnabled(second, "LOYALTY")).toBe(true);
    expect(isPaymentMethodEnabled(second, "KPAY")).toBe(false);
    expect(isPaymentMethodEnabled(second, "MMQR")).toBe(true);
  });
});
