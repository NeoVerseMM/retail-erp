import type { ExecutionContext } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { Reflector } from "@nestjs/core";
import { describe, expect, it } from "vitest";
import { ForbiddenDomainError } from "../../domain/domain-error.js";
import { CsrfOriginGuard } from "./csrf-origin.guard.js";

function createContext(overrides: {
  method?: string;
  headers?: Record<string, string>;
  cookies?: Record<string, string>;
}): ExecutionContext {
  const req = {
    method: overrides.method ?? "POST",
    headers: overrides.headers ?? {},
    cookies: overrides.cookies ?? {},
  };
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

function createGuard(env: Record<string, string | undefined>, requiresCookieCsrf = true) {
  const reflector = {
    getAllAndOverride: () => requiresCookieCsrf,
  } as unknown as Reflector;
  const configService = {
    get: (key: string) => env[key],
  } as unknown as ConfigService;
  return new CsrfOriginGuard(reflector, configService);
}

describe("CsrfOriginGuard", () => {
  it("requires Origin or Referer for cookie-authenticated mutations in strict envs including uat", () => {
    for (const nodeEnv of ["uat", "staging", "production"]) {
      const guard = createGuard({
        NODE_ENV: nodeEnv,
        CORS_ORIGIN: "https://erp.example.com",
        COOKIE_SECURE: "true",
      });
      const cookies = {
        "__Host-staff_rt": "refresh-token",
        "__Host-csrf_token": "csrf-123",
      };

      expect(() =>
        guard.canActivate(
          createContext({
            headers: { "x-csrf-token": "csrf-123" },
            cookies,
          }),
        ),
      ).toThrow(ForbiddenDomainError);
    }
  });

  it("rejects local-network origins in uat when not explicitly listed in CORS_ORIGIN", () => {
    const guard = createGuard({
      NODE_ENV: "uat",
      CORS_ORIGIN: "https://uat.example.com",
    });

    expect(() =>
      guard.canActivate(
        createContext({
          headers: { origin: "http://localhost:3000" },
        }),
      ),
    ).toThrow(ForbiddenDomainError);
  });

  it("allows matching Origin and double-submit CSRF token in uat", () => {
    const guard = createGuard({
      NODE_ENV: "uat",
      CORS_ORIGIN: "https://uat.example.com",
      COOKIE_SECURE: "true",
    });

    expect(
      guard.canActivate(
        createContext({
          headers: {
            origin: "https://uat.example.com",
            "x-csrf-token": "csrf-secret",
          },
          cookies: {
            "__Host-staff_rt": "refresh-token",
            "__Host-csrf_token": "csrf-secret",
          },
        }),
      ),
    ).toBe(true);
  });
});
