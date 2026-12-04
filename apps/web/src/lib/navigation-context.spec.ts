import { describe, expect, it } from "vitest";
import { appendReturnTo, buildReturnTo, resolveSafeReturnTo } from "./navigation-context";

describe("navigation-context helpers", () => {
  it("builds a clean returnTo URL from pathname and searchParams", () => {
    expect(buildReturnTo("/admin/catalog")).toBe("/admin/catalog");
    expect(buildReturnTo("/admin/catalog", "")).toBe("/admin/catalog");
    expect(buildReturnTo("/admin/catalog", "?tab=products&page=2")).toBe(
      "/admin/catalog?tab=products&page=2",
    );
    expect(
      buildReturnTo("/admin/invoices", new URLSearchParams({ status: "DRAFT", page: "3" })),
    ).toBe("/admin/invoices?status=DRAFT&page=3");
  });

  it("allows valid same-origin /admin paths with query strings and hashes", () => {
    expect(resolveSafeReturnTo("/admin", "/admin/catalog")).toBe("/admin");
    expect(resolveSafeReturnTo("/admin/catalog?search=cable&page=2", "/admin/catalog")).toBe(
      "/admin/catalog?search=cable&page=2",
    );
    expect(resolveSafeReturnTo("/admin/purchases/suppliers/123#linked", "/admin/purchases")).toBe(
      "/admin/purchases/suppliers/123#linked",
    );
  });

  it("rejects external, protocol-relative, non-admin, traversal, and control-char URLs", () => {
    const fallback = "/admin/catalog";
    const unsafeInputs = [
      null,
      undefined,
      "",
      "   ",
      "https://evil.example/admin",
      "http://evil.example/admin",
      "//evil.example/admin",
      "/\\evil.example/admin",
      "/admin\\..\\login",
      "javascript:alert(1)",
      "/login",
      "/admin-evil",
      "/administrator",
      "/admin/../login",
      "/admin/%2e%2e/login",
      "/admin/catalog\r\nSet-Cookie: a=b",
    ] as const;

    for (const candidate of unsafeInputs) {
      expect(resolveSafeReturnTo(candidate, fallback), `Should reject ${String(candidate)}`).toBe(
        fallback,
      );
    }
  });

  it("appends returnTo while preserving existing query params and hash on href", () => {
    expect(
      appendReturnTo(
        "/admin/inventory/adjustments/new?branchId=b1&productId=p2",
        "/admin/inventory?tab=balances&lowStock=true",
      ),
    ).toBe(
      "/admin/inventory/adjustments/new?branchId=b1&productId=p2&returnTo=%2Fadmin%2Finventory%3Ftab%3Dbalances%26lowStock%3Dtrue",
    );

    expect(appendReturnTo("/admin/catalog/prod-1#pricing", "/admin/catalog?page=2")).toBe(
      "/admin/catalog/prod-1?returnTo=%2Fadmin%2Fcatalog%3Fpage%3D2#pricing",
    );

    expect(appendReturnTo("/admin/catalog/prod-1", "https://evil.example")).toBe(
      "/admin/catalog/prod-1",
    );
  });
});
