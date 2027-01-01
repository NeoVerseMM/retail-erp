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

test.describe.configure({ mode: "serial" });

const REQUIRED_8_VIEWPORTS = [
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1280x800", width: 1280, height: 800 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "430x932", width: 430, height: 932 },
  { name: "390x844", width: 390, height: 844 },
  { name: "360x800", width: 360, height: 800 },
] as const;

test.describe("General Ledger UI Refactor + POS Compact UI Refinement", () => {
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

  test("General Ledger uses shared GlassDatePicker/RangePicker, single-row tabs, neutral account types, and unclipped tables", async () => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/accounting");
    await expect(page.getByTestId("accounting-workspace")).toBeVisible({ timeout: 15_000 });

    // 1. Trial Balance: zero raw <input type="date">, shared GlassDatePicker interactive
    await expect(page.locator('input[type="date"]')).toHaveCount(0);
    const tbFromBtn = page.getByTestId("tb-from-date-picker");
    await expect(tbFromBtn).toBeVisible();
    await tbFromBtn.click();
    await expect(page.locator('[data-lg-popup="true"][data-open="true"]').first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-lg-popup="true"][data-open="true"]')).toHaveCount(0);

    // Account Type badges in Trial Balance are neutral and icon-free
    const tbTypeCheck = await page.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('table.responsive-table tbody td:nth-child(2) .erp-status-badge'));
      return {
        count: cells.length,
        allNeutral: cells.every((el) => el.getAttribute("data-status-tone") === "neutral"),
        svgCount: cells.reduce((sum, el) => sum + el.querySelectorAll("svg").length, 0),
      };
    });
    expect(tbTypeCheck.count).toBeGreaterThan(0);
    expect(tbTypeCheck.allNeutral).toBe(true);
    expect(tbTypeCheck.svgCount).toBe(0);

    // 2. Balance Sheet: shared GlassDatePicker, zero raw <input type="date">
    await page.getByTestId("accounting-tab-balance-sheet").click();
    await expect(page.getByTestId("bs-as-of-date-picker")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('input[type="date"]')).toHaveCount(0);

    // 3. Cash Flow: shared GlassDateRangePicker, zero raw <input type="date">
    await page.getByTestId("accounting-tab-cash-flow").click();
    await expect(page.getByTestId("cf-date-range-picker")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('input[type="date"]')).toHaveCount(0);

    // 4. Journal Entries: shared GlassDateRangePicker, table fits cleanly at 1440px without clipping Amount
    await page.getByTestId("accounting-tab-journals").click();
    await expect(page.getByTestId("journals-date-range-picker")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('input[type="date"]')).toHaveCount(0);
    await page.waitForTimeout(300);
    const journalsFit = await page.evaluate(() => {
      const container = document.querySelector<HTMLElement>(".responsive-table-container");
      if (!container) return { ok: true, diff: 0 };
      const diff = Math.round(container.scrollWidth - container.clientWidth);
      return { ok: diff <= 2, diff };
    });
    expect(journalsFit.ok, `Journals table clipped by ${journalsFit.diff}px at 1440px`).toBe(true);

    // 5. Chart of Accounts: neutral icon-free account types, click through to Account Ledger (shared date range picker)
    await page.getByTestId("accounting-tab-accounts").click();
    await expect(page.locator("#accounting-accounts-search")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("#coa-list-heading")).toBeAttached({ timeout: 10_000 });
    await expect(page.locator("table.responsive-table tbody td:nth-child(3) .erp-status-badge").first()).toBeVisible({
      timeout: 10_000,
    });
    const coaTypeCheck = await page.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('table.responsive-table tbody td:nth-child(3) .erp-status-badge'));
      return {
        count: cells.length,
        allNeutral: cells.every((el) => el.getAttribute("data-status-tone") === "neutral"),
        svgCount: cells.reduce((sum, el) => sum + el.querySelectorAll("svg").length, 0),
      };
    });
    expect(coaTypeCheck.count).toBeGreaterThan(0);
    expect(coaTypeCheck.allNeutral).toBe(true);
    expect(coaTypeCheck.svgCount).toBe(0);

    // Navigate to first account ledger and verify shared GlassDateRangePicker
    await page.locator("table.responsive-table tbody tr a").first().click();
    await expect(page.getByTestId("account-ledger-page")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("ledger-date-range-picker")).toBeVisible();
    await expect(page.locator('input[type="date"]')).toHaveCount(0);
  });

  test("POS refines passive qty badge, aligned qty stepper, compact text-first payment wrap, and compact Complete CTA", async () => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/pos");
    const firstTile = page.locator("button[data-sku]:not([disabled])").first();
    await expect(firstTile).toBeVisible({ timeout: 15_000 });
    await firstTile.click();
    await page.waitForTimeout(250);

    // Vela POS tile in-cart primary pill + aligned 32px qty stepper and Price/Unit trigger
    const qtyMetrics = await page.evaluate(() => {
      const badge = document.querySelector<HTMLElement>('[data-testid^="pos-incart-pill-"]');
      const editBtn = document.querySelector<HTMLElement>('[data-testid="pos-line-edit-0"]');
      const capsule = document.querySelector<HTMLElement>(".pos-qty-capsule");
      return {
        badgePresent: Boolean(badge),
        badgeHasVelaActive: Boolean(badge?.classList.contains("pos-vela-add-pill--active")),
        editH: editBtn ? Math.round(editBtn.getBoundingClientRect().height) : 0,
        capsuleH: capsule ? Math.round(capsule.getBoundingClientRect().height) : 0,
        capsuleShadow: capsule ? getComputedStyle(capsule).boxShadow : null,
      };
    });
    expect(qtyMetrics.badgePresent).toBe(true);
    expect(qtyMetrics.badgeHasVelaActive).toBe(true);
    expect(qtyMetrics.capsuleShadow).toBe("none");
    expect(Math.abs(qtyMetrics.editH - qtyMetrics.capsuleH)).toBeLessThanOrEqual(2);

    // Payment step: compact flex-wrap text-first pills (zero per-method icons), compact CTA
    const cont = page.getByTestId("pos-continue-checkout");
    if (await cont.isVisible().catch(() => false)) {
      await cont.click();
    }
    await expect(page.getByTestId("pos-payment-method-chips")).toBeVisible({ timeout: 10_000 });

    // Verify tender amount input has no inner double focus-visible outline colliding with MMK
    const tenderInput = page.locator('input[id^="tender-amount-"]').first();
    await tenderInput.focus();
    const tenderOutlineStyle = await tenderInput.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(tenderOutlineStyle).toBe("none");

    const payMetrics = await page.evaluate(() => {
      const wrap = document.querySelector<HTMLElement>('[data-testid="pos-payment-method-chips"]');
      const chips = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="pos-chip-"]'));
      const bills = Array.from(document.querySelectorAll<HTMLElement>(".pos-bill-pill"));
      const completeBtn = document.querySelector<HTMLElement>(
        '[data-testid="pos-complete-checkout-btn"]',
      );
      const chipWidths = chips.map((c) => Math.round(c.getBoundingClientRect().width));
      const chipMaxH = Math.max(...chips.map((c) => Math.round(c.getBoundingClientRect().height)));
      const iconCount = chips.reduce((sum, c) => sum + c.querySelectorAll("svg").length, 0);
      const wrapRect = wrap?.getBoundingClientRect();
      return {
        chipCount: chips.length,
        iconCount,
        chipMaxH,
        distinctWidths: new Set(chipWidths).size,
        wrapHeight: wrapRect ? Math.round(wrapRect.height) : 0,
        billShadowsNone: bills.every((b) => getComputedStyle(b).boxShadow === "none"),
        completeBtnH: completeBtn ? Math.round(completeBtn.getBoundingClientRect().height) : 0,
      };
    });
    expect(payMetrics.chipCount).toBeGreaterThanOrEqual(4);
    expect(payMetrics.iconCount).toBe(0);
    expect(payMetrics.chipMaxH).toBeLessThanOrEqual(38);
    expect(payMetrics.distinctWidths).toBeGreaterThanOrEqual(2);
    expect(payMetrics.wrapHeight).toBeLessThanOrEqual(92);
    expect(payMetrics.billShadowsNone).toBe(true);
    expect(payMetrics.completeBtnH).toBeGreaterThanOrEqual(38);
    expect(payMetrics.completeBtnH).toBeLessThanOrEqual(44);
  });

  test("Verifies all 8 viewports (360px–1920px) across EN/MY × Light/Dark on GL & POS with single-row scrollable tabs and zero overflow", async () => {
    test.setTimeout(240_000);

    for (const mode of [
      { locale: "EN" as const, themeMode: "LIGHT" as const },
      { locale: "MY" as const, themeMode: "LIGHT" as const },
      { locale: "EN" as const, themeMode: "DARK" as const },
      { locale: "MY" as const, themeMode: "DARK" as const },
    ]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await switchAdminPreferencesUi(page, mode);

      // General Ledger across all 8 viewports
      await navigateAdminRoute(page, "/admin/accounting");
      await expect(page.getByTestId("accounting-workspace")).toBeVisible({ timeout: 15_000 });
      for (const vp of REQUIRED_8_VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(80);
        const overflow = await measureHorizontalOverflow(page);
        expect(
          overflow.overflowPx,
          `${mode.locale}/${mode.themeMode} /admin/accounting @ ${vp.name} overflow: ${overflow.culprits.join(" | ")}`,
        ).toBeLessThanOrEqual(1);

        // WorklistTabs stays single-row (<= 52px tall even in Myanmar at 360px!)
        const tablistH = await page.evaluate(() => {
          const el = document.querySelector<HTMLElement>('[role="tablist"]');
          return el ? Math.round(el.getBoundingClientRect().height) : 0;
        });
        expect(
          tablistH,
          `${mode.locale}/${mode.themeMode} tablist wrapped on ${vp.name} (${tablistH}px)`,
        ).toBeLessThanOrEqual(52);
      }

      // POS across all 8 viewports
      await page.setViewportSize({ width: 1440, height: 900 });
      await navigateAdminRoute(page, "/admin/pos");
      await expect(page.locator("button[data-sku]").first()).toBeVisible({ timeout: 15_000 });
      for (const vp of REQUIRED_8_VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(80);
        const overflow = await measureHorizontalOverflow(page);
        expect(
          overflow.overflowPx,
          `${mode.locale}/${mode.themeMode} /admin/pos @ ${vp.name} overflow: ${overflow.culprits.join(" | ")}`,
        ).toBeLessThanOrEqual(1);
      }
    }
  });
});
