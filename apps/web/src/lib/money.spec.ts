import { describe, expect, it } from "vitest";
import {
  computeTenderSettlement,
  DEFAULT_MONEY_DISPLAY_SCALE,
  DEFAULT_QUANTITY_DISPLAY_SCALE,
  formatMoneyDisplay,
  formatQuantityDisplay,
  isValidCostInput,
  isValidMoneyInput,
  isValidQuantityInput,
  WAC_COST_DISPLAY_SCALE,
} from "./money";

describe("formatMoneyDisplay and computeTenderSettlement", () => {
  it("formats zero amounts cleanly with scale", () => {
    expect(formatMoneyDisplay("0", 0, "MMK")).toBe("0 MMK");
    expect(formatMoneyDisplay("0", 2, "USD")).toBe("0.00 USD");
  });

  it("groups thousands for MMK (scale 0) and decimal currencies without floating-point coercion", () => {
    expect(formatMoneyDisplay("28500", 0, "MMK")).toBe("28,500 MMK");
    expect(formatMoneyDisplay("1234567.8900", 4, "USD")).toBe("1,234,567.8900 USD");
  });

  it("handles negative monetary amounts properly", () => {
    expect(formatMoneyDisplay("-950000", 0, "MMK")).toBe("-950,000 MMK");
    expect(formatMoneyDisplay("-1234567.8912", 4, "USD")).toBe("-1,234,567.8912 USD");
  });

  it("preserves exact precision for 18-digit ledger integers", () => {
    expect(formatMoneyDisplay("999999999999999999", 0, "MMK")).toBe("999,999,999,999,999,999 MMK");
    expect(formatMoneyDisplay("12345678901234.5678", 4, "USD")).toBe("12,345,678,901,234.5678 USD");
  });

  it("returns raw fallback on non-numeric input", () => {
    expect(formatMoneyDisplay("invalid-amount", 2, "MMK")).toBe("invalid-amount MMK");
  });

  it("computes paid total, change due, balance due, and exact settlement using decimal math", () => {
    const exact = computeTenderSettlement(["10000", "5000"], "15000", 0);
    expect(exact).toEqual({
      paidTotal: "15000",
      changeDue: null,
      balanceDue: null,
      isSettledExact: true,
    });

    const change = computeTenderSettlement(["20000"], "15500", 0);
    expect(change).toEqual({
      paidTotal: "20000",
      changeDue: "4500",
      balanceDue: null,
      isSettledExact: false,
    });

    const partial = computeTenderSettlement(["0.1", "0.2"], "0.50", 2);
    expect(partial).toEqual({
      paidTotal: "0.30",
      changeDue: null,
      balanceDue: "0.20",
      isSettledExact: false,
    });
  });

  it("formats quantities cleanly across scales 0-4 with optional unit suffix and exact half-up rounding", () => {
    expect(formatQuantityDisplay("149.0000", 2, "LEN")).toBe("149.00 LEN");
    expect(formatQuantityDisplay("1035.0000", 2, "MTR")).toBe("1035.00 MTR");
    expect(formatQuantityDisplay("149.0000", 0, "PCS")).toBe("149 PCS");
    expect(formatQuantityDisplay("12.3450", 2)).toBe("12.35");
    expect(formatQuantityDisplay("12.3456", 4, "MTR")).toBe("12.3456 MTR");
    expect(formatQuantityDisplay("-2.5000", 2)).toBe("-2.50");
    expect(formatQuantityDisplay("99999999999999.1250", 2)).toBe("99999999999999.13");
  });

  it("falls back to default scale 1 for out-of-range scales and returns raw input for invalid strings", () => {
    expect(formatQuantityDisplay("14.50", -1, "LEN")).toBe("14.5 LEN");
    expect(formatQuantityDisplay("14.50", 5, "LEN")).toBe("14.5 LEN");
    expect(formatQuantityDisplay("invalid-qty", 1, "PCS")).toBe("invalid-qty PCS");
  });

  it("exposes ADR-0014 default scale constants and input validators", () => {
    expect(DEFAULT_MONEY_DISPLAY_SCALE).toBe(2);
    expect(DEFAULT_QUANTITY_DISPLAY_SCALE).toBe(1);
    expect(WAC_COST_DISPLAY_SCALE).toBe(4);

    expect(isValidMoneyInput("12.34")).toBe(true);
    expect(isValidMoneyInput("12.345")).toBe(false);

    expect(isValidQuantityInput("12.5")).toBe(true);
    expect(isValidQuantityInput("12.55")).toBe(false);

    expect(isValidCostInput("12.3456")).toBe(true);
    expect(isValidCostInput("12.34567")).toBe(false);
  });
});
