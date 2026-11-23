import { request } from "@playwright/test";

function resolveApiBaseUrl(): string {
  const raw =
    process.env["NEXT_PUBLIC_API_BASE_URL"] ??
    process.env["NEXT_PUBLIC_API_URL"] ??
    "http://localhost:4000";
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/api/v1") ? trimmed.slice(0, -"/api/v1".length) : trimmed;
}

const DEFAULT_STAFF_PREFERENCES = {
  navigationLayout: "DRAWER",
  themeMode: "LIGHT",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  defaultWorkspaceMode: "LIVE",
  sidebarCollapsed: false,
} as const;

const SEEDED_E2E_ACCOUNTS = [
  { email: "owner@pilot-electronics.local", tenantSlug: "pilot-electronics" },
  { email: "owner@duwun-star.local", tenantSlug: "duwun-star" },
  { email: "manager@duwun-star.local", tenantSlug: "duwun-star" },
] as const;

const MIN_LOGIN_QUOTA_FOR_SUITE = 12;

export default async function globalSetup(): Promise<void> {
  const apiBaseUrl = resolveApiBaseUrl();
  const password = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
  const apiContext = await request.newContext();

  try {
    let lastHeaders: Record<string, string> = {};

    for (const account of SEEDED_E2E_ACCOUNTS) {
      let loginRes = await apiContext.post(`${apiBaseUrl}/api/v1/auth/staff/login`, {
        data: {
          email: account.email,
          password,
          surface: "staff",
          tenantSlug: account.tenantSlug,
        },
      });
      if (loginRes.status() === 429) {
        const headers = loginRes.headers();
        const retryRaw =
          headers["retry-after-default"] ?? headers["retry-after"] ?? headers["x-ratelimit-reset"];
        const retryAfterSec = Number.parseInt(retryRaw ?? "20", 10);
        const waitMs = (Number.isFinite(retryAfterSec) ? Math.min(retryAfterSec, 60) : 20) * 1000;
        await new Promise((resolve) => setTimeout(resolve, waitMs + 1000));
        loginRes = await apiContext.post(`${apiBaseUrl}/api/v1/auth/staff/login`, {
          data: {
            email: account.email,
            password,
            surface: "staff",
            tenantSlug: account.tenantSlug,
          },
        });
      }
      if (!loginRes.ok()) {
        throw new Error(
          `E2E globalSetup failed to authenticate ${account.email} (${loginRes.status()}): ${await loginRes.text()}`,
        );
      }

      lastHeaders = loginRes.headers();
      const session = (await loginRes.json()) as { accessToken: string };
      const patchRes = await apiContext.patch(`${apiBaseUrl}/api/v1/users/me/preferences`, {
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
        },
        data: DEFAULT_STAFF_PREFERENCES,
      });
      if (!patchRes.ok()) {
        throw new Error(
          `E2E globalSetup failed to reset preferences for ${account.email} (${patchRes.status()}): ${await patchRes.text()}`,
        );
      }
    }

    // Ensure sufficient IP login throttle headroom (20/min) before launching 8 parallel E2E specs (~10 logins)
    const remainingRaw =
      lastHeaders["x-ratelimit-remaining-default"] ?? lastHeaders["x-ratelimit-remaining"];
    const resetRaw = lastHeaders["x-ratelimit-reset-default"] ?? lastHeaders["x-ratelimit-reset"];
    const remaining = remainingRaw !== undefined ? Number.parseInt(remainingRaw, 10) : NaN;
    if (Number.isFinite(remaining) && remaining < MIN_LOGIN_QUOTA_FOR_SUITE) {
      const resetSec = resetRaw !== undefined ? Number.parseInt(resetRaw, 10) : 25;
      const waitMs =
        (Number.isFinite(resetSec) ? Math.max(1, Math.min(resetSec, 60)) : 25) * 1000 + 1000;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  } finally {
    await apiContext.dispose();
  }
}
