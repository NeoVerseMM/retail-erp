import { type APIRequestContext, expect, test } from "@playwright/test";

const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000";

const DEFAULT_PREFERENCES = {
  navigationLayout: "DRAWER",
  themeMode: "LIGHT",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  defaultWorkspaceMode: "LIVE",
  sidebarCollapsed: false,
} as const;

const VIEWPORTS = [
  { name: "Desktop", width: 1440, height: 900 },
  { name: "Laptop", width: 1280, height: 800 },
  { name: "Tablet", width: 768, height: 1024 },
  { name: "Mobile", width: 390, height: 844 },
] as const;

const AUDIT_ROUTES = [
  { path: "/admin", heading: "Executive Dashboard" },
  { path: "/admin/pos", heading: "Point of Sale (POS)" },
  { path: "/admin/catalog", heading: "Product Master & Units" },
  { path: "/admin/settings", heading: "System Configuration & Workspaces" },
] as const;

async function resetManagerPreferences(apiRequest: APIRequestContext): Promise<void> {
  const loginRes = await apiRequest.post(`${API_BASE_URL}/api/v1/auth/staff/login`, {
    data: {
      email: "manager@duwun-star.local",
      password: process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!",
      surface: "staff",
      tenantSlug: "duwun-star",
    },
  });
  expect(loginRes.ok()).toBe(true);
  const body = (await loginRes.json()) as { accessToken: string };

  const patchRes = await apiRequest.patch(`${API_BASE_URL}/api/v1/users/me/preferences`, {
    headers: {
      Authorization: `Bearer ${body.accessToken}`,
    },
    data: DEFAULT_PREFERENCES,
  });
  expect(patchRes.ok()).toBe(true);
}

test("Responsive UX Audit: Multi-Viewport Zero Overflow, Mobile Drawer & View Popover, Tabular Dashboard, 2-Pane POS Quick-Pick & Shell Landmarks", async ({
  page,
  request: apiRequest,
}) => {
  test.setTimeout(90_000);
  let preferencesRestoredInUi = false;

  try {
    // 1. Authenticate as Duwun Star Shop Manager (isolated user_preferences row)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Staff Administration Portal" })).toBeVisible();
    await page.getByLabel("Work email").fill("manager@duwun-star.local");
    await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
    await page.getByRole("button", { name: "Sign in to Admin ERP" }).click();
    await page.waitForURL("**/admin");
    await expect(page.getByRole("heading", { name: "Executive Dashboard" })).toBeVisible();

    // Verify compact single-row sticky header height in LIVE mode (no vertical bloat)
    const liveBadge = page.getByTestId("workspace-environment-banner");
    await expect(liveBadge).toHaveAttribute("data-workspace-mode", "LIVE");
    const headerBox = await page.locator("header").first().boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThanOrEqual(72);

    // 2. Multi-Viewport Zero Horizontal Overflow across Desktop, Laptop, Tablet & Mobile
    for (const route of AUDIT_ROUTES) {
      await page.goto(route.path);
      await expect(page.getByRole("heading", { name: route.heading })).toBeVisible();

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await expect(page.getByRole("heading", { name: route.heading })).toBeVisible();

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          metrics.scrollWidth,
          `${vp.name} (${vp.width}x${vp.height}) horizontal overflow on ${route.path}`,
        ).toBeLessThanOrEqual(metrics.innerWidth + 1);
      }
    }

    // 3. Mobile (390x844) Off-Canvas Drawer & Mobile/Tablet View Popover
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Executive Dashboard" })).toBeVisible();
    await expect(page.getByTestId("erp-drawer-sidebar")).not.toBeVisible();

    await page.getByTestId("mobile-nav-trigger").click();
    const mobileDrawer = page.getByTestId("mobile-nav-drawer");
    await expect(mobileDrawer).toHaveAttribute("open", "");
    await expect(mobileDrawer).toBeVisible();

    await mobileDrawer.getByRole("link", { name: "Item Master", exact: true }).click();
    await page.waitForURL("**/admin/catalog");
    await expect(page.getByRole("heading", { name: "Product Master & Units" })).toBeVisible();
    await expect(mobileDrawer).not.toHaveAttribute("open", "");

    const viewTrigger = page.getByTestId("header-view-display-trigger");
    const viewPopover = page.getByTestId("header-view-display-popover");
    await viewTrigger.click();
    await expect(viewPopover).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewPopover).not.toBeVisible();

    await page.setViewportSize({ width: 768, height: 1024 });
    await viewTrigger.click();
    await expect(viewPopover).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewPopover).not.toBeVisible();

    // 4. Desktop (1280x800) Dashboard Tables Stay Tabular in DEMO Workspace
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Executive Dashboard" })).toBeVisible();

    const wsSelect = page.getByTestId("header-workspace-switcher");
    await expect(wsSelect).toBeVisible();
    const demoTenantId = await wsSelect.evaluate((el) => {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).find((o) => o.text.includes("(DEMO)"))?.value ?? "";
    });
    expect(demoTenantId).not.toBe("");
    await wsSelect.selectOption(demoTenantId);

    // If a concurrent worker just rotated duwun-star-demo, reload once and re-select the active DEMO workspace
    const demoBanner = page.getByTestId("workspace-environment-banner");
    try {
      await expect(demoBanner).toHaveAttribute("data-workspace-mode", "DEMO", { timeout: 6000 });
    } catch {
      await page.reload();
      const freshDemoId = await wsSelect.evaluate((el) => {
        const select = el as HTMLSelectElement;
        return Array.from(select.options).find((o) => o.text.includes("(DEMO)"))?.value ?? "";
      });
      await wsSelect.selectOption(freshDemoId);
      await expect(demoBanner).toHaveAttribute("data-workspace-mode", "DEMO");
    }

    const topProductsThead = page.locator('[aria-labelledby="dash-top-products-heading"] thead');
    const lowStockThead = page.locator('[aria-labelledby="dash-low-stock-heading"] thead');
    await expect(topProductsThead).toBeVisible();
    await expect(lowStockThead).toBeVisible();
    expect(await topProductsThead.evaluate((el) => getComputedStyle(el).display)).toBe(
      "table-header-group",
    );
    expect(await lowStockThead.evaluate((el) => getComputedStyle(el).display)).toBe(
      "table-header-group",
    );

    // Switch to UAT Sandbox (never rotated by demo-reset) for deterministic POS quick-pick & shell navigation
    const uatTenantId = await wsSelect.evaluate((el) => {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).find((o) => o.text.includes("(UAT)"))?.value ?? "";
    });
    expect(uatTenantId).not.toBe("");
    await wsSelect.selectOption(uatTenantId);
    await expect(page.getByTestId("workspace-environment-banner")).toHaveAttribute(
      "data-workspace-mode",
      "UAT",
    );

    // 5. 2-Pane POS Quick-Pick + Live Server Totals Preview + "Exact" Tender Button
    await page.getByRole("link", { name: "Point of Sale", exact: true }).click();
    await page.waitForURL("**/admin/pos");
    await expect(page.getByRole("heading", { name: "Point of Sale (POS)" })).toBeVisible();

    await page.locator("#pos-catalog-search").fill("DW-CBL-25");
    const quickPickTile = page.locator("button", { hasText: "DW-CBL-25" }).first();
    await expect(quickPickTile).toBeVisible();
    await quickPickTile.click();

    await expect(page.getByLabel("Cart item #1", { exact: true })).not.toHaveValue("");
    await expect(page.getByText("Grand Total")).toBeVisible();
    await expect(page.getByText("1,200 MMK").first()).toBeVisible();

    const tenderAmountInput = page.getByLabel("Tender amount #1", { exact: true });
    await tenderAmountInput.fill("");
    await page.getByRole("button", { name: "Exact", exact: true }).click();
    await expect(tenderAmountInput).toHaveValue(/^1200(\.0+)?$/);

    // 6. TOP_MENU & TILES Navigation Landmarks on Desktop (1280x800)
    const topMenuPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("layout-option-TOP_MENU").click();
    await topMenuPatch;

    await expect(page.getByTestId("erp-shell")).toHaveAttribute("data-layout", "TOP_MENU");
    await expect(page.getByRole("navigation", { name: "Primary ERP Navigation" })).toHaveCount(1);

    const topMenuBar = page.getByTestId("erp-top-menu-bar");
    await expect(topMenuBar).toBeVisible();
    await topMenuBar.getByRole("button", { name: "Supply Chain" }).click();
    await topMenuBar.getByRole("link", { name: "Item Master", exact: true }).click();
    await page.waitForURL("**/admin/catalog");
    await expect(page.getByRole("heading", { name: "Product Master & Units" })).toBeVisible();

    const tilesPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("layout-option-TILES").click();
    await tilesPatch;

    await expect(page.getByTestId("erp-shell")).toHaveAttribute("data-layout", "TILES");
    await expect(page.getByRole("navigation", { name: "Primary ERP Navigation" })).toHaveCount(1);

    await page.getByTestId("tiles-all-modules-button").click();
    await page.waitForURL("**/admin");

    const launchpad = page.getByTestId("tiles-module-launchpad");
    await expect(launchpad).toBeVisible();
    await expect(launchpad.getByRole("heading", { name: "Sales & POS" })).toBeVisible();
    await expect(launchpad.getByRole("heading", { name: "Supply Chain" })).toBeVisible();
    await expect(launchpad.getByRole("heading", { name: "Finance & BI" })).toBeVisible();

    await launchpad.getByTestId("module-tile-pos").click();
    await page.waitForURL("**/admin/pos");
    await expect(page.getByRole("heading", { name: "Point of Sale (POS)" })).toBeVisible();

    // Restore DRAWER layout cleanly via in-session preference PATCH without extra login calls
    const drawerRestorePatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("layout-option-DRAWER").click();
    await drawerRestorePatch;
    await expect(page.getByTestId("erp-shell")).toHaveAttribute("data-layout", "DRAWER");
    preferencesRestoredInUi = true;
  } finally {
    if (!preferencesRestoredInUi) {
      await resetManagerPreferences(apiRequest);
    }
  }
});
