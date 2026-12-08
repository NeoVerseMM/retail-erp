import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { ensureOpenCashDrawerForTodayApi } from "./helpers/pos-drawer-helper";
import {
  ensureReadonlyLightEnPreferences,
  loginAsAdminUi,
  measureHorizontalOverflow,
  navigateAdminRoute,
  V33_ACCOUNTS,
  waitForRouteSettled,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

async function addDistinctPosItems(page: Page, minCount = 4, targetCount = 6): Promise<void> {
  const tiles = page.locator('.erp-pos-grid button:not([aria-disabled="true"])');
  await expect(tiles.first()).toBeVisible({ timeout: 15_000 });
  const availableCount = await tiles.count();
  expect(
    availableCount,
    `Expected >= ${minCount} in-stock POS tiles for DUWUNSTAR, found ${availableCount}`,
  ).toBeGreaterThanOrEqual(minCount);

  const clicks = Math.min(targetCount, availableCount);
  for (let i = 0; i < clicks; i += 1) {
    await tiles.nth(i).click();
  }
  await expect
    .poll(async () => page.locator('[data-testid^="pos-cart-line-"]').count())
    .toBeGreaterThanOrEqual(minCount);
}

async function clearPosCartIfNonEmpty(page: Page): Promise<void> {
  const backBtn = page.getByTestId("pos-back-to-cart");
  if (await backBtn.isVisible().catch(() => false)) {
    await backBtn.click().catch(() => undefined);
  }
  const clearBtn = page.getByRole("button", { name: /Clear Cart/i }).first();
  if (
    (await clearBtn.isVisible().catch(() => false)) &&
    (await clearBtn.isEnabled().catch(() => false))
  ) {
    await clearBtn.click();
  }
}

test.describe("Liquid Mist v3.3 — Tier 4: Real-World Operational Flows & POS v3.1.2 Active Cart", () => {
  let context: BrowserContext;
  let page: Page;
  let apiRequest: APIRequestContext;

  test.beforeAll(async ({ browser, playwright }) => {
    apiRequest = await playwright.request.newContext();
    await ensureOpenCashDrawerForTodayApi(apiRequest, V33_ACCOUNTS.readonlyManager);
    context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    page = await context.newPage();
    await loginAsAdminUi(page, V33_ACCOUNTS.readonlyManager);
    await ensureReadonlyLightEnPreferences(page, apiRequest, V33_ACCOUNTS.readonlyManager);
  });

  test.afterAll(async () => {
    await context?.close();
    await apiRequest?.dispose();
  });

  test("Scenario 1: POS v3.1.2 Tablet Two-Pane Active Cart 2-step flow at 1024x768 & 768x1024", async () => {
    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await navigateAdminRoute(page, "/admin/pos");
      await addDistinctPosItems(page, 8, 12);

      for (const vp of [
        { width: 1024, height: 768 },
        { width: 768, height: 1024 },
      ] as const) {
        await page.setViewportSize(vp);

        await expect(page.getByTestId("pos-workspace")).toBeVisible();
        await expect(page.locator("#pos-checkout-dock")).toBeVisible();

        // Step 1: Active Cart list & pinned continue footer
        const cartBody = page.getByTestId("pos-cart-scroll-body");
        const cartStepFooter = page.getByTestId("pos-cart-step-footer");
        const continueBtn = page.getByTestId("pos-continue-checkout");

        await expect(cartBody).toBeVisible();
        await expect(cartStepFooter).toBeVisible();
        await expect(continueBtn).toBeVisible();

        const step1Metrics = await page.evaluate(() => {
          const body = document.querySelector('[data-testid="pos-cart-scroll-body"]');
          const footer = document.querySelector('[data-testid="pos-cart-step-footer"]');
          const contEl = document.querySelector('[data-testid="pos-continue-checkout"]');
          if (!body || !footer || !contEl) {
            return null;
          }

          const lines = body.querySelectorAll('[data-testid^="pos-cart-line-"]');
          const lastEl = lines.length > 0 ? lines[lines.length - 1] : null;
          if (lastEl) {
            lastEl.scrollIntoView({ block: "end", behavior: "instant" });
          }

          const bodyRect = body.getBoundingClientRect();
          const footerRect = footer.getBoundingClientRect();
          const contRect = contEl.getBoundingClientRect();
          const lastRect = lastEl ? lastEl.getBoundingClientRect() : null;

          let lastCovered = true;
          if (lastEl && lastRect) {
            const cx = Math.min(
              lastRect.right - 8,
              Math.max(lastRect.left + 8, lastRect.left + lastRect.width / 2),
            );
            const cy = Math.max(lastRect.top + 4, lastRect.bottom - 4);
            const hit = document.elementFromPoint(cx, cy);
            lastCovered = !(hit && (lastEl === hit || lastEl.contains(hit)));
          }

          const contHitEl = document.elementFromPoint(
            contRect.left + contRect.width / 2,
            contRect.top + contRect.height / 2,
          );

          return {
            overflowY: getComputedStyle(body).overflowY,
            clientHeight: body.clientHeight,
            scrollHeight: body.scrollHeight,
            lineCount: lines.length,
            bodyTop: bodyRect.top,
            bodyBottom: bodyRect.bottom,
            footerTop: footerRect.top,
            lastTop: lastRect?.top ?? null,
            lastBottom: lastRect?.bottom ?? null,
            lastCovered,
            contInViewport: contRect.top >= -1 && contRect.bottom <= window.innerHeight + 1,
            contHit: Boolean(contHitEl && (contEl === contHitEl || contEl.contains(contHitEl))),
          };
        });

        expect(step1Metrics).not.toBeNull();
        expect(step1Metrics!.lineCount).toBeGreaterThanOrEqual(4);
        expect(step1Metrics!.overflowY).toBe("auto");
        expect(step1Metrics!.clientHeight).toBeGreaterThanOrEqual(112);
        expect(step1Metrics!.scrollHeight).toBeGreaterThan(step1Metrics!.clientHeight);
        expect(step1Metrics!.bodyBottom).toBeLessThanOrEqual(step1Metrics!.footerTop + 1);
        expect(step1Metrics!.lastTop!).toBeGreaterThanOrEqual(step1Metrics!.bodyTop - 1);
        expect(step1Metrics!.lastBottom!).toBeLessThanOrEqual(step1Metrics!.bodyBottom + 1);
        expect(step1Metrics!.lastCovered).toBe(false);
        expect(step1Metrics!.contInViewport).toBe(true);
        expect(step1Metrics!.contHit).toBe(true);

        // Step 2: Payment & Complete Sale footer
        await continueBtn.click();
        await expect(page.getByTestId("pos-checkout-region")).toBeVisible();
        await expect(page.getByTestId("pos-complete-footer")).toBeVisible();
        await expect(page.getByTestId("pos-back-to-cart")).toBeVisible();
        await expect(page.getByTestId("pos-payment-method-chips")).toBeVisible();
        await expect(page.getByTestId("pos-grand-total-display")).toBeVisible();
        await expect(page.getByTestId("pos-exact-tender-0")).toBeVisible();

        const step2Metrics = await page.evaluate(() => {
          const checkoutEl = document.querySelector('[data-testid="pos-checkout-region"]');
          const footerEl = document.querySelector('[data-testid="pos-complete-footer"]');
          const submitEl = document.querySelector('[data-testid="pos-complete-checkout-btn"]');
          if (!checkoutEl || !footerEl || !submitEl) {
            return null;
          }
          const checkoutRect = checkoutEl.getBoundingClientRect();
          const footerRect = footerEl.getBoundingClientRect();
          const submitRect = submitEl.getBoundingClientRect();
          const submitHitEl = document.elementFromPoint(
            submitRect.left + submitRect.width / 2,
            submitRect.top + submitRect.height / 2,
          );
          const submitDisabled = (submitEl as HTMLButtonElement).disabled;
          return {
            checkoutBottom: checkoutRect.bottom,
            footerTop: footerRect.top,
            submitInViewport: submitRect.top >= -1 && submitRect.bottom <= window.innerHeight + 1,
            submitHit: Boolean(
              submitHitEl &&
              (submitEl === submitHitEl ||
                submitEl.contains(submitHitEl) ||
                (submitDisabled && (footerEl === submitHitEl || footerEl.contains(submitHitEl)))),
            ),
          };
        });

        expect(step2Metrics).not.toBeNull();
        expect(step2Metrics!.checkoutBottom).toBeLessThanOrEqual(step2Metrics!.footerTop + 1);
        expect(step2Metrics!.submitInViewport).toBe(true);
        expect(step2Metrics!.submitHit).toBe(true);

        // Return to Step 1 cleanly
        await page.getByTestId("pos-back-to-cart").click();
        await expect(cartBody).toBeVisible();

        const overflow = await measureHorizontalOverflow(page);
        expect(overflow.overflowPx).toBe(0);
      }
    } finally {
      await page.setViewportSize({ width: 1280, height: 800 });
      await clearPosCartIfNonEmpty(page);
    }
  });

  test("Scenario 2: POS v3.1.2 Phone (390x844) & Short Viewport (1280x560) floating bar + PosCartSheet", async () => {
    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await navigateAdminRoute(page, "/admin/pos");
      await addDistinctPosItems(page, 8, 12);

      for (const vp of [
        { width: 390, height: 844 },
        { width: 1280, height: 560 },
      ] as const) {
        await page.setViewportSize(vp);

        await expect(page.locator(".pos-floating-bar")).toBeVisible();
        const mobilePill = page.getByTestId("pos-mobile-checkout-pill");
        await expect(mobilePill).toBeVisible();
        await mobilePill.click();

        const sheet = page.getByTestId("pos-cart-sheet");
        await expect(sheet).toBeVisible();
        await expect(sheet.getByTestId("pos-cart-scroll-body")).toBeVisible();
        await expect(sheet.getByTestId("pos-cart-step-footer")).toBeVisible();

        await expect
          .poll(async () =>
            page.evaluate(() => {
              const btn = document.querySelector('[data-testid="pos-continue-checkout"]');
              if (!btn) return false;
              const rect = btn.getBoundingClientRect();
              return rect.bottom <= window.innerHeight + 1;
            }),
          )
          .toBe(true);

        const sheetStep1Metrics = await page.evaluate(() => {
          const body = document.querySelector('[data-testid="pos-cart-scroll-body"]');
          const footer = document.querySelector('[data-testid="pos-cart-step-footer"]');
          const contEl = document.querySelector('[data-testid="pos-continue-checkout"]');
          if (!body || !footer || !contEl) {
            return null;
          }
          const lines = body.querySelectorAll('[data-testid^="pos-cart-line-"]');
          const lastEl = lines[lines.length - 1];
          if (lastEl) {
            lastEl.scrollIntoView({ block: "end", behavior: "instant" });
          }
          const bodyRect = body.getBoundingClientRect();
          const footerRect = footer.getBoundingClientRect();
          const contRect = contEl.getBoundingClientRect();
          const lastRect = lastEl ? lastEl.getBoundingClientRect() : null;

          let lastCovered = true;
          if (lastEl && lastRect) {
            const cx = Math.min(
              lastRect.right - 8,
              Math.max(lastRect.left + 8, lastRect.left + lastRect.width / 2),
            );
            const cy = Math.max(lastRect.top + 4, lastRect.bottom - 4);
            const hit = document.elementFromPoint(cx, cy);
            lastCovered = !(hit && (lastEl === hit || lastEl.contains(hit)));
          }

          const contHitEl = document.elementFromPoint(
            contRect.left + contRect.width / 2,
            contRect.top + contRect.height / 2,
          );

          return {
            bodyBottom: bodyRect.bottom,
            footerTop: footerRect.top,
            lastCovered,
            contInViewport: contRect.top >= -1 && contRect.bottom <= window.innerHeight + 1,
            contHit: Boolean(contHitEl && (contEl === contHitEl || contEl.contains(contHitEl))),
          };
        });

        expect(sheetStep1Metrics).not.toBeNull();
        expect(sheetStep1Metrics!.bodyBottom).toBeLessThanOrEqual(sheetStep1Metrics!.footerTop + 1);
        expect(sheetStep1Metrics!.lastCovered).toBe(false);
        expect(sheetStep1Metrics!.contInViewport).toBe(true);
        expect(sheetStep1Metrics!.contHit).toBe(true);

        await sheet.getByTestId("pos-continue-checkout").click();
        await expect(sheet.getByTestId("pos-checkout-region")).toBeVisible();
        await expect(sheet.getByTestId("pos-complete-footer")).toBeVisible();
        await expect(sheet.getByTestId("pos-back-to-cart")).toBeVisible();

        const sheetStep2Metrics = await page.evaluate(() => {
          const checkoutEl = document.querySelector('[data-testid="pos-checkout-region"]');
          const footerEl = document.querySelector('[data-testid="pos-complete-footer"]');
          const submitEl = document.querySelector('[data-testid="pos-complete-checkout-btn"]');
          if (!checkoutEl || !footerEl || !submitEl) {
            return null;
          }
          const checkoutRect = checkoutEl.getBoundingClientRect();
          const footerRect = footerEl.getBoundingClientRect();
          const submitRect = submitEl.getBoundingClientRect();
          const submitHitEl = document.elementFromPoint(
            submitRect.left + submitRect.width / 2,
            submitRect.top + submitRect.height / 2,
          );
          const submitDisabled = (submitEl as HTMLButtonElement).disabled;
          return {
            checkoutBottom: checkoutRect.bottom,
            footerTop: footerRect.top,
            submitInViewport: submitRect.top >= -1 && submitRect.bottom <= window.innerHeight + 1,
            submitHit: Boolean(
              submitHitEl &&
              (submitEl === submitHitEl ||
                submitEl.contains(submitHitEl) ||
                (submitDisabled && (footerEl === submitHitEl || footerEl.contains(submitHitEl)))),
            ),
          };
        });

        expect(sheetStep2Metrics).not.toBeNull();
        expect(sheetStep2Metrics!.checkoutBottom).toBeLessThanOrEqual(
          sheetStep2Metrics!.footerTop + 1,
        );
        expect(sheetStep2Metrics!.submitInViewport).toBe(true);
        expect(sheetStep2Metrics!.submitHit).toBe(true);

        await sheet.getByTestId("pos-back-to-cart").click();
        await expect(sheet.getByTestId("pos-cart-scroll-body")).toBeVisible();

        await page.getByTestId("pos-cart-sheet-close").click();
        await expect(sheet).toBeHidden();

        const overflow = await measureHorizontalOverflow(page);
        expect(overflow.overflowPx).toBe(0);
      }
    } finally {
      const closeSheet = page.getByTestId("pos-cart-sheet-close");
      if (await closeSheet.isVisible().catch(() => false)) {
        await closeSheet.click().catch(() => undefined);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await clearPosCartIfNonEmpty(page);
    }
  });

  test("Scenario 3: Dashboard (/admin) KPI strip, date range, trend granularity & chart accessibility", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin");

    for (const kpiId of [
      "kpi-card-net-sales",
      "kpi-card-collected-payments",
      "kpi-card-gross-margin",
      "kpi-card-operating-expenses",
      "kpi-card-outstanding-ar",
      "kpi-card-inventory-wac",
    ] as const) {
      await expect(page.getByTestId(kpiId)).toBeVisible();
    }

    await page.getByTestId("dashboard-range-7D").click();
    await expect(page.getByTestId("dashboard-range-7D")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("dashboard-range-30D").click();
    await expect(page.getByTestId("dashboard-range-30D")).toHaveAttribute("aria-pressed", "true");

    await page.getByTestId("dashboard-trend-granularity-WEEKLY").click();
    await expect(page.getByTestId("dashboard-trend-granularity-WEEKLY")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("dashboard-trend-granularity-DAILY").click();

    await page.getByTestId("top-products-metric-quantity").click();
    await expect(page.getByTestId("top-products-metric-quantity")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("top-products-metric-revenue").click();

    const a11yChartCount = await page.locator('main svg[role="img"]').count();
    expect(a11yChartCount).toBeGreaterThanOrEqual(1);
    const srTableCount = await page.locator("main .sr-only table").count();
    expect(srTableCount).toBeGreaterThanOrEqual(1);
  });

  test("Scenario 4: Inventory & Invoices filter chips, tabs, and guaranteed seeded full-page detail/form workflows", async () => {
    // Inventory workflow
    await page.setViewportSize({ width: 1280, height: 800 });
    await navigateAdminRoute(page, "/admin/inventory");

    const stockBandFilter = page.getByTestId("inv-stock-band-filter");
    await expect(stockBandFilter).toBeVisible();
    await stockBandFilter.selectOption("low");
    await expect(stockBandFilter).toHaveAttribute("data-active", "true");
    await stockBandFilter.selectOption("all");
    await expect(stockBandFilter).toHaveAttribute("data-active", "false");

    await page.locator("#inv-search").fill("NonExistentProbeSku");
    await page.locator("#inv-search").fill("");

    await page.getByTestId("inv-tab-adjustments").click();
    await expect(page.getByTestId("inv-tab-adjustments")).toHaveAttribute("aria-selected", "true");

    await page.getByTestId("inventory-adjust-stock-button").click();
    await page.waitForURL("**/admin/inventory/adjustments/new*");
    await expect(page.getByTestId("inventory-adjust-form-page")).toBeVisible();
    await page.getByTestId("page-header-back-link").click();
    await page.waitForURL(/\/admin\/inventory(?:\?.*)?$/);

    // Invoices workflow (guaranteed seeded finalized invoices in DUWUNSTAR — zero silent skips)
    await navigateAdminRoute(page, "/admin/invoices");

    const statusDropdown = page.getByTestId("invoices-status-filter");
    await expect(statusDropdown).toBeVisible({ timeout: 10_000 });
    await statusDropdown.selectOption("FINALIZED");
    await expect(statusDropdown).toHaveAttribute("data-active", "true");

    const sourceTypeDropdown = page.getByTestId("invoices-source-type-filter");
    await expect(sourceTypeDropdown).toBeVisible();
    await sourceTypeDropdown.selectOption("LIVE_SALE");
    await expect(sourceTypeDropdown).toHaveAttribute("data-active", "true");
    await sourceTypeDropdown.selectOption("");

    await page.getByTestId("invoices-new-draft-button").click();
    await page.waitForURL("**/admin/invoices/new*");
    await expect(page.getByTestId("invoice-create-page")).toBeVisible();
    await page.getByTestId("page-header-back-link").click();
    await page.waitForURL(/\/admin\/invoices(?:\?.*)?$/);

    const firstRow = page.locator("tr.erp-row-clickable").first();
    await expect(firstRow).toBeVisible({ timeout: 10_000 });
    await firstRow.click();
    await page.waitForURL(/\/admin\/invoices\/(?!new)[^/?#]+/);
    await expect(page.getByTestId("invoice-detail-page")).toBeVisible();
    await page.getByTestId("page-header-back-link").click();
    await page.waitForURL(/\/admin\/invoices(?:\?.*)?$/);
  });

  test("Scenario 5: Public / -> /login EN/MY switching & responsive portal continuity", async ({
    browser,
  }) => {
    const publicContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const publicPage = await publicContext.newPage();

    try {
      await publicPage.goto("/");
      await waitForRouteSettled(publicPage);

      const mainEl = publicPage.locator("main");
      await expect(mainEl).toHaveAttribute("data-locale", "EN");
      await publicPage.getByTestId("home-locale-MY").click();
      await expect(mainEl).toHaveAttribute("data-locale", "MY");
      await expect(mainEl).toHaveAttribute("lang", "my");

      await publicPage.getByTestId("home-workspace-login-card").click();
      await publicPage.waitForURL("**/login?lang=my");
      await waitForRouteSettled(publicPage);

      await expect(publicPage.locator("main")).toHaveAttribute("data-locale", "MY");
      await expect(publicPage.getByTestId("login-locale-MY")).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      await publicPage.getByTestId("login-locale-EN").click();
      await expect(publicPage.locator("main")).toHaveAttribute("data-locale", "EN");
      await expect(publicPage.locator("main")).toHaveAttribute("lang", "en");

      const overflow = await measureHorizontalOverflow(publicPage);
      expect(overflow.overflowPx).toBe(0);
    } finally {
      await publicContext.close();
    }
  });
});
