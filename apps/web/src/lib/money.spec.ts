import { describe, expect, it } from "vitest";
import { computeTenderSettlement, formatMoneyDisplay } from "./money";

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
});
