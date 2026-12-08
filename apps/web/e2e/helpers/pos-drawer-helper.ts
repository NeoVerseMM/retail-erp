import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect, type Page } from "@playwright/test";

export function resolveApiBaseUrl(): string {
  const raw =
    process.env["NEXT_PUBLIC_API_BASE_URL"] ??
    process.env["NEXT_PUBLIC_API_URL"] ??
    "http://localhost:4000";
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/api/v1") ? trimmed.slice(0, -"/api/v1".length) : trimmed;
}

export interface StaffLoginCredentials {
  readonly domainCode: string;
  readonly email: string;
  readonly password?: string;
}

export interface StaffLoginResult {
  readonly accessToken: string;
  readonly tenantTimezone: string;
}

function formatBusinessDateInTimezone(timeZone: string, now: Date = new Date()): string {
  const safeTz = timeZone.trim() || "Asia/Yangon";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: safeTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Yangon",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  }
}

export async function loginStaffApi(
  apiRequest: APIRequestContext,
  creds: StaffLoginCredentials,
): Promise<StaffLoginResult> {
  const apiBaseUrl = resolveApiBaseUrl();
  const password = creds.password ?? process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
  const payload = {
    domainCode: creds.domainCode,
    email: creds.email,
    password,
    surface: "staff",
  };

  let loginRes = await apiRequest.post(`${apiBaseUrl}/api/v1/auth/staff/login`, {
    data: payload,
  });

  if (loginRes.status() === 429) {
    const headers = loginRes.headers();
    const retryRaw =
      headers["retry-after-default"] ?? headers["retry-after"] ?? headers["x-ratelimit-reset"];
    const retryAfterSec = Number.parseInt(retryRaw ?? "15", 10);
    const waitMs = (Number.isFinite(retryAfterSec) ? Math.min(retryAfterSec, 60) : 15) * 1000;
    await new Promise((resolve) => setTimeout(resolve, waitMs + 1000));
    loginRes = await apiRequest.post(`${apiBaseUrl}/api/v1/auth/staff/login`, {
      data: payload,
    });
  }

  expect(loginRes.ok(), `Staff API login failed for ${creds.email}: ${await loginRes.text()}`).toBe(
    true,
  );
  const headers = loginRes.headers();
  const remainingRaw = headers["x-ratelimit-remaining-default"] ?? headers["x-ratelimit-remaining"];
  const resetRaw = headers["x-ratelimit-reset-default"] ?? headers["x-ratelimit-reset"];
  const remaining = remainingRaw !== undefined ? Number.parseInt(remainingRaw, 10) : NaN;
  if (Number.isFinite(remaining) && remaining <= 5) {
    const resetSec = resetRaw !== undefined ? Number.parseInt(resetRaw, 10) : 20;
    const waitMs =
      (Number.isFinite(resetSec) ? Math.max(1, Math.min(resetSec, 65)) : 20) * 1000 + 1000;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  const body = (await loginRes.json()) as {
    accessToken: string;
    tenant?: { timezone?: string };
  };
  return {
    accessToken: body.accessToken,
    tenantTimezone: body.tenant?.timezone ?? "Asia/Yangon",
  };
}

interface BranchListItem {
  readonly id: string;
  readonly isDefault: boolean;
  readonly isActive: boolean;
}

interface CashDrawerListItem {
  readonly id: string;
  readonly code: string;
  readonly isActive: boolean;
}

interface CurrentCashSessionResponse {
  readonly session: {
    readonly id: string;
    readonly cashDrawerId: string;
    readonly businessDate: string;
  } | null;
  readonly openDrawerSessions: ReadonlyArray<{
    readonly cashDrawerId: string;
  }>;
  readonly pendingHandover: {
    readonly sessionId: string;
  } | null;
  readonly openingFloatSuggestion: {
    readonly source: "PREVIOUS_DESIGNATED_FLOAT" | "DRAWER_DEFAULT" | "NONE";
    readonly suggestedOpeningFloat: string;
  } | null;
}

export interface EnsuredCashDrawerSession {
  readonly accessToken: string;
  readonly branchId: string;
  readonly drawerId: string;
  readonly sessionId: string;
  readonly openedByHelper: boolean;
}

/**
 * Ensures the given staff user has an OPEN cash drawer session for today's business date
 * on the tenant's active default branch so POS Counter checkout E2E flows succeed cleanly
 * even on fresh or closed-drawer environments.
 */
export async function ensureOpenCashDrawerForTodayApi(
  apiRequest: APIRequestContext,
  creds: StaffLoginCredentials,
): Promise<EnsuredCashDrawerSession> {
  const apiBaseUrl = resolveApiBaseUrl();
  const { accessToken, tenantTimezone } = await loginStaffApi(apiRequest, creds);
  const authHeaders = { Authorization: `Bearer ${accessToken}` };

  const branchesRes = await apiRequest.get(
    `${apiBaseUrl}/api/v1/branches?page=1&limit=100&sortOrder=asc`,
    { headers: authHeaders },
  );
  expect(branchesRes.ok()).toBe(true);
  const branchesBody = (await branchesRes.json()) as { data: BranchListItem[] };
  const activeBranches = branchesBody.data.filter((b) => b.isActive);
  const defaultBranch = activeBranches.find((b) => b.isDefault) ?? activeBranches[0];
  if (!defaultBranch) {
    throw new Error(`No active branch found for tenant ${creds.domainCode}`);
  }
  const branchId = defaultBranch.id;

  const todayBusinessDate = formatBusinessDateInTimezone(tenantTimezone);

  const currentRes = await apiRequest.get(
    `${apiBaseUrl}/api/v1/cashier-sessions/current?branchId=${branchId}`,
    { headers: authHeaders },
  );
  expect(currentRes.ok()).toBe(true);
  const currentBody = (await currentRes.json()) as CurrentCashSessionResponse;

  if (currentBody.session) {
    if (currentBody.session.businessDate === todayBusinessDate) {
      return {
        accessToken,
        branchId,
        drawerId: currentBody.session.cashDrawerId,
        sessionId: currentBody.session.id,
        openedByHelper: false,
      };
    }

    // Close stale prior-day session so today's drawer session can be opened cleanly.
    const summaryRes = await apiRequest.get(
      `${apiBaseUrl}/api/v1/cashier-sessions/${currentBody.session.id}/summary`,
      { headers: authHeaders },
    );
    const summaryJson = summaryRes.ok()
      ? ((await summaryRes.json()) as {
          expectedClosingCash?: string;
          expectedCash?: string;
        })
      : null;
    const rawExpected = summaryJson?.expectedClosingCash ?? summaryJson?.expectedCash ?? "0";
    const parsedExpected = Number(rawExpected);
    const safeClosingCash =
      Number.isFinite(parsedExpected) && parsedExpected >= 0 ? parsedExpected.toFixed(2) : "0";
    const closeRes = await apiRequest.post(
      `${apiBaseUrl}/api/v1/cashier-sessions/${currentBody.session.id}/close`,
      {
        headers: { ...authHeaders, "Idempotency-Key": randomUUID() },
        data: {
          closeReason: "END_OF_DAY",
          actualClosingCash: safeClosingCash,
          varianceReason: "Closed stale session prior to E2E test run",
          closingNote: "Closed stale session prior to E2E test run",
        },
      },
    );
    expect(closeRes.ok(), `Failed to close stale session: ${await closeRes.text()}`).toBe(true);
  }

  const drawersRes = await apiRequest.get(
    `${apiBaseUrl}/api/v1/cash/drawers?branchId=${branchId}&includeInactive=false`,
    { headers: authHeaders },
  );
  expect(drawersRes.ok()).toBe(true);
  const drawers = (await drawersRes.json()) as CashDrawerListItem[];
  const occupiedIds = new Set(currentBody.openDrawerSessions.map((item) => item.cashDrawerId));
  let targetDrawer = drawers.find((d) => d.isActive && !occupiedIds.has(d.id));

  if (!targetDrawer) {
    const createDrawerRes = await apiRequest.post(`${apiBaseUrl}/api/v1/cash/drawers`, {
      headers: authHeaders,
      data: {
        branchId,
        code: drawers.length === 0 ? "MAIN-DRAWER" : `E2E-${Date.now().toString(36).toUpperCase()}`,
        name: drawers.length === 0 ? "Main Counter Cash Drawer" : "E2E Counter Cash Drawer",
        defaultOpeningFloat: "0",
      },
    });
    expect(
      createDrawerRes.ok(),
      `Failed to create E2E cash drawer: ${await createDrawerRes.text()}`,
    ).toBe(true);
    targetDrawer = (await createDrawerRes.json()) as CashDrawerListItem;
  }

  const drawerCurrentRes = await apiRequest.get(
    `${apiBaseUrl}/api/v1/cashier-sessions/current?branchId=${branchId}&cashDrawerId=${targetDrawer.id}`,
    { headers: authHeaders },
  );
  const drawerCurrent = drawerCurrentRes.ok()
    ? ((await drawerCurrentRes.json()) as CurrentCashSessionResponse)
    : null;

  const pendingHandoverId = drawerCurrent?.pendingHandover?.sessionId ?? null;
  const suggestedFloat =
    !pendingHandoverId &&
    drawerCurrent?.openingFloatSuggestion &&
    drawerCurrent.openingFloatSuggestion.source !== "NONE"
      ? drawerCurrent.openingFloatSuggestion.suggestedOpeningFloat
      : "50000";

  const openRes = await apiRequest.post(`${apiBaseUrl}/api/v1/cashier-sessions/open`, {
    headers: { ...authHeaders, "Idempotency-Key": randomUUID() },
    data: {
      branchId,
      cashDrawerId: targetDrawer.id,
      openingFloatAmount: suggestedFloat,
      ...(pendingHandoverId
        ? {
            handoverFromSessionId: pendingHandoverId,
            handoverNote: "E2E automated shift handover",
          }
        : {}),
    },
  });
  expect(openRes.ok(), `Failed to open today's cash drawer: ${await openRes.text()}`).toBe(true);
  const opened = (await openRes.json()) as { id: string };

  return {
    accessToken,
    branchId,
    drawerId: targetDrawer.id,
    sessionId: opened.id,
    openedByHelper: true,
  };
}

/**
 * Ensures the `/admin/pos` page has an active open cash drawer session for today via the UI.
 * If the closed-drawer alert is displayed and the user can open a drawer, opens it through
 * `CashSessionOpenDialog` and verifies the alert clears.
 */
export async function ensurePosCashDrawerOpenInUi(
  page: Page,
  options?: { readonly openingFloat?: string; readonly drawerCode?: string },
): Promise<void> {
  const closeTrigger = page.getByTestId("pos-cash-close-trigger");
  const closedAlert = page.getByTestId("pos-drawer-closed-alert");

  await expect(closeTrigger.or(closedAlert)).toBeVisible({ timeout: 15_000 });
  if (!(await closedAlert.isVisible())) {
    return;
  }

  const openTrigger = page.getByTestId("pos-drawer-closed-alert-action");
  await expect(openTrigger).toBeVisible();
  await openTrigger.click();

  const dialog = page.getByTestId("cash-session-open-dialog");
  await expect(dialog).toBeVisible();

  const createDefaultBtn = dialog.getByRole("button", { name: /Create Default Cash Drawer/i });
  if (await createDefaultBtn.isVisible().catch(() => false)) {
    await createDefaultBtn.click();
    await expect(dialog.getByTestId("no-cash-drawers-alert")).not.toBeVisible();
  }

  if (options?.drawerCode) {
    const drawerSelect = dialog.locator("#open-session-drawer");
    if (await drawerSelect.isVisible().catch(() => false)) {
      const targetVal = await drawerSelect.evaluate((el, code) => {
        const select = el as HTMLSelectElement;
        return Array.from(select.options).find((o) => o.text.includes(code))?.value ?? "";
      }, options.drawerCode);
      if (targetVal) {
        await drawerSelect.selectOption(targetVal);
      }
    }
  }

  const useSuggestedBtn = dialog.getByTestId("use-suggested-float-button");
  if (!options?.openingFloat && (await useSuggestedBtn.isVisible().catch(() => false))) {
    await useSuggestedBtn.click();
  } else {
    await dialog.getByTestId("open-float-amount-input").fill(options?.openingFloat ?? "50000");
  }

  const overrideReasonInput = dialog.getByTestId("open-float-override-reason-input");
  if (await overrideReasonInput.isVisible().catch(() => false)) {
    await overrideReasonInput.fill("E2E test float confirmation");
  }

  await dialog.getByTestId("open-session-submit").click();
  await expect(dialog).not.toBeVisible();
  await expect(closedAlert).not.toBeVisible();
  await expect(closeTrigger).toBeVisible();
}
