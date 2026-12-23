import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import {
  auditBackdropBlurs,
  ensureReadonlyLightEnPreferences,
  loginAsAdminUi,
  measureHorizontalOverflow,
  navigateAdminRoute,
  V33_ACCOUNTS,
} from "./v33/helpers";

const API_BASE = process.env["E2E_API_BASE_URL"] ?? "http://localhost:4000";

async function patchPreferencesApi(
  apiRequest: APIRequestContext,
  themeMode: "LIGHT" | "DARK" | "SYSTEM",
  locale: "EN" | "MY",
): Promise<void> {
  const password =
    V33_ACCOUNTS.readonlyManager.password ?? process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
  const loginRes = await apiRequest.post(`${API_BASE}/api/v1/auth/staff/login`, {
    data: {
      domainCode: V33_ACCOUNTS.readonlyManager.domainCode,
      email: V33_ACCOUNTS.readonlyManager.email,
      password,
    },
  });
  expect(loginRes.ok()).toBe(true);
  const loginBody = (await loginRes.json()) as {
    data?: { accessToken?: string };
    accessToken?: string;
  };
  const token = loginBody.data?.accessToken ?? loginBody.accessToken;
  expect(token).toBeTruthy();

  const patchRes = await apiRequest.patch(`${API_BASE}/api/v1/users/me/preferences`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { themeMode, locale },
  });
  expect(patchRes.ok()).toBe(true);
}

async function readThemeTokens(page: Page) {
  return page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const get = (prop: string) => {
      const raw = cs.getPropertyValue(prop).trim().toLowerCase();
      return /^#[0-9a-f]{3}$/.test(raw)
        ? `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`
        : raw;
    };
    return {
      canvas: get("--bg-canvas"),
      surface: get("--bg-surface"),
      surfaceSubtle: get("--bg-surface-muted"),
      surfaceElevated: get("--bg-surface-elevated"),
      sidebar: get("--bg-sidebar"),
      input: get("--bg-input"),
      borderSubtle: get("--border-subtle"),
      controlBorder: get("--border-default"),
      textPrimary: get("--text-primary"),
      textSecondary: get("--text-secondary"),
      textMuted: get("--text-muted"),
      accent: get("--accent-interactive"),
      primary: get("--accent-primary"),
      primaryHover: get("--accent-primary-hover"),
      accentSoft: get("--accent-soft-bg"),
      focusRing: get("--focus-ring"),
      tableHeader: get("--table-header-bg"),
      tableRowHover: get("--table-row-hover"),
      segmentSelected: get("--bg-segment-selected"),
    };
  });
}

test.describe.configure({ mode: "default" });

test.describe("Liquid Mist v3.3 — True Dark Mode Refinement & Light Mode Protection", () => {
  let context: BrowserContext;
  let page: Page;
  let apiRequest: APIRequestContext;

  test.beforeAll(async ({ browser, playwright }) => {
    apiRequest = await playwright.request.newContext();
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    await loginAsAdminUi(page, V33_ACCOUNTS.readonlyManager);
    await ensureReadonlyLightEnPreferences(page, apiRequest, V33_ACCOUNTS.readonlyManager);
  });

  test.afterAll(async () => {
    await patchPreferencesApi(apiRequest, "LIGHT", "EN").catch(() => {});
    await context?.close();
    await apiRequest?.dispose();
  });

  test("locks all Light Mode semantic CSS tokens and active sidebar appearance unchanged", async () => {
    await patchPreferencesApi(apiRequest, "LIGHT", "EN");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await navigateAdminRoute(page, "/admin");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "LIGHT");

    const light = await readThemeTokens(page);
    expect(light.canvas).toBe("#f8f9fc");
    expect(light.surface).toBe("#ffffff");
    expect(light.surfaceSubtle).toBe("#f2f4f9");
    expect(light.surfaceElevated).toBe("#ffffff");
    expect(light.sidebar).toBe("#fafbfd");
    expect(light.input).toBe("#ffffff");
    expect(light.borderSubtle).toBe("#dadde8");
    expect(light.controlBorder).toBe("#6c768d");
    expect(light.textPrimary).toBe("#0d1b31");
    expect(light.textSecondary).toBe("#283347");
    expect(light.textMuted).toBe("#58637a");
    expect(light.accent).toBe("#2d43d6");
    expect(light.primary).toBe("#2d43d6");
    expect(light.primaryHover).toBe("#2235b5");
    expect(light.accentSoft).toBe("#eef1ff");

    // Verify Light active nav uses Option B elevated porcelain pill (#ffffff fill + #0d1b31 label, no accent bar)
    const activeNavColors = await page.evaluate(() => {
      const el = document.querySelector(
        '[data-testid="erp-drawer-sidebar"] a[aria-current="page"]',
      );
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color };
    });
    expect(activeNavColors).toEqual({
      bg: "rgb(255, 255, 255)",
      color: "rgb(13, 27, 49)",
    });
  });

  test("applies Liquid Mist True Dark neutral palette, active Periwinkle nav, EN/MY & mobile layouts", async () => {
    await patchPreferencesApi(apiRequest, "DARK", "EN");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await navigateAdminRoute(page, "/admin");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "DARK");

    const dark = await readThemeTokens(page);
    expect(dark.canvas).toBe("#09090b");
    expect(dark.surface).toBe("#18181b");
    expect(dark.surfaceSubtle).toBe("#202024");
    expect(dark.surfaceElevated).toBe("#252529");
    expect(dark.sidebar).toBe("#111114");
    expect(dark.input).toBe("#121215");
    expect(dark.borderSubtle).toBe("#303036");
    expect(dark.controlBorder).toBe("#6b6b75");
    expect(dark.textPrimary).toBe("#fafafa");
    expect(dark.textSecondary).toBe("#c4c4cc");
    expect(dark.textMuted).toBe("#9a9aa4");
    expect(dark.accent).toBe("#8ab4ff");
    expect(dark.primary).toBe("#2d43d6");
    expect(dark.primaryHover).toBe("#3b52e6");
    expect(dark.accentSoft).toBe("#161d31");
    expect(dark.focusRing).toBe("#8ab4ff");
    expect(dark.tableHeader).toBe("#1c1c20");
    expect(dark.tableRowHover).toBe("#202024");
    expect(dark.segmentSelected).toBe("#2a2a30");

    // Verify Dark active nav uses Option B recessed graphite pill (#1b1b20 fill + #fafafa label, no accent bar)
    const activeNavColors = await page.evaluate(() => {
      const el = document.querySelector(
        '[data-testid="erp-drawer-sidebar"] a[aria-current="page"]',
      );
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color };
    });
    expect(activeNavColors).toEqual({
      bg: "rgb(27, 27, 32)",
      color: "rgb(250, 250, 250)",
    });

    // Verify ADR-0011 blur cap & zero overflow across desktop & mobile in Dark EN
    const desktopBlurs = await auditBackdropBlurs(page);
    expect(desktopBlurs.count).toBeLessThanOrEqual(2);
    expect(desktopBlurs.maxBlurPx).toBeLessThanOrEqual(16);
    expect((await measureHorizontalOverflow(page)).overflowPx).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    expect((await measureHorizontalOverflow(page)).overflowPx).toBeLessThanOrEqual(1);

    // Verify Dark + MY renders Myanmar font safely with zero overflow
    await patchPreferencesApi(apiRequest, "DARK", "MY");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await navigateAdminRoute(page, "/admin");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "DARK");
    await expect(page.locator("html")).toHaveAttribute("data-locale", "MY");
    expect((await measureHorizontalOverflow(page)).overflowPx).toBeLessThanOrEqual(1);
  });

  test("Design System Explorer accurately renders True Dark elevation & contrast previews while leaving Light preview unchanged", async () => {
    await patchPreferencesApi(apiRequest, "DARK", "EN");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await navigateAdminRoute(page, "/admin/design-system");
    await expect(page.getByTestId("design-system-page")).toBeVisible();
    await page.getByTestId("ds-tab-foundations").click();

    // Dark preview shows True Dark elevation hierarchy and zero contrast FAILs
    await expect(page.getByTestId("ds-true-dark-elevation-strip")).toBeVisible();
    await expect(page.getByTestId("foundation-swatch-periwinkle-sky")).toContainText("#8AB4FF");
    const darkFails = await page
      .locator('[data-testid^="contrast-pill-"], [data-testid^="material-contrast-pill-"]')
      .filter({ hasText: "FAIL" })
      .count();
    expect(darkFails).toBe(0);

    // Switching Explorer stage to Light Mode hides Dark elevation strip and keeps Light preview exact
    await page.getByTestId("ds-global-scheme-bar").getByRole("button", { name: /Light/i }).click();
    await expect(page.getByTestId("ds-true-dark-elevation-strip")).toHaveCount(0);
    await expect(page.getByText("Preview: Light Mode")).toBeVisible();
    const lightFails = await page
      .locator('[data-testid^="contrast-pill-"], [data-testid^="material-contrast-pill-"]')
      .filter({ hasText: "FAIL" })
      .count();
    expect(lightFails).toBe(0);
  });

  test("SYSTEM theme mode dynamically switches between untouched Light and True Dark following OS prefers-color-scheme", async () => {
    await patchPreferencesApi(apiRequest, "SYSTEM", "EN");
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await navigateAdminRoute(page, "/admin");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "SYSTEM");
    await expect(page.locator("html")).toHaveClass(/dark/);
    const sysDarkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(sysDarkBg).toBe("rgb(9, 9, 11)");

    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForTimeout(150);
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    const sysLightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(sysLightBg).toBe("rgb(248, 249, 252)");

    // Restore clean Light/EN state
    await patchPreferencesApi(apiRequest, "LIGHT", "EN");
  });
});
