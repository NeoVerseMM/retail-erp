import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAYMENT_METHODS,
  filterEnabledPaymentMethods,
  hasCustomPaymentMethodChanges,
  isTenantPaymentMethodEnabled,
  normalizePaymentMethodsList,
  resolveTenantPaymentMethodLabel,
} from "./payment-methods-helpers";

describe("payment-methods-helpers", () => {
  it("normalizes partial configs in canonical order and keeps CASH enabled", () => {
    const normalized = normalizePaymentMethodsList([
      { method: "CASH", enabled: false, label: "Cash Counter" },
      { method: "CARD", enabled: false, label: "" },
      { method: "BANK_TRANSFER", enabled: true, label: "AYA Pay" },
    ]);

    expect(normalized).toHaveLength(7);
    expect(normalized[0]).toEqual({ method: "CASH", enabled: true, label: "Cash Counter" });
    expect(normalized.find((m) => m.method === "CARD")?.enabled).toBe(false);
    expect(normalized.find((m) => m.method === "BANK_TRANSFER")?.label).toBe("AYA Pay");
    expect(normalized.find((m) => m.method === "MMQR")).toEqual({
      method: "MMQR",
      enabled: true,
      label: "",
    });
  });

  it("filters disabled methods and resolves custom labels with default fallback", () => {
    const custom = normalizePaymentMethodsList([
      { method: "MMQR", enabled: false, label: "" },
      { method: "KPAY", enabled: false, label: "" },
      { method: "BANK_TRANSFER", enabled: true, label: "  CB Pay / Bank  " },
    ]);

    const chips = filterEnabledPaymentMethods(
      ["CASH", "MMQR", "KPAY", "BANK_TRANSFER", "CARD", "CREDIT_NOTE"] as const,
      custom,
    );
    expect(chips).toEqual(["CASH", "BANK_TRANSFER", "CARD", "CREDIT_NOTE"]);
    expect(isTenantPaymentMethodEnabled(custom, "LOYALTY")).toBe(true);
    expect(isTenantPaymentMethodEnabled(custom, "MMQR")).toBe(false);

    expect(resolveTenantPaymentMethodLabel(custom, "BANK_TRANSFER", "KBZPay / WavePay")).toBe(
      "CB Pay / Bank",
    );
    expect(resolveTenantPaymentMethodLabel(custom, "CARD", "Card")).toBe("Card");

    expect(hasCustomPaymentMethodChanges(DEFAULT_PAYMENT_METHODS)).toBe(false);
    expect(hasCustomPaymentMethodChanges(custom)).toBe(true);
  });
});
