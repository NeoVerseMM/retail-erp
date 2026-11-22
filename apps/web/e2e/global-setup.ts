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

export default async function globalSetup(): Promise<void> {
  const apiBaseUrl = resolveApiBaseUrl();
  const password = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
  const apiContext = await request.newContext();

  try {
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
        const retryAfterSec = Number.parseInt(loginRes.headers()["retry-after"] ?? "15", 10);
        const waitMs = (Number.isFinite(retryAfterSec) ? Math.min(retryAfterSec, 60) : 15) * 1000;
        await new Promise((resolve) => setTimeout(resolve, waitMs + 500));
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
  } finally {
    await apiContext.dispose();
  }
}
