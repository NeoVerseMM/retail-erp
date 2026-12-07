import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect, type Locator, type Page, test } from "@playwright/test";
import { ensureOpenCashDrawerForTodayApi, loginStaffApi } from "./helpers/pos-drawer-helper";

const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000";
const SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

const DEFAULT_PREFERENCES = {
  navigationLayout: "DRAWER",
  themeMode: "LIGHT",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  sidebarCollapsed: false,
} as const;

interface CapturedShopProfile {
  readonly name: string;
  readonly phone: string;
  readonly kbzPayPhone: string;
  readonly wavePayPhone: string;
  readonly receiptHeaderNote: string;
  readonly receiptFooterNote: string;
  readonly logoUrl: string;
}

const VALID_TEST_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

async function loginForCleanup(
  apiRequest: APIRequestContext,
  email: string,
  domainCode: string,
): Promise<string> {
  const { accessToken } = await loginStaffApi(apiRequest, {
    domainCode,
    email,
    password: SEED_PASSWORD,
  });
  return accessToken;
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

test("Myanmar Retail ERP Upgrade: Pre-Login EN/MY Toggle, Admin vs Staff Login Separation, Cashier Profile & Shop Receipt Branding", async ({
  page,
  request: apiRequest,
}) => {
  test.setTimeout(90_000);
  const uniqueSuffix = Date.now().toString().slice(-6);

  let cashierOriginalName = "Ko Min Htet (Cashier)";
  let cashierOriginalPhone = "09250001003";
  let cashierProfileRestored = true;

  let capturedUatProfile: CapturedShopProfile | null = null;
  let shopProfileRestored = true;
  let paymentMethodsRestored = true;
  let ownerPreferencesRestored = true;

  try {
    await page.setViewportSize({ width: 1440, height: 900 });

    // =========================================================================
    // 1. / and /login Multi-Tenant Neutrality, EN <-> မြန်မာ Toggle & Zero localStorage
    // =========================================================================
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "One workspace for retail, wholesale & POS operations" }),
    ).toBeVisible();
    const homeText = await page.locator("main").innerText();
    expect(homeText).not.toMatch(/Duwun Star|DUWUNSTAR|Electrical & Electronics|ဓူဝံကြယ်/);
    await page.getByTestId("home-locale-MY").click();
    await expect(page.locator("main")).toHaveAttribute("data-locale", "MY");
    expect(await page.locator("main").innerText()).not.toMatch(
      /Duwun Star|DUWUNSTAR|Electrical & Electronics|ဓူဝံကြယ်/,
    );
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);

    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
    expect(await page.locator("main").innerText()).not.toMatch(
      /Duwun Star|DUWUNSTAR|Electrical & Electronics|ဓူဝံကြယ်/,
    );
    await expect(page.getByTestId("login-mode-admin")).toContainText("Admin / Owner Login");
    await expect(page.getByTestId("login-mode-staff")).toContainText("Staff / Cashier Login");
    await expect(page.getByLabel("Domain code")).toBeVisible();
    await expect(page.getByLabel("Work email")).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();

    await page.getByTestId("login-locale-MY").click();
    await expect(page.locator("main")).toHaveAttribute("data-locale", "MY");
    await expect(page.getByRole("heading", { name: "Retail ERP စနစ်" })).toBeVisible();
    expect(await page.locator("main").innerText()).not.toMatch(
      /Duwun Star|DUWUNSTAR|Electrical & Electronics|ဓူဝံကြယ်/,
    );
    await expect(page.getByTestId("login-mode-admin")).toContainText("ဆိုင်ရှင် / စီမံခန့်ခွဲသူ ဝင်ရန်");
    await expect(page.getByTestId("login-mode-staff")).toContainText("ဝန်ထမ်း / ငွေကိုင် ဝင်ရန်");
    await expect(page.getByLabel("ဆိုင်ကုဒ် (Domain Code)")).toBeVisible();
    await expect(page.getByLabel("အီးမေးလ်")).toBeVisible();
    await expect(page.getByLabel("စကားဝှက်", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);

    await page.getByTestId("login-locale-EN").click();
    await expect(page.locator("main")).toHaveAttribute("data-locale", "EN");
    await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);

    // =========================================================================
    // 2. Separated /login/admin vs /login/staff Role Enforcement for Cashier
    // =========================================================================
    await page.goto("/login/admin");
    await expect(page.getByTestId("login-mode-admin")).toHaveAttribute("aria-pressed", "true");

    await page.getByLabel("Domain code").fill("DUWUNSTAR");
    await page.getByLabel("Work email").fill("cashier@duwun-star.local");
    await page.getByLabel("Password", { exact: true }).fill(SEED_PASSWORD);
    await page.getByTestId("login-submit-button").click();

    const cashierAlert = page.getByTestId("cashier-on-admin-alert");
    await expect(cashierAlert).toBeVisible();
    await expect(cashierAlert).toContainText("Staff / Cashier Account Detected");
    await expect(page.getByLabel("Domain code")).toHaveValue("DUWUNSTAR");
    await expect(page.getByLabel("Work email")).toHaveValue("cashier@duwun-star.local");
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");

    await page.getByTestId("switch-to-staff-login").click();
    await page.waitForURL(/\/login\/staff\?.*domain=DUWUNSTAR.*email=cashier%40duwun-star\.local/);
    await expect(page.getByTestId("login-mode-staff")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Domain code")).toHaveValue("DUWUNSTAR");
    await expect(page.getByLabel("Work email")).toHaveValue("cashier@duwun-star.local");

    await page.getByLabel("Password", { exact: true }).fill(SEED_PASSWORD);
    await page.getByTestId("login-submit-button").click();
    await page.waitForURL("**/admin/pos");
    await expect(page.getByRole("heading", { name: "POS Counter" })).toBeVisible();

    // =========================================================================
    // 3. Cashier Personal Profile & Password Validation (/admin/profile)
    // =========================================================================
    const headerUserInitials = page.getByTestId("header-user-initials");
    await expect(headerUserInitials).not.toHaveText("");
    const cashierOriginalInitials = (await headerUserInitials.innerText()).trim();

    const cashierPopover = await ensureViewDisplayOpen(page);
    await cashierPopover.getByTestId("popover-user-profile-link").click();
    await page.waitForURL("**/admin/profile");
    await expect(page.getByRole("heading", { name: "My Profile & Security" })).toBeVisible();
    await expect(page.getByText("cashier@duwun-star.local").first()).toBeVisible();

    const fullNameInput = page.getByLabel("Full Name");
    const phoneInput = page.getByLabel("Phone Number");
    await expect(fullNameInput).not.toHaveValue("");
    cashierOriginalName = await fullNameInput.inputValue();
    cashierOriginalPhone = await phoneInput.inputValue();

    const tempCashierName = `Aung Hein Htet ${uniqueSuffix}`;
    cashierProfileRestored = false;
    await fullNameInput.fill(tempCashierName);
    await phoneInput.fill("09250008899");
    await page.getByTestId("save-user-profile-button").click();
    await expect(
      page.getByText("Personal profile updated across your active workspace.").first(),
    ).toBeVisible();
    await expect(headerUserInitials).toHaveText("AH");
    const updatedPopover = await ensureViewDisplayOpen(page);
    await expect(updatedPopover).toContainText(tempCashierName);
    await closeViewDisplayIfOpen(page);

    // Restore Cashier original profile immediately
    await fullNameInput.fill(cashierOriginalName);
    await phoneInput.fill(cashierOriginalPhone);
    await page.getByTestId("save-user-profile-button").click();
    await expect(headerUserInitials).toHaveText(cashierOriginalInitials);
    cashierProfileRestored = true;

    // Verify change-password form & client-side password mismatch guard
    const passwordForm = page.getByTestId("change-password-form");
    await expect(passwordForm).toBeVisible();
    await passwordForm.getByLabel("Current Password").fill(SEED_PASSWORD);
    await passwordForm.getByLabel("New Password", { exact: true }).fill("TempValidPass#2026!");
    await passwordForm.getByLabel("Confirm New Password").fill("DifferentPass#2026!");
    await page.getByTestId("change-password-submit").click();
    await expect(page.getByText("New password and confirmation do not match.")).toBeVisible();

    await ensureViewDisplayOpen(page);
    await expect(page.getByTestId("popover-user-profile-link")).toBeVisible();
    await page.getByTestId("sign-out-button").click();
    await expect(page.getByTestId("sign-out-confirm-dialog")).toBeVisible();
    await expect(page.getByTestId("header-user-menu-popover")).not.toBeVisible();
    await page.getByTestId("sign-out-confirm-button").click();
    await page.waitForURL("**/login**");

    // =========================================================================
    // 4. Owner Shop Profile Customization -> POS Receiver -> Bilingual Receipt
    // =========================================================================
    await page.goto("/login/admin");
    await page.getByLabel("Domain code").fill("DUWUNSTAR");
    await page.getByLabel("Work email").fill("owner@duwun-star.local");
    await page.getByLabel("Password", { exact: true }).fill(SEED_PASSWORD);
    await page.getByTestId("login-submit-button").click();
    await page.waitForURL("**/admin");
    await expect(headerUserInitials).not.toHaveText("");

    // Ensure baseline EN / DRAWER if another worker just ran preference checks
    if ((await page.locator("html").getAttribute("data-locale")) !== "EN") {
      await ensureViewDisplayOpen(page);
      const enReset = page.waitForResponse(
        (res) =>
          res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
      );
      await page.getByTestId("locale-option-EN").click();
      await enReset;
      await closeViewDisplayIfOpen(page);
    }

    const ownerSettingsToggle = page.getByTestId("sidebar-settings-toggle");
    if ((await ownerSettingsToggle.getAttribute("aria-expanded")) !== "true") {
      await ownerSettingsToggle.click();
    }
    await page
      .getByRole("navigation", { name: "Primary ERP Navigation" })
      .getByRole("link", { name: "Shop Settings", exact: true })
      .click();
    await page.waitForURL("**/admin/settings");
    await expect(
      page.getByRole("heading", { name: "Shop Profile & System Settings" }),
    ).toBeVisible();

    const shopCard = page.getByTestId("shop-profile-card");
    await expect(shopCard).toBeVisible();
    const shopNameInput = shopCard.locator("#shop-name");
    await expect(shopNameInput).not.toHaveValue("");

    const previewLogo = shopCard.getByTestId("shop-receipt-preview-logo");
    const capturedLogoSrc =
      (await previewLogo.count()) > 0 ? await previewLogo.getAttribute("src") : null;
    capturedUatProfile = {
      name: await shopNameInput.inputValue(),
      phone: await shopCard.locator("#shop-phone").inputValue(),
      kbzPayPhone: await shopCard.locator("#shop-kbzpay-phone").inputValue(),
      wavePayPhone: await shopCard.locator("#shop-wavepay-phone").inputValue(),
      receiptHeaderNote: await shopCard.locator("#shop-receipt-header").inputValue(),
      receiptFooterNote: await shopCard.locator("#shop-receipt-footer").inputValue(),
      logoUrl: capturedLogoSrc ?? "",
    };

    const customShopName = `Duwun Star UAT Flagship ${uniqueSuffix}`;
    const customPhone = "09258881111";
    const customKbzPhone = "09448882222";
    const customWavePhone = "09798883333";
    const customHeaderNote = `100% Genuine Copper & Breakers ${uniqueSuffix}`;
    const customFooterNote = `7-Day Exchange With Original Slip ${uniqueSuffix}`;

    shopProfileRestored = false;
    await shopCard.getByTestId("shop-logo-file-input").setInputFiles({
      name: "shop-logo.png",
      mimeType: "image/png",
      buffer: VALID_TEST_PNG_BUFFER,
    });
    await expect(shopCard.getByTestId("shop-receipt-preview-logo")).toBeVisible();
    await shopNameInput.fill(customShopName);
    await shopCard.locator("#shop-phone").fill(customPhone);
    await shopCard.locator("#shop-kbzpay-phone").fill(customKbzPhone);
    await shopCard.locator("#shop-wavepay-phone").fill(customWavePhone);
    await shopCard.locator("#shop-receipt-header").fill(customHeaderNote);
    await shopCard.locator("#shop-receipt-footer").fill(customFooterNote);
    await page.getByTestId("save-shop-profile-button").click();

    await expect(
      page.getByText("Shop profile and receipt branding updated immediately.").first(),
    ).toBeVisible();
    await expect(page.getByText(customShopName, { exact: true }).first()).toBeVisible();
    await expect(
      page.getByTestId("erp-drawer-sidebar").getByTestId("shop-brand-logo"),
    ).toBeVisible();

    // Reload page and confirm PostgreSQL persistence of customized Shop Profile & logo
    await page.reload();
    await expect(page.getByTestId("shop-profile-card").locator("#shop-phone")).toHaveValue(
      customPhone,
    );
    await expect(page.getByTestId("shop-profile-card").locator("#shop-kbzpay-phone")).toHaveValue(
      customKbzPhone,
    );
    await expect(page.getByText(customShopName, { exact: true }).first()).toBeVisible();
    await expect(
      page.getByTestId("erp-drawer-sidebar").getByTestId("shop-brand-logo"),
    ).toBeVisible();
    await expect(
      page.getByTestId("shop-profile-card").getByTestId("shop-receipt-preview-logo"),
    ).toBeVisible();

    // Customize Dynamic Payment Methods: disable CARD and rename BANK_TRANSFER -> "AYA Pay / WavePay"
    const customBankLabel = `AYA Pay / WavePay ${uniqueSuffix}`;
    const paymentMethodsCard = page.getByTestId("payment-methods-card");
    await expect(paymentMethodsCard).toBeVisible();
    await expect(paymentMethodsCard.getByTestId("pm-toggle-CASH")).toBeDisabled();
    paymentMethodsRestored = false;
    await paymentMethodsCard.getByTestId("pm-toggle-CARD").click();
    await expect(paymentMethodsCard.getByTestId("pm-toggle-CARD")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await paymentMethodsCard.getByTestId("pm-label-BANK_TRANSFER").fill(customBankLabel);
    await paymentMethodsCard.getByTestId("save-payment-methods-button").click();
    await expect(
      page.getByText("Payment methods and custom labels updated immediately.").first(),
    ).toBeVisible();

    // Ensure today's cash drawer is open and seed a deterministic 1,200 MMK stocked item for POS verification
    const ensuredSession = await ensureOpenCashDrawerForTodayApi(apiRequest, {
      domainCode: "DUWUNSTAR",
      email: "owner@duwun-star.local",
    });
    const authHeaders = { Authorization: `Bearer ${ensuredSession.accessToken}` };
    const unitsRes = await apiRequest.get(`${API_BASE_URL}/api/v1/units`, { headers: authHeaders });
    expect(unitsRes.ok()).toBe(true);
    const unitsList = (await unitsRes.json()) as Array<{ id: string; code: string }>;
    const baseUnitId =
      unitsList.find((u) => u.code === "PCS" || u.code === "UNIT")?.id ?? unitsList[0]!.id;
    const posTestSku = `DW-PROF-${uniqueSuffix}`;
    const createProdRes = await apiRequest.post(`${API_BASE_URL}/api/v1/products`, {
      headers: authHeaders,
      data: {
        sku: posTestSku,
        name: `Shop Profile Test Wire ${uniqueSuffix}`,
        baseUnitId,
        defaultSellingPrice: "1200.00",
        taxRate: "0.00",
      },
    });
    expect(createProdRes.ok()).toBe(true);
    const createdProd = (await createProdRes.json()) as { id: string };
    const stockAdjRes = await apiRequest.post(`${API_BASE_URL}/api/v1/stock-adjustments`, {
      headers: { ...authHeaders, "Idempotency-Key": randomUUID() },
      data: {
        branchId: ensuredSession.branchId,
        productId: createdProd.id,
        reasonCode: "OPENING",
        quantityDelta: "10",
        unitCost: "800.0000",
      },
    });
    expect(stockAdjRes.ok()).toBe(true);

    // Navigate to POS Counter -> verify Quick Payment Chips, Wallet Receiver box, Change Due & Printable Invoice
    await page
      .getByRole("navigation", { name: "Primary ERP Navigation" })
      .getByRole("link", { name: "POS Counter", exact: true })
      .click();
    await page.waitForURL("**/admin/pos");
    await expect(page.getByRole("heading", { name: "POS Counter" })).toBeVisible();

    await page.locator("#pos-catalog-search").fill(posTestSku);
    await page.locator(`button[data-sku="${posTestSku}"]`).first().click();
    await expect(page.getByText("1,200.00 MMK").first()).toBeVisible();
    await page.getByTestId("pos-continue-checkout").click();

    const chipsGroup = page.getByTestId("pos-payment-method-chips");
    await expect(chipsGroup.getByTestId("pos-chip-CASH")).toContainText("Cash");
    await expect(chipsGroup.getByTestId("pos-chip-BANK_TRANSFER")).toContainText(customBankLabel);
    await expect(chipsGroup.getByTestId("pos-chip-CARD")).toHaveCount(0);
    await expect(chipsGroup.getByTestId("pos-chip-CREDIT_NOTE")).toContainText("Shop Credit");

    // Selecting KBZPay / WavePay reveals updated Shop Digital Wallet Receivers box
    await chipsGroup.getByTestId("pos-chip-BANK_TRANSFER").click();
    const receiverBox = page.getByTestId("pos-wallet-receiver-box");
    await expect(receiverBox).toBeVisible();
    await expect(receiverBox).toContainText(`KBZPay: ${customKbzPhone}`);
    await expect(receiverBox).toContainText(`WavePay: ${customWavePhone}`);

    // Selecting Cash + over-tendering (2,000 MMK vs 1,200.00 MMK) displays accurate Change Due in EN & MY
    await chipsGroup.getByTestId("pos-chip-CASH").click();
    await page.getByLabel("Tender amount #1", { exact: true }).fill("2000");
    const settlementSummary = page.getByTestId("pos-tender-settlement-summary");
    await expect(settlementSummary).toContainText("Change Due");
    await expect(settlementSummary).toContainText("800.00 MMK");

    ownerPreferencesRestored = false;
    await ensureViewDisplayOpen(page);
    const myLocalePatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("locale-option-MY").click();
    await myLocalePatch;
    await expect(settlementSummary).toContainText("ပြန်အမ်းငွေ");
    await expect(settlementSummary).toContainText("800.00 MMK");

    await ensureViewDisplayOpen(page);
    const enLocalePatch = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
    );
    await page.getByTestId("locale-option-EN").click();
    await enLocalePatch;
    await closeViewDisplayIfOpen(page);
    ownerPreferencesRestored = true;

    // Settle exact KBZPay / WavePay payment and verify InvoicePrintDialog branding
    await chipsGroup.getByTestId("pos-chip-BANK_TRANSFER").click();
    await page.getByTestId("pos-exact-tender-0").click();
    await page.getByLabel("Reference #1", { exact: true }).fill(`KBZ-${uniqueSuffix}`);
    await page.getByTestId("pos-complete-checkout-btn").click();

    const invoiceSheet = page.getByTestId("invoice-print-sheet");
    await expect(invoiceSheet).toBeVisible();
    await expect(invoiceSheet.getByTestId("invoice-print-shop-logo")).toBeVisible();
    await expect(invoiceSheet).toContainText(customShopName);
    await expect(invoiceSheet).toContainText(`Tel: ${customPhone}`);
    await expect(invoiceSheet).toContainText(customHeaderNote);
    await expect(invoiceSheet).toContainText(`KBZPay: ${customKbzPhone}`);
    await expect(invoiceSheet).toContainText(`WavePay: ${customWavePhone}`);
    await expect(invoiceSheet).toContainText(`${customBankLabel} (KBZ-${uniqueSuffix})`);
    await expect(invoiceSheet).toContainText(customFooterNote);

    await page.getByRole("button", { name: "Done" }).click();

    // Verify ledger StatusBadge on /admin/payments also displays the custom payment method label
    await page
      .getByRole("navigation", { name: "Primary ERP Navigation" })
      .getByRole("link", { name: "Customer Receipts", exact: true })
      .click();
    await page.waitForURL("**/admin/payments");
    await expect(
      page.locator(".erp-status-badge", { hasText: customBankLabel }).first(),
    ).toBeVisible();

    // Restore original Duwun Star UAT Shop Profile cleanly via UI
    const restoreSettingsToggle = page.getByTestId("sidebar-settings-toggle");
    if ((await restoreSettingsToggle.getAttribute("aria-expanded")) !== "true") {
      await restoreSettingsToggle.click();
    }
    await page
      .getByRole("navigation", { name: "Primary ERP Navigation" })
      .getByRole("link", { name: "Shop Settings", exact: true })
      .click();
    await page.waitForURL("**/admin/settings");

    const restoreCard = page.getByTestId("shop-profile-card");
    await expect(restoreCard.locator("#shop-name")).toHaveValue(customShopName);
    if (!capturedUatProfile.logoUrl) {
      const removeLogoBtn = restoreCard.getByTestId("remove-shop-logo-button");
      await expect(removeLogoBtn).toBeVisible();
      await removeLogoBtn.click();
    }
    await restoreCard.locator("#shop-name").fill(capturedUatProfile.name);
    await restoreCard.locator("#shop-phone").fill(capturedUatProfile.phone);
    await restoreCard.locator("#shop-kbzpay-phone").fill(capturedUatProfile.kbzPayPhone);
    await restoreCard.locator("#shop-wavepay-phone").fill(capturedUatProfile.wavePayPhone);
    await restoreCard.locator("#shop-receipt-header").fill(capturedUatProfile.receiptHeaderNote);
    await restoreCard.locator("#shop-receipt-footer").fill(capturedUatProfile.receiptFooterNote);
    await page.getByTestId("save-shop-profile-button").click();
    await expect(
      page.getByText("Shop profile and receipt branding updated immediately.").first(),
    ).toBeVisible();
    shopProfileRestored = true;

    const restorePmCard = page.getByTestId("payment-methods-card");
    await restorePmCard.getByTestId("reset-payment-methods-button").click();
    await restorePmCard.getByTestId("save-payment-methods-button").click();
    await expect(
      page.getByText("Payment methods and custom labels updated immediately.").first(),
    ).toBeVisible();
    paymentMethodsRestored = true;
  } finally {
    if (!cashierProfileRestored) {
      const cashierToken = await loginForCleanup(
        apiRequest,
        "cashier@duwun-star.local",
        "DUWUNSTAR",
      );
      await apiRequest.patch(`${API_BASE_URL}/api/v1/users/me/profile`, {
        headers: { Authorization: `Bearer ${cashierToken}` },
        data: { fullName: cashierOriginalName, phone: cashierOriginalPhone || null },
      });
    }

    if (!shopProfileRestored && capturedUatProfile) {
      const ownerUatToken = await loginForCleanup(
        apiRequest,
        "owner@duwun-star.local",
        "DUWUNSTAR",
      );
      await apiRequest.patch(`${API_BASE_URL}/api/v1/settings/shop-profile`, {
        headers: { Authorization: `Bearer ${ownerUatToken}` },
        data: capturedUatProfile,
      });
    }

    if (!paymentMethodsRestored) {
      const ownerUatToken = await loginForCleanup(
        apiRequest,
        "owner@duwun-star.local",
        "DUWUNSTAR",
      );
      await apiRequest.patch(`${API_BASE_URL}/api/v1/settings/shop-profile`, {
        headers: { Authorization: `Bearer ${ownerUatToken}` },
        data: {
          paymentMethods: [
            { method: "CASH", enabled: true, label: "" },
            { method: "MMQR", enabled: true, label: "" },
            { method: "KPAY", enabled: true, label: "" },
            { method: "BANK_TRANSFER", enabled: true, label: "" },
            { method: "CARD", enabled: true, label: "" },
            { method: "CREDIT_NOTE", enabled: true, label: "" },
            { method: "OTHER", enabled: true, label: "" },
          ],
        },
      });
    }

    if (!ownerPreferencesRestored) {
      const ownerLiveToken = await loginForCleanup(
        apiRequest,
        "owner@duwun-star.local",
        "DUWUNSTAR",
      );
      await apiRequest.patch(`${API_BASE_URL}/api/v1/users/me/preferences`, {
        headers: { Authorization: `Bearer ${ownerLiveToken}` },
        data: DEFAULT_PREFERENCES,
      });
    }
  }
});
