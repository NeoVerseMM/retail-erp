import { describe, expect, it } from "vitest";
import {
  getInMemoryAccessToken,
  normalizeApiBaseUrl,
  readCsrfTokenFromCookie,
  setInMemoryAccessToken,
} from "@/lib/api";
import { staffLoginSchema } from "./staff-login.schema";

describe("Staff login schema and CSRF cookie helpers", () => {
  it("validates domainCode (normalized uppercase), staff email, and password requirements", () => {
    const valid = staffLoginSchema.safeParse({
      domainCode: " duwunstar ",
      email: "owner@duwun-star.local",
      password: "DevAdmin#2026!",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.domainCode).toBe("DUWUNSTAR");
    }

    const missingDomain = staffLoginSchema.safeParse({
      domainCode: "   ",
      email: "owner@duwun-star.local",
      password: "DevAdmin#2026!",
    });
    expect(missingDomain.success).toBe(false);

    const invalidDomain = staffLoginSchema.safeParse({
      domainCode: "BAD DOMAIN!",
      email: "owner@duwun-star.local",
      password: "DevAdmin#2026!",
    });
    expect(invalidDomain.success).toBe(false);

    const badEmail = staffLoginSchema.safeParse({
      domainCode: "PILOT",
      email: "not-an-email",
      password: "DevAdmin#2026!",
    });
    expect(badEmail.success).toBe(false);

    const shortPassword = staffLoginSchema.safeParse({
      domainCode: "PILOT",
      email: "owner@pilot-electronics.local",
      password: "123",
    });
    expect(shortPassword.success).toBe(false);
  });

  it("extracts CSRF cookie and always prioritizes __Host-csrf_token over tossed csrf_token", () => {
    expect(readCsrfTokenFromCookie("other=1; csrf_token=abc%2B123; another=2")).toBe("abc+123");
    expect(readCsrfTokenFromCookie("__Host-csrf_token=prodToken456")).toBe("prodToken456");
    expect(
      readCsrfTokenFromCookie("csrf_token=tossedEvilToken; __Host-csrf_token=hostLockedToken"),
    ).toBe("hostLockedToken");
    expect(readCsrfTokenFromCookie("other=1")).toBeNull();
  });

  it("normalizes NEXT_PUBLIC_API_BASE_URL without duplicating /api/v1", () => {
    expect(normalizeApiBaseUrl("http://localhost:4000/api/v1")).toBe("http://localhost:4000");
    expect(normalizeApiBaseUrl("http://localhost:4000/api/v1/")).toBe("http://localhost:4000");
    expect(normalizeApiBaseUrl("https://erp.example.com/")).toBe("https://erp.example.com");
  });

  it("stores access token strictly in memory", () => {
    setInMemoryAccessToken("mem-token");
    expect(getInMemoryAccessToken()).toBe("mem-token");
    setInMemoryAccessToken(null);
    expect(getInMemoryAccessToken()).toBeNull();
  });
});
