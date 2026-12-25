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

const MATRIX_9_VIEWPORTS = [
  { name: "320x800", width: 320, height: 800 },
  { name: "375x812", width: 375, height: 812 },
  { name: "390x844", width: 390, height: 844 },
  { name: "430x932", width: 430, height: 932 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "1280x800", width: 1280, height: 800 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1920x1080", width: 1920, height: 1080 },
] as const;

async function openPosPayStepWithChangeDue(page: Page, vp: { width: number; height: number }) {
  await page.setViewportSize(vp);
  await navigateAdminRoute(page, "/admin/pos");
  await expect(page.locator("button[data-sku]:not([disabled])").first()).toBeVisible({
    timeout: 15_000,
  });

  const addOneProduct = async () => {
    const tile = page.locator("button[data-sku]:not([disabled])").first();
    await tile.click();
    await page.waitForTimeout(250);
  };

  if (vp.width < 1024) {
    const pill = page.getByTestId("pos-mobile-checkout-pill");
    if (await pill.isVisible().catch(() => false)) {
      const txt = await pill.innerText();
      if (/^0\s|0\.00/.test(txt.trim()) || txt.includes("0 မျိုး") || txt.includes("0 item")) {
        await addOneProduct();
      }
      await pill.click();
      await page.waitForTimeout(250);
    }
    const cont = page.getByTestId("pos-continue-checkout");
    if (await cont.isVisible().catch(() => false)) {
      await cont.click();
    }
  } else {
    const checkoutVisible = await page
      .getByTestId("pos-checkout-region")
      .isVisible()
      .catch(() => false);
    if (!checkoutVisible) {
      const cont = page.getByTestId("pos-continue-checkout");
      if (!(await cont.isEnabled().catch(() => false))) {
        await addOneProduct();
      }
      await cont.click();
    }
  }

  await expect(page.getByTestId("pos-checkout-region")).toBeVisible({ timeout: 10_000 });
  const cashChip = page.getByTestId("pos-chip-CASH");
  await cashChip.click();
  const tenderInput = page.locator('input[id^="tender-amount-"]').first();
  await tenderInput.fill("999000");
  await page.waitForTimeout(250);
}

test.describe("Liquid Mist v3.5.2 — Compact POS Payment Panel & 9-Viewport Overflow QA", () => {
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

  test("validates POS payment grid, quick-cash bills, Change Due non-overlap, scroll clearance & Complete CTA across EN/MY × Light/Dark", async () => {
    test.setTimeout(180_000);

    const combos = [
      {
        locale: "EN" as const,
        themeMode: "LIGHT" as const,
        viewports: [
          { width: 1440, height: 900 },
          { width: 1024, height: 768 },
          { width: 390, height: 844 },
        ],
      },
      {
        locale: "EN" as const,
        themeMode: "DARK" as const,
        viewports: [
          { width: 1440, height: 900 },
          { width: 1024, height: 768 },
        ],
      },
      {
        locale: "MY" as const,
        themeMode: "LIGHT" as const,
        viewports: [
          { width: 1440, height: 900 },
          { width: 1024, height: 768 },
          { width: 390, height: 844 },
        ],
      },
      {
        locale: "MY" as const,
        themeMode: "DARK" as const,
        viewports: [
          { width: 1440, height: 900 },
          { width: 1024, height: 768 },
        ],
      },
    ];

    for (const combo of combos) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await switchAdminPreferencesUi(page, {
        themeMode: combo.themeMode,
        locale: combo.locale,
      });

      for (const vp of combo.viewports) {
        const tag = `${combo.locale}/${combo.themeMode} ${vp.width}x${vp.height}`;
        await openPosPayStepWithChangeDue(page, vp);

        // (a) Zero horizontal overflow
        const overflow = await measureHorizontalOverflow(page);
        expect(
          overflow.overflowPx,
          `${tag}: horizontal overflow (${overflow.culprits.join(" | ")})`,
        ).toBeLessThanOrEqual(1);

        const metrics = await page.evaluate(() => {
          const labelEl = document.querySelector('[data-testid="pos-settlement-label"]');
          const amountEl = document.querySelector('[data-testid="pos-settlement-amount"]');
          const chipsWrap = document.querySelector('[data-testid="pos-payment-method-chips"]');
          const chips = Array.from(document.querySelectorAll('[data-testid^="pos-chip-"]'));
          const bills = Array.from(
            document.querySelectorAll('[data-testid^="pos-quick-cash-btn-"]'),
          );
          const checkoutRegion = document.querySelector('[data-testid="pos-checkout-region"]');
          const footer = document.querySelector('[data-testid="pos-complete-footer"]');
          const completeBtn = document.querySelector('[data-testid="pos-complete-checkout-btn"]');

          const lr = labelEl?.getBoundingClientRect();
          const ar = amountEl?.getBoundingClientRect();
          const settlementIntersects =
            lr && ar
              ? !(
                  lr.right <= ar.left + 0.5 ||
                  ar.right <= lr.left + 0.5 ||
                  lr.bottom <= ar.top + 0.5 ||
                  ar.bottom <= lr.top + 0.5
                )
              : false;

          const chipRects = chips.map((c) => c.getBoundingClientRect());
          const chipCols = new Set(chipRects.map((r) => Math.round(r.left / 4) * 4)).size;
          const chipMaxH = chipRects.length ? Math.max(...chipRects.map((r) => r.height)) : 0;

          const billMaxH = bills.length
            ? Math.max(...bills.map((b) => b.getBoundingClientRect().height))
            : 0;

          let lastControlBottom: number | null = null;
          let footerTop: number | null = null;
          if (checkoutRegion && footer) {
            checkoutRegion.scrollTop = checkoutRegion.scrollHeight;
            const cr = checkoutRegion.getBoundingClientRect();
            const fr = footer.getBoundingClientRect();
            const last = checkoutRegion.lastElementChild?.getBoundingClientRect();
            lastControlBottom = last ? Math.min(last.bottom, cr.bottom) : cr.bottom;
            footerTop = fr.top;
          }

          let completeBtnH = 0;
          let completeSvgMidDelta = 0;
          if (completeBtn) {
            const br = completeBtn.getBoundingClientRect();
            const svg = completeBtn.querySelector("svg")?.getBoundingClientRect();
            const span = completeBtn.querySelector("span")?.getBoundingClientRect();
            completeBtnH = Math.round(br.height);
            completeSvgMidDelta =
              svg && span
                ? Math.abs(svg.top + svg.height / 2 - (span.top + span.height / 2))
                : 0;
          }

          return {
            hasSettlement: Boolean(labelEl && amountEl),
            settlementIntersects,
            chipsWrapW: chipsWrap ? chipsWrap.getBoundingClientRect().width : 0,
            chipCols,
            chipMaxH: Math.round(chipMaxH),
            billMaxH: Math.round(billMaxH),
            lastControlBottom,
            footerTop,
            completeBtnH,
            completeSvgMidDelta,
          };
        });

        // (b) Settlement label and amount rects do not intersect
        expect(metrics.hasSettlement, `${tag}: settlement label/amount present`).toBe(true);
        expect(metrics.settlementIntersects, `${tag}: settlement label overlaps amount`).toBe(false);

        // (c) Payment method chips <= 40px & >= 2 items side-by-side when width >= 240px
        expect(metrics.chipMaxH, `${tag}: pos-chip height <= 40px`).toBeLessThanOrEqual(40);
        if (metrics.chipsWrapW >= 240) {
          expect(metrics.chipCols, `${tag}: pay chips >= 2 columns`).toBeGreaterThanOrEqual(2);
        }

        // (d) Quick-cash bills <= 40px
        if (metrics.billMaxH > 0) {
          expect(metrics.billMaxH, `${tag}: quick-cash bill height <= 40px`).toBeLessThanOrEqual(
            40,
          );
        }

        // (e) After scroll, last payment control clears sticky footer
        expect(
          metrics.lastControlBottom!,
          `${tag}: payment content hidden behind footer`,
        ).toBeLessThanOrEqual(metrics.footerTop! + 1);

        // (f) Complete button compact height 38..48px & icon vertically centered <= 3px
        expect(metrics.completeBtnH, `${tag}: complete btn >= 38px`).toBeGreaterThanOrEqual(38);
        expect(metrics.completeBtnH, `${tag}: complete btn <= 48px`).toBeLessThanOrEqual(48);
        expect(
          metrics.completeSvgMidDelta,
          `${tag}: complete btn icon/text midline <= 3px`,
        ).toBeLessThanOrEqual(3);
      }
    }
  });

  test("verifies zero horizontal overflow across 9 viewports (320px–1920px) on core routes in MY+LIGHT and EN+DARK", async () => {
    test.setTimeout(180_000);

    const routes = [
      "/admin",
      "/admin/pos",
      "/admin/catalog",
      "/admin/invoices",
      "/admin/design-system",
    ] as const;

    for (const mode of [
      { locale: "MY" as const, themeMode: "LIGHT" as const },
      { locale: "EN" as const, themeMode: "DARK" as const },
    ]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await switchAdminPreferencesUi(page, mode);

      for (const route of routes) {
        await navigateAdminRoute(page, route);
        for (const vp of MATRIX_9_VIEWPORTS) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.waitForTimeout(100);
          const overflow = await measureHorizontalOverflow(page);
          expect(
            overflow.overflowPx,
            `${mode.locale}/${mode.themeMode} ${route} @ ${vp.name} overflow (culprits: ${overflow.culprits.join(" | ")})`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
