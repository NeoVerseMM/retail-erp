import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import {
  ensureReadonlyLightEnPreferences,
  loginAsAdminUi,
  measureHorizontalOverflow,
  navigateAdminRoute,
  switchAdminPreferencesUi,
  V33_ACCOUNTS,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

test.describe("Liquid Mist v3.3 — Neutral-First, Indigo-Led Color Usage Optimization", () => {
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
    await ensureReadonlyLightEnPreferences(page, apiRequest, V33_ACCOUNTS.readonlyManager).catch(
      () => {},
    );
    await context?.close();
    await apiRequest?.dispose();
  });

  test("verifies True Dark POS category chips, product selection, payment selection, and preserved stock alerts", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchAdminPreferencesUi(page, { themeMode: "DARK", locale: "EN" });
    await navigateAdminRoute(page, "/admin/pos");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "DARK");

    // 1. Selected category chip in True Dark uses restrained dark-indigo (#161d31) + Periwinkle (#8ab4ff), NOT bright white
    await expect(page.locator('.erp-chip[aria-pressed="true"]').first()).toBeVisible({
      timeout: 15_000,
    });
    const activeCatChipColors = await page.evaluate(() => {
      const chip = document.querySelector<HTMLElement>('.erp-chip[aria-pressed="true"]');
      if (!chip) return null;
      const cs = getComputedStyle(chip);
      return { bg: cs.backgroundColor, color: cs.color, border: cs.borderColor };
    });
    expect(activeCatChipColors).toEqual({
      bg: "rgb(22, 29, 49)",
      color: "rgb(138, 180, 255)",
      border: "rgb(45, 61, 102)",
    });

    // 2. Unselected product tile in Option A (Liquid Mist v3.5) uses calm neutral obsidian border (#282830), NOT loud blue
    const firstTile = page.locator('button[data-sku]:not([aria-disabled="true"])').first();
    await expect(firstTile).toBeVisible();
    const unselectedBorder = await firstTile.evaluate((el) => getComputedStyle(el).borderColor);
    expect(unselectedBorder).toBe("rgb(40, 40, 48)");

    // 3. Selecting a product applies quiet soft indigo edge (#2d3d66) + Royal Indigo x1 jewel pill (no double shadow ring)
    await firstTile.click();
    await page.waitForTimeout(300);
    const selectedStyles = await firstTile.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { border: cs.borderColor, shadow: cs.boxShadow };
    });
    expect(selectedStyles.border).toBe("rgb(45, 61, 102)");
    expect(selectedStyles.shadow).toBe("none");
    await expect(firstTile.locator('[data-testid^="pos-incart-pill-"]')).toBeVisible();

    // 4. Advance to Payment step and verify selected Liquid Glass payment pill uses vivid Royal Indigo gradient + white ink
    const checkoutBtn = page.getByRole("button", { name: /Continue to Checkout/i });
    await expect(checkoutBtn).toBeEnabled();
    await checkoutBtn.click();
    await page.waitForTimeout(250);

    const paymentPillStyles = await page.evaluate(() => {
      const pill = document.querySelector<HTMLElement>(
        '[data-testid="pos-payment-method-chips"] .pos-pay-pill[aria-pressed="true"]',
      );
      if (!pill) return null;
      const cs = getComputedStyle(pill);
      return {
        text: pill.textContent?.trim(),
        bgImage: cs.backgroundImage,
        color: cs.color,
      };
    });
    expect(paymentPillStyles?.bgImage).toContain("linear-gradient");
    expect(paymentPillStyles?.color).toBe("rgb(255, 255, 255)");
  });

  test("verifies Dashboard trend chart uses Ocean Teal secondary & neutral dashed expenses, Inventory preserves warnings, and Invoices use Periwinkle links", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchAdminPreferencesUi(page, { themeMode: "DARK", locale: "EN" });
    await navigateAdminRoute(page, "/admin");

    // Dashboard trend chart polylines: Net Sales = --accent-interactive, Collected = --accent-teal, Expenses = --text-muted
    await expect(page.locator('svg polyline[stroke="var(--accent-teal)"]').first()).toBeVisible({
      timeout: 15_000,
    });
    const chartStrokes = await page.evaluate(() => {
      const lines = Array.from(document.querySelectorAll<SVGPolylineElement>("svg polyline"));
      return lines.map((line) => ({
        strokeAttr: line.getAttribute("stroke"),
        dash: line.getAttribute("stroke-dasharray"),
      }));
    });
    expect(chartStrokes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ strokeAttr: "var(--accent-interactive)" }),
        expect.objectContaining({ strokeAttr: "var(--accent-teal)" }),
        expect.objectContaining({ strokeAttr: "var(--text-muted)", dash: "5 3" }),
      ]),
    );

    // Inventory: Visible Stock Value KPI icon is neutral muted (not decorative blue);
    // Low Stock A2 pill uses neutral surface + crisp primary label + amber semantic filled micro-glyph
    await navigateAdminRoute(page, "/admin/inventory");
    const inventoryCheck = await page.evaluate(() => {
      const valueCard = document.querySelector('[data-testid="metric-visible-wac-value"]');
      const lowBadge = document.querySelector<HTMLElement>('[data-status-tone="warning"]');
      const lowGlyph = lowBadge?.querySelector<SVGElement>("svg");
      const iconColor = valueCard?.querySelector("svg")
        ? getComputedStyle(valueCard.querySelector("svg")!).color
        : null;
      return {
        iconColor,
        lowBadgeTextColor: lowBadge ? getComputedStyle(lowBadge).color : null,
        lowGlyphColor: lowGlyph ? getComputedStyle(lowGlyph).color : null,
      };
    });
    if (inventoryCheck.iconColor) {
      expect(inventoryCheck.iconColor).toBe("rgb(154, 154, 164)");
    }
    if (inventoryCheck.lowGlyphColor) {
      expect(inventoryCheck.lowGlyphColor).toBe("rgb(255, 159, 10)");
      expect(inventoryCheck.lowBadgeTextColor).toBe("rgb(250, 250, 250)");
    }

    // Invoices: invoice number renders as Periwinkle interactive link in True Dark, and active FilterDropdown uses dark-indigo soft surface
    await navigateAdminRoute(page, "/admin/invoices");
    await expect(page.locator("td[data-stack-primary] a").first()).toBeVisible();
    const darkLinkColor = await page.evaluate(() => {
      const invLink = document.querySelector<HTMLAnchorElement>("td[data-stack-primary] a");
      return invLink ? getComputedStyle(invLink).color : null;
    });
    const darkBalanceFilter = page.getByTestId("invoices-balance-filter");
    await darkBalanceFilter.selectOption("UNPAID");
    await expect(darkBalanceFilter).toHaveAttribute("data-active", "true");
    await expect
      .poll(() => darkBalanceFilter.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe("rgb(22, 29, 49)");
    await expect
      .poll(() => darkBalanceFilter.evaluate((el) => getComputedStyle(el).color))
      .toBe("rgb(138, 180, 255)");
    expect(darkLinkColor).toBe("rgb(138, 180, 255)");
    await darkBalanceFilter.selectOption("");
  });

  test("preserves Light Mode selected chip styling & invoice link contrast across EN and MY", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });
    await navigateAdminRoute(page, "/admin/invoices");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "LIGHT");
    await expect(page.locator("td[data-stack-primary] a").first()).toBeVisible();
    const lightLinkColor = await page.evaluate(() => {
      const invLink = document.querySelector<HTMLAnchorElement>("td[data-stack-primary] a");
      return invLink ? getComputedStyle(invLink).color : null;
    });
    const lightBalanceFilter = page.getByTestId("invoices-balance-filter");
    await lightBalanceFilter.selectOption("UNPAID");
    await expect(lightBalanceFilter).toHaveAttribute("data-active", "true");
    await expect
      .poll(() => lightBalanceFilter.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe("rgb(238, 241, 255)");
    await expect
      .poll(() => lightBalanceFilter.evaluate((el) => getComputedStyle(el).color))
      .toBe("rgb(45, 67, 214)");
    expect(lightLinkColor).toBe("rgb(45, 67, 214)");
    await lightBalanceFilter.selectOption("");

    // POS category chips use airy soft-indigo selected pill styling in Light Mode (no harsh dark navy fill)
    await navigateAdminRoute(page, "/admin/pos");
    const lightActivePosChip = page.locator('.erp-chip[aria-pressed="true"]').first();
    await expect(lightActivePosChip).toBeVisible();
    await expect
      .poll(() => lightActivePosChip.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe("rgb(238, 241, 255)");
    await expect
      .poll(() => lightActivePosChip.evaluate((el) => getComputedStyle(el).color))
      .toBe("rgb(45, 67, 214)");

    // Light + MY & Dark + MY zero horizontal overflow check
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "MY" });
    await navigateAdminRoute(page, "/admin");
    expect((await measureHorizontalOverflow(page)).overflowPx).toBeLessThanOrEqual(1);

    await switchAdminPreferencesUi(page, { themeMode: "DARK", locale: "MY" });
    await navigateAdminRoute(page, "/admin");
    expect((await measureHorizontalOverflow(page)).overflowPx).toBeLessThanOrEqual(1);
  });

  test("Design System Explorer renders Color Usage Guidelines with dual Light/Dark previews and zero overflow", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchAdminPreferencesUi(page, { themeMode: "DARK", locale: "EN" });
    await navigateAdminRoute(page, "/admin/design-system");
    await expect(page.getByTestId("design-system-page")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("ds-tab-foundations").click();

    await expect(page.getByTestId("ds-color-usage-guidelines")).toBeVisible();
    await expect(page.getByTestId("ds-color-usage-do-dont")).toBeVisible();
    await expect(page.getByTestId("ds-color-usage-states")).toBeVisible();
    await expect(page.getByTestId("ds-color-usage-chart-rules")).toBeVisible();
    await expect(page.getByTestId("ds-color-usage-preview-light")).toBeVisible();
    await expect(page.getByTestId("ds-color-usage-preview-dark")).toBeVisible();
    await expect(page.getByTestId("ds-apple-signal-floating-controls")).toBeVisible();

    // Verify dual Light & True Dark previews preserve their exact selected-chip styling simultaneously
    const dualChips = await page.evaluate(() => {
      const lightChip = document.querySelector<HTMLElement>(
        '[data-testid="ds-color-usage-preview-light"] .erp-chip[aria-pressed="true"]',
      );
      const darkChip = document.querySelector<HTMLElement>(
        '[data-testid="ds-color-usage-preview-dark"] .erp-chip[aria-pressed="true"]',
      );
      return {
        lightBg: lightChip ? getComputedStyle(lightChip).backgroundColor : null,
        lightColor: lightChip ? getComputedStyle(lightChip).color : null,
        darkBg: darkChip ? getComputedStyle(darkChip).backgroundColor : null,
        darkColor: darkChip ? getComputedStyle(darkChip).color : null,
      };
    });
    expect(dualChips).toEqual({
      lightBg: "rgb(238, 241, 255)",
      lightColor: "rgb(45, 67, 214)",
      darkBg: "rgb(22, 29, 49)",
      darkColor: "rgb(138, 180, 255)",
    });
    expect((await measureHorizontalOverflow(page)).overflowPx).toBeLessThanOrEqual(1);

    // Confirm mobile viewport 390x844 has zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    expect((await measureHorizontalOverflow(page)).overflowPx).toBeLessThanOrEqual(1);

    // Verify Live Components Destructive button renders crisp white ink in Dark Mode alongside Floating Pill hierarchy & Crisp White Alert Discs
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId("ds-tab-components").click();
    await expect(page.getByTestId("ds-floating-pill-hierarchy")).toBeVisible();
    const darkDestructiveTextColor = await page
      .locator(".erp-btn-destructive")
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    expect(darkDestructiveTextColor).toBe("rgb(255, 255, 255)");

    const darkAlertDiscAudit = await page.evaluate(() => {
      const destructiveWell = document.querySelector<HTMLElement>(
        '.erp-alert[data-alert-variant="destructive"] .erp-alert-icon-well',
      );
      const alertBox = document.querySelector<HTMLElement>(
        '.erp-alert[data-alert-variant="destructive"]',
      );
      if (!destructiveWell || !alertBox) return null;
      const wellCs = getComputedStyle(destructiveWell);
      const alertCs = getComputedStyle(alertBox);
      const beforeCs = getComputedStyle(alertBox, "::before");
      const wellRect = destructiveWell.getBoundingClientRect();
      const alertRect = alertBox.getBoundingClientRect();
      const alertCenterDeltaPx = Math.abs(
        wellRect.top + wellRect.height / 2 - (alertRect.top + alertRect.height / 2),
      );
      return {
        discBgColor: wellCs.backgroundColor,
        discRadius: wellCs.borderRadius,
        glyphColor: wellCs.color,
        borderLeftWidth: alertCs.borderInlineStartWidth,
        uniformPerimeterBorder:
          alertCs.borderTopColor === alertCs.borderRightColor &&
          alertCs.borderRightColor === alertCs.borderBottomColor &&
          alertCs.borderBottomColor === alertCs.borderLeftColor,
        beforeContent: beforeCs.content,
        verticallyCentered: alertCenterDeltaPx <= 1,
      };
    });
    expect(darkAlertDiscAudit).toEqual({
      discBgColor: "rgb(255, 255, 255)",
      discRadius: "9999px",
      glyphColor: "rgb(255, 59, 48)",
      borderLeftWidth: "1px",
      uniformPerimeterBorder: true,
      beforeContent: "none",
      verticallyCentered: true,
    });

    await page.getByRole("button", { name: "Error Toast" }).click();
    const errorToast = page.getByTestId("erp-toast-error").first();
    await expect(errorToast).toBeVisible();
    const toastCenterDeltaPx = await errorToast.evaluate((toastEl) => {
      const wellEl = toastEl.querySelector<HTMLElement>(".erp-toast-icon-well");
      if (!wellEl) return 999;
      const toastRect = toastEl.getBoundingClientRect();
      const wellRect = wellEl.getBoundingClientRect();
      return Math.abs(wellRect.top + wellRect.height / 2 - (toastRect.top + toastRect.height / 2));
    });
    expect(toastCenterDeltaPx).toBeLessThanOrEqual(1);

    const recoveryBtn = page.getByTestId("ds-alert-recovery-demo-btn");
    await expect(recoveryBtn).toBeVisible();
    await recoveryBtn.click();
    await expect(recoveryBtn).toContainText("Approved");
    await recoveryBtn.click();

    // Restore clean Light/EN state
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });
  });
});
