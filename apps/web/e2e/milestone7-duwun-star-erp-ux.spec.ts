import { type APIRequestContext, expect, type Locator, type Page, test } from "@playwright/test";

const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000";

const DEFAULT_PREFERENCES = {
  navigationLayout: "DRAWER",
  themeMode: "LIGHT",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  defaultWorkspaceMode: "LIVE",
  sidebarCollapsed: false,
} as const;

async function resetDuwunOwnerPreferences(apiRequest: APIRequestContext): Promise<void> {
  const loginRes = await apiRequest.post(`${API_BASE_URL}/api/v1/auth/staff/login`, {
    data: {
      email: "owner@duwun-star.local",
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

async function ensureViewDisplayOpen(page: Page): Promise<Locator> {
  const popover = page.getByTestId("header-user-menu-popover");
  if (!(await popover.isVisible())) {
    await page.getByTestId("header-user-menu-trigger").click();
    await expect(popover).toBeVisible();
  }
  return popover;
}

async function closeViewDisplayIfOpen(page: Page): Promise<void> {
  const popover = page.getByTestId("header-user-menu-popover");
  if (await popover.isVisible()) {
    await page.keyboard.press("Escape");
    await expect(popover).not.toBeVisible();
  }
}

test("Milestone 7 Duwun Star ERP UX: 3 Navigation Shells, Dark Mode & EN/MY Server Persistence, Workspace Switch, Immutable Demo Reset & Bilingual Checkout", async ({
  page,
  request: apiRequest,
}) => {
  test.setTimeout(90_000);
  const uniqueSuffix = Date.now().toString().slice(-6);
  const sku = `DW-E2E-${uniqueSuffix}`;
  // Primary name uses \u1040 (Myanmar digit zero in ဓူ၀ံကြယ်)
  const primaryBurmeseName = `ဓူ\u1040ံကြယ် စမ်းသပ် ကြေးကြိုး ${uniqueSuffix}`;
  // Alternate search query uses \u101d (Myanmar consonant Wa in ဓူဝံကြယ်)
  const alternateWaQuery = `ဓူ\u101dံကြယ် စမ်းသပ် ကြေးကြိုး ${uniqueSuffix}`;
  const secondaryEnglishName = `Duwun Star Test Cable ${uniqueSuffix}`;
  let preferencesRestoredInUi = false;

  try {
    // 1. Sign in as owner@duwun-star.local -> verify Duwun Star + Burmese branding + LIVE guardrails
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Duwun Star Shop ERP" })).toBeVisible();
    await page.getByLabel("Work email").fill("owner@duwun-star.local");
    await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
    await page.getByRole("button", { name: "Sign in as Admin / Owner" }).click();
    await page.waitForURL("**/admin");

    await expect(page.getByRole("heading", { name: "Shop Overview", level: 1 })).toBeVisible();
    await expect(page.getByTestId("header-user-initials")).not.toHaveText("");
    await expect(page.getByText("Duwun Star", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/ဓူ၀ံကြယ် လျှပ်စစ်နှင.* အီလက်ထရောနစ် ပစ္စည်းဆိုင်/).first()).toBeVisible();

    const envBanner = page.getByTestId("workspace-environment-banner");
    await expect(envBanner).toHaveAttribute("data-workspace-mode", "LIVE");
    await expect(envBanner).toContainText("Production (Live)");
    await expect(page.getByTestId("banner-reset-demo-button")).toHaveCount(0);

    // 2. Switch navigation layout DRAWER -> TOP_MENU -> TILES and verify PostgreSQL persistence across storage wipe + reload
    const erpShell = page.getByTestId("erp-shell");
    await expect(erpShell).toHaveAttribute("data-layout", "DRAWER");

    await ensureViewDisplayOpen(page);
    const topMenuPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("layout-option-TOP_MENU").click();
    await topMenuPatch;
    await expect(erpShell).toHaveAttribute("data-layout", "TOP_MENU");

    await ensureViewDisplayOpen(page);
    const tilesPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("layout-option-TILES").click();
    await tilesPatch;
    await expect(erpShell).toHaveAttribute("data-layout", "TILES");
    await expect(page.getByTestId("tiles-module-launchpad")).toBeVisible();

    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    await page.reload();
    await expect(page.getByTestId("erp-shell")).toHaveAttribute("data-layout", "TILES");
    await expect(page.getByTestId("tiles-module-launchpad")).toBeVisible();
    await expect(page.getByTestId("module-tile-pos")).toBeVisible();

    // 3. Toggle Dark Mode (DARK -> html.dark) & Myanmar Language (MY), wipe browser storage, reload, and verify PostgreSQL persistence
    await ensureViewDisplayOpen(page);
    const darkPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("theme-option-DARK").click();
    await darkPatch;
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "DARK");

    await ensureViewDisplayOpen(page);
    const myPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("locale-option-MY").click();
    await myPatch;
    await closeViewDisplayIfOpen(page);
    await expect(page.locator("html")).toHaveAttribute("data-locale", "MY");
    await expect(page.getByRole("heading", { name: "ဆိုင်ခြုံငုံသုံးသပ်ချက်", level: 1 })).toBeVisible();
    await expect(page.getByText("အရောင်းကောင်တာ (POS)").first()).toBeVisible();

    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(page.locator("html")).toHaveAttribute("data-locale", "MY");
    await expect(page.getByRole("heading", { name: "ဆိုင်ခြုံငုံသုံးသပ်ချက်", level: 1 })).toBeVisible();
    await expect(page.getByText("အရောင်းကောင်တာ (POS)").first()).toBeVisible();

    // Switch back to EN + DRAWER + LIGHT cleanly via UI controls
    await ensureViewDisplayOpen(page);
    const enPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("locale-option-EN").click();
    await enPatch;

    await ensureViewDisplayOpen(page);
    const drawerPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("layout-option-DRAWER").click();
    await drawerPatch;

    await ensureViewDisplayOpen(page);
    const lightPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("theme-option-LIGHT").click();
    await lightPatch;
    await closeViewDisplayIfOpen(page);

    await expect(page.getByTestId("erp-shell")).toHaveAttribute("data-layout", "DRAWER");
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await expect(page.getByRole("heading", { name: "Shop Overview", level: 1 })).toBeVisible();
    preferencesRestoredInUi = true;

    // 4. Switch workspace from duwun-star (LIVE) to duwun-star-demo (DEMO), verify amber DEMO banner & Dashboard KPIs, then trigger Reset Demo Data
    await ensureViewDisplayOpen(page);
    const wsSelect = page.getByTestId("header-workspace-switcher");
    await expect(wsSelect).toBeVisible();
    const demoTenantId = await wsSelect.evaluate((el) => {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).find((o) => o.text.includes("(DEMO)"))?.value ?? "";
    });
    expect(demoTenantId).not.toBe("");
    await wsSelect.selectOption(demoTenantId);

    await expect(envBanner).toHaveAttribute("data-workspace-mode", "DEMO");
    await expect(envBanner).toContainText("DEMO WORKSPACE — Sample Duwun Star dataset");
    await expect(page.getByTestId("kpi-card-net-sales")).toBeVisible();
    await expect(page.getByText("DW-CBL-25").first()).toBeVisible();
    await expect(page.getByText(/ကြေးကြိုး ၂\.၅ မီလီ/).first()).toBeVisible();

    await page.getByTestId("banner-reset-demo-button").click();
    await expect(page.getByTestId("demo-reset-dialog")).toBeVisible();
    await page.locator("#reset-workspace-preset").selectOption("FULL_DEMO_DATA");
    await page.getByTestId("reset-confirmation-input").fill("RESET DEMO");
    await page.getByTestId("confirm-reset-workspace-button").click();

    await expect(
      page.getByText("Workspace reset cleanly and session refreshed.").first(),
    ).toBeVisible();
    await expect(envBanner).toHaveAttribute("data-workspace-mode", "DEMO");
    await expect(page.getByTestId("kpi-card-net-sales")).toBeVisible();
    await expect(page.getByText("DW-CBL-25").first()).toBeVisible();

    // 5. In duwun-star-demo, create bilingual Burmese product, add opening stock, search by alternate ၀/ဝ spelling, checkout POS, and verify bilingual descriptionSnapshot
    await page.getByRole("link", { name: "Products & Prices", exact: true }).click();
    await page.waitForURL("**/admin/catalog");
    await expect(page.getByRole("heading", { name: "Products, Units & Prices" })).toBeVisible();

    await page.getByTestId("catalog-new-product-button").click();
    const createProdDrawer = page.getByTestId("catalog-create-product-drawer");
    await expect(createProdDrawer).toBeVisible();

    const baseUnitSelect = createProdDrawer.getByLabel("Base Unit", { exact: true });
    await expect(baseUnitSelect.locator("option", { hasText: "PCS" })).toBeAttached();
    const pcsVal = await baseUnitSelect.evaluate((el) => {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).find((o) => o.text.startsWith("PCS"))?.value ?? "";
    });
    await baseUnitSelect.selectOption(pcsVal);

    await createProdDrawer.getByLabel("SKU", { exact: true }).fill(sku);
    await createProdDrawer.getByLabel("Product name", { exact: true }).fill(primaryBurmeseName);
    await createProdDrawer
      .getByLabel("Secondary Name (Burmese / English)")
      .fill(secondaryEnglishName);
    await createProdDrawer.getByLabel(/Selling price/i).fill("15000");
    await createProdDrawer.getByRole("button", { name: "Create Product", exact: true }).click();
    await expect(page.getByText(`Created product ${sku}`).first()).toBeVisible();
    await expect(createProdDrawer).not.toBeVisible();

    // Search by alternate ဝ (\u101d) spelling in Catalog
    await page
      .getByRole("searchbox", { name: "Search products", exact: true })
      .fill(alternateWaQuery);
    await expect(page.getByRole("cell", { name: sku, exact: true })).toBeVisible();
    await expect(page.getByText(secondaryEnglishName).first()).toBeVisible();

    // Add opening stock in Inventory & verify alternate ဝ (\u101d) search
    await page.getByRole("link", { name: "Stock & Inventory", exact: true }).click();
    await page.waitForURL("**/admin/inventory");
    await page.getByTestId("inventory-adjust-stock-button").click();
    const adjustDrawer = page.getByTestId("inventory-adjust-drawer");
    await expect(adjustDrawer).toBeVisible();

    const adjProductSelect = adjustDrawer.getByLabel("Product", { exact: true });
    await expect(adjProductSelect.locator("option", { hasText: sku })).toBeAttached();
    const targetProdVal = await adjProductSelect.evaluate((el, targetSku) => {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).find((o) => o.text.startsWith(targetSku))?.value ?? "";
    }, sku);
    await adjProductSelect.selectOption(targetProdVal);
    await adjustDrawer.getByLabel("Reason", { exact: true }).selectOption("OPENING");
    await adjustDrawer.getByLabel("Quantity delta", { exact: true }).fill("10");
    await adjustDrawer.getByLabel(/Unit cost in selected unit/i).fill("10000");
    await adjustDrawer.getByRole("button", { name: "Submit Adjustment" }).click();
    await expect(page.getByText(/Recorded ADJ-/).first()).toBeVisible();
    await expect(adjustDrawer).not.toBeVisible();

    await page
      .getByRole("searchbox", { name: "Search SKU or product", exact: true })
      .fill(alternateWaQuery);
    await expect(page.getByRole("cell", { name: sku, exact: true })).toBeVisible();

    // POS Checkout for the new bilingual product
    await page.getByRole("link", { name: "POS Counter", exact: true }).click();
    await page.waitForURL("**/admin/pos");
    await expect(page.getByRole("heading", { name: "POS Counter" })).toBeVisible();

    const posProdSelect = page.getByLabel("Cart item #1", { exact: true });
    await expect(posProdSelect.locator("option", { hasText: sku })).toBeAttached();
    await posProdSelect.selectOption(targetProdVal);

    await page.getByLabel("Qty #1", { exact: true }).fill("2");
    await page.getByRole("button", { name: "Calculate Totals" }).click();
    await expect(page.getByText("30,000 MMK").first()).toBeVisible();

    await page.getByLabel("Tender amount #1", { exact: true }).fill("30000");
    await page.getByRole("button", { name: "Complete Sale & Print" }).click();

    await expect(page.getByRole("heading", { name: /Receipt RCP-/ })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/Completed sale SAL-/).first()).toBeVisible();

    // Inspect finalized invoice and assert bilingual descriptionSnapshot ("${name} / ${nameSecondary}")
    await page.getByRole("link", { name: "Sales Invoices", exact: true }).click();
    await page.waitForURL("**/admin/invoices");
    await expect(page.getByRole("heading", { name: "Sales Invoices & Returns" })).toBeVisible();

    const firstInvoiceRow = page.locator("tbody tr").first();
    await expect(firstInvoiceRow).toBeVisible();
    await firstInvoiceRow.getByRole("button", { name: "Inspect" }).click();

    const inspectorDrawer = page.getByTestId("invoices-inspector-drawer");
    await expect(inspectorDrawer).toBeVisible();
    await expect(
      inspectorDrawer.getByText(`${primaryBurmeseName} / ${secondaryEnglishName}`),
    ).toBeVisible();
  } finally {
    if (!preferencesRestoredInUi) {
      await resetDuwunOwnerPreferences(apiRequest);
    }
  }
});
