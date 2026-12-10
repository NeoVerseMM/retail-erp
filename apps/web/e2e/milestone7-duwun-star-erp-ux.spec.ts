import { type APIRequestContext, expect, type Locator, type Page, test } from "@playwright/test";
import { ensureOpenCashDrawerForTodayApi, loginStaffApi } from "./helpers/pos-drawer-helper";

const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000";

const DEFAULT_PREFERENCES = {
  navigationLayout: "DRAWER",
  themeMode: "LIGHT",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  sidebarCollapsed: false,
} as const;

async function resetDuwunOwnerPreferences(apiRequest: APIRequestContext): Promise<void> {
  const { accessToken } = await loginStaffApi(apiRequest, {
    domainCode: "DUWUNSTAR",
    email: "owner@duwun-star.local",
  });

  const patchRes = await apiRequest.patch(`${API_BASE_URL}/api/v1/users/me/preferences`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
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

test("Milestone 7 Duwun Star ERP UX: 3 Navigation Shells, Dark Mode & EN/MY Server Persistence & Bilingual Checkout", async ({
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
    await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
    await page.getByLabel("Domain code").fill("DUWUNSTAR");
    await page.getByLabel("Work email").fill("owner@duwun-star.local");
    await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/admin");

    await expect(page.getByRole("heading", { name: "Shop Overview", level: 1 })).toBeVisible();
    await expect(page.getByTestId("header-user-initials")).not.toHaveText("");
    await expect(page.getByText(/Duwun Star/).first()).toBeVisible();

    // 2. Switch navigation layout DRAWER -> TOP_MENU and verify PostgreSQL persistence across storage wipe + reload
    const erpShell = page.getByTestId("erp-shell");
    await expect(erpShell).toHaveAttribute("data-layout", "DRAWER");

    await ensureViewDisplayOpen(page);
    await expect(page.getByTestId("layout-option-TILES")).toHaveCount(0);
    const topMenuPatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("layout-option-TOP_MENU").click();
    await topMenuPatch;
    await expect(erpShell).toHaveAttribute("data-layout", "TOP_MENU");
    await expect(page.getByTestId("erp-top-menu-bar")).toBeVisible();

    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    await page.reload();
    await expect(page.getByTestId("erp-shell")).toHaveAttribute("data-layout", "TOP_MENU");
    await expect(page.getByTestId("erp-top-menu-bar")).toBeVisible();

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
    const topMenuBarMy = page.getByTestId("erp-top-menu-bar");
    const salesTriggerMy = topMenuBarMy.getByRole("button", { name: /အရောင်းကောင်တာ/ });
    await expect(salesTriggerMy).toBeVisible();
    await salesTriggerMy.click();
    await expect(topMenuBarMy.getByRole("link", { name: /အရောင်းကောင်တာ/ }).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("link", { name: /POS ကောင်တာ ဖွင့်မည်/ }).first()).toBeVisible();

    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(page.locator("html")).toHaveAttribute("data-locale", "MY");
    await expect(page.getByRole("heading", { name: "ဆိုင်ခြုံငုံသုံးသပ်ချက်", level: 1 })).toBeVisible();
    await expect(topMenuBarMy.getByRole("button", { name: /အရောင်းကောင်တာ/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /POS ကောင်တာ ဖွင့်မည်/ }).first()).toBeVisible();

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

    // 4. Verify Dashboard KPIs on single LIVE Duwun Star workspace
    await expect(page.getByTestId("kpi-card-net-sales")).toBeVisible();

    // 5. Create bilingual Burmese product, add opening stock, search by alternate ၀/ဝ spelling, checkout POS, and verify bilingual descriptionSnapshot
    await page.getByRole("link", { name: "Products & Prices", exact: true }).click();
    await page.waitForURL("**/admin/catalog");
    await expect(page.getByRole("heading", { name: "Products, Units & Prices" })).toBeVisible();

    await page.getByTestId("catalog-new-product-button").click();
    await page.waitForURL("**/admin/catalog/new*");
    const createProdPage = page.getByTestId("product-form-page");
    await expect(createProdPage).toBeVisible();

    const baseUnitSelect = createProdPage.getByLabel("Base Unit", { exact: true });
    await expect(baseUnitSelect.locator("option").nth(1)).toBeAttached();
    const baseUnitVal = await baseUnitSelect.evaluate((el) => {
      const select = el as HTMLSelectElement;
      const options = Array.from(select.options);
      return (
        options.find((o) => o.text.startsWith("PCS") || o.text.startsWith("UNIT"))?.value ??
        options.find((o) => o.value.trim().length > 0)?.value ??
        ""
      );
    });
    await baseUnitSelect.selectOption(baseUnitVal);

    await createProdPage.getByLabel("SKU", { exact: true }).fill(sku);
    await createProdPage.getByLabel("Product name", { exact: true }).fill(primaryBurmeseName);
    await createProdPage
      .getByLabel("Secondary Name (Burmese / English)")
      .fill(secondaryEnglishName);
    await createProdPage.getByLabel(/Selling price/i).fill("15000");
    await createProdPage.getByRole("button", { name: "Create Product", exact: true }).click();
    await page.waitForURL(/\/admin\/catalog(?:\?.*)?$/);
    await expect(page.getByText(`Created product ${sku}`).first()).toBeVisible();

    // Search by alternate ဝ (\u101d) spelling in Catalog
    await page
      .getByRole("searchbox", { name: "Search products", exact: true })
      .fill(alternateWaQuery);
    await page.waitForURL(/\/admin\/catalog\?.*search=/);
    await expect(page.getByRole("cell", { name: sku }).first()).toBeVisible();
    await expect(page.getByText(secondaryEnglishName).first()).toBeVisible();

    // Add opening stock in Inventory & verify alternate ဝ (\u101d) search
    await page.getByRole("link", { name: "Stock & Inventory", exact: true }).click();
    await page.waitForURL("**/admin/inventory");
    await page.getByTestId("inventory-adjust-stock-button").click();
    await page.waitForURL("**/admin/inventory/adjustments/new*");
    const adjustPage = page.getByTestId("inventory-adjust-form-page");
    await expect(adjustPage).toBeVisible();

    const adjProductSelect = adjustPage.getByLabel("Product", { exact: true });
    await expect(adjProductSelect.locator("option", { hasText: sku })).toBeAttached();
    const targetProdVal = await adjProductSelect.evaluate((el, targetSku) => {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).find((o) => o.text.startsWith(targetSku))?.value ?? "";
    }, sku);
    await adjProductSelect.selectOption(targetProdVal);
    await adjustPage.getByLabel("Reason", { exact: true }).selectOption("OPENING");
    await adjustPage.getByLabel("Quantity delta", { exact: true }).fill("10");
    await adjustPage.getByLabel(/Unit cost in selected unit/i).fill("10000");
    await adjustPage.getByRole("button", { name: "Submit Adjustment" }).click();
    await page.waitForURL(/\/admin\/inventory(?:\?.*)?$/);
    await expect(page.getByText(/Recorded ADJ-/).first()).toBeVisible();

    await page
      .getByRole("searchbox", { name: "Search SKU or product", exact: true })
      .fill(alternateWaQuery);
    await page.waitForURL(/\/admin\/inventory\?.*search=/);
    await expect(page.getByRole("cell", { name: sku, exact: true })).toBeVisible();

    // POS Checkout for the new bilingual product (ensure today's cash drawer session is open)
    await ensureOpenCashDrawerForTodayApi(apiRequest, {
      domainCode: "DUWUNSTAR",
      email: "owner@duwun-star.local",
    });
    await page.getByRole("link", { name: "POS Counter", exact: true }).click();
    await page.waitForURL("**/admin/pos");
    await expect(page.getByRole("heading", { name: "POS Counter" })).toBeVisible();

    const posSearch = page.locator("#pos-catalog-search");
    await posSearch.fill(sku);
    const prodTile = page.locator(`button[data-sku="${sku}"]`).first();
    await expect(prodTile).toBeVisible();
    await prodTile.click();
    await posSearch.fill("");

    await page.getByLabel("Qty #1", { exact: true }).fill("2");
    await expect(page.getByText("30,000.00 MMK").first()).toBeVisible();

    await page.getByTestId("pos-continue-checkout").click();
    await page.getByLabel("Tender amount #1", { exact: true }).fill("30000");
    await page.getByTestId("pos-complete-checkout-btn").click();
    await expect(page.getByTestId("pos-confirm-sale-modal")).toBeVisible();
    await page.getByTestId("pos-confirm-sale-submit-btn").click();

    await expect(page.getByTestId("invoice-print-sheet")).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/Completed sale SAL-/).first()).toBeVisible();

    // Inspect finalized invoice and assert bilingual descriptionSnapshot ("${name} / ${nameSecondary}")
    await page.getByRole("link", { name: "Sales Invoices", exact: true }).click();
    await page.waitForURL("**/admin/invoices");
    await expect(page.getByRole("heading", { name: "Sales Invoices & Returns" })).toBeVisible();

    const firstInvoiceRow = page.locator("tbody tr").first();
    await expect(firstInvoiceRow).toBeVisible();
    await firstInvoiceRow.click();
    await page.waitForURL(/\/admin\/invoices\/(?!new)[^/?#]+/);

    const invoiceDetailPage = page.getByTestId("invoice-detail-page");
    await expect(invoiceDetailPage).toBeVisible();
    await expect(
      invoiceDetailPage.getByText(`${primaryBurmeseName} / ${secondaryEnglishName}`).first(),
    ).toBeVisible();
  } finally {
    if (!preferencesRestoredInUi) {
      await resetDuwunOwnerPreferences(apiRequest);
    }
  }
});
