import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { loginStaffApi } from "./helpers/pos-drawer-helper";

const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000";

const DEFAULT_PREFERENCES = {
  navigationLayout: "DRAWER",
  themeMode: "LIGHT",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  sidebarCollapsed: false,
} as const;

async function resetManagerPreferences(apiRequest: APIRequestContext): Promise<void> {
  const { accessToken } = await loginStaffApi(apiRequest, {
    domainCode: "DUWUNSTAR",
    email: "manager@duwun-star.local",
  });

  const patchRes = await apiRequest.patch(`${API_BASE_URL}/api/v1/users/me/preferences`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    data: DEFAULT_PREFERENCES,
  });
  expect(patchRes.ok()).toBe(true);
}

async function assertTwoStepDesktopRegister(page: Page, label: string): Promise<void> {
  // Step 1: Active Cart list + pinned Grand Total & Continue to Checkout footer
  const items = page.getByTestId("pos-cart-scroll-body");
  const cartFooter = page.getByTestId("pos-cart-step-footer");
  const continueBtn = page.getByTestId("pos-continue-checkout");

  await expect(items, `${label}: cart items visible`).toBeVisible();
  await expect(cartFooter, `${label}: cart step footer visible`).toBeVisible();
  await expect(continueBtn, `${label}: continue button visible`).toBeVisible();

  const cartMetrics = await page.evaluate(() => {
    const itemsEl = document.querySelector('[data-testid="pos-cart-scroll-body"]');
    const footerEl = document.querySelector('[data-testid="pos-cart-step-footer"]');
    const contEl = document.querySelector('[data-testid="pos-continue-checkout"]');
    if (!itemsEl || !footerEl || !contEl) {
      return { missing: true };
    }

    const lines = itemsEl.querySelectorAll('[data-testid^="pos-cart-line-"]');
    const lastEl = lines.length > 0 ? lines[lines.length - 1] : null;
    if (lastEl) {
      lastEl.scrollIntoView({ block: "end", behavior: "instant" });
    }

    const itemsRect = itemsEl.getBoundingClientRect();
    const footerRect = footerEl.getBoundingClientRect();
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
      missing: false,
      itemsTop: itemsRect.top,
      itemsBottom: itemsRect.bottom,
      itemsClientHeight: itemsEl.clientHeight,
      itemsOverflowY: getComputedStyle(itemsEl).overflowY,
      itemsScrollWidth: itemsEl.scrollWidth,
      itemsClientWidth: itemsEl.clientWidth,
      footerTop: footerRect.top,
      lastTop: lastRect?.top ?? null,
      lastBottom: lastRect?.bottom ?? null,
      lastCovered,
      contInViewport: contRect.top >= -1 && contRect.bottom <= window.innerHeight + 1,
      contHit: Boolean(contHitEl && (contEl === contHitEl || contEl.contains(contHitEl))),
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });

  expect(cartMetrics.missing, `${label}: required cart nodes missing`).toBe(false);
  expect(cartMetrics.itemsBottom!, `${label}: cart overlaps step footer`).toBeLessThanOrEqual(
    cartMetrics.footerTop! + 1,
  );
  expect(
    cartMetrics.itemsClientHeight!,
    `${label}: items collapsed under 112px`,
  ).toBeGreaterThanOrEqual(112);
  expect(cartMetrics.itemsOverflowY, `${label}: items overflowY must be auto`).toBe("auto");
  expect(
    cartMetrics.lastTop!,
    `${label}: last cart item clipped above scroll body`,
  ).toBeGreaterThanOrEqual(cartMetrics.itemsTop! - 1);
  expect(
    cartMetrics.lastBottom!,
    `${label}: last cart item clipped below scroll body`,
  ).toBeLessThanOrEqual(cartMetrics.itemsBottom! + 1);
  expect(cartMetrics.lastCovered, `${label}: last cart item covered by footer`).toBe(false);
  expect(cartMetrics.contInViewport, `${label}: continue button outside viewport`).toBe(true);
  expect(cartMetrics.contHit, `${label}: continue button obscured by overlay`).toBe(true);
  expect(cartMetrics.docScrollWidth!, `${label}: page horizontal overflow`).toBeLessThanOrEqual(
    cartMetrics.innerWidth! + 1,
  );
  expect(
    cartMetrics.itemsScrollWidth!,
    `${label}: cart list horizontal overflow`,
  ).toBeLessThanOrEqual(cartMetrics.itemsClientWidth! + 1);

  // Step 2: Payment & Settlement step + pinned Complete Sale footer
  await continueBtn.click();

  const checkout = page.getByTestId("pos-checkout-region");
  const completeFooter = page.getByTestId("pos-complete-footer");
  await expect(checkout, `${label}: checkout region visible`).toBeVisible();
  await expect(completeFooter, `${label}: complete footer visible`).toBeVisible();

  const payMetrics = await page.evaluate(() => {
    const checkoutEl = document.querySelector('[data-testid="pos-checkout-region"]');
    const footerEl = document.querySelector('[data-testid="pos-complete-footer"]');
    const submitEl = document.querySelector('#pos-checkout-dock button[type="submit"]');
    if (!checkoutEl || !footerEl || !submitEl) {
      return { missing: true };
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
      missing: false,
      checkoutBottom: checkoutRect.bottom,
      footerTop: footerRect.top,
      submitInViewport: submitRect.top >= -1 && submitRect.bottom <= window.innerHeight + 1,
      submitHit: Boolean(
        submitHitEl &&
        (submitEl === submitHitEl ||
          submitEl.contains(submitHitEl) ||
          (submitDisabled && (footerEl === submitHitEl || footerEl.contains(submitHitEl)))),
      ),
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });

  expect(payMetrics.missing, `${label}: required pay-step nodes missing`).toBe(false);
  expect(payMetrics.checkoutBottom!, `${label}: checkout overlaps footer`).toBeLessThanOrEqual(
    payMetrics.footerTop! + 1,
  );
  expect(payMetrics.submitInViewport, `${label}: submit outside viewport`).toBe(true);
  expect(payMetrics.submitHit, `${label}: submit obscured by overlay`).toBe(true);
  expect(payMetrics.docScrollWidth!, `${label}: pay-step horizontal overflow`).toBeLessThanOrEqual(
    payMetrics.innerWidth! + 1,
  );

  // Return cleanly to Cart step for next viewport check
  await page.getByTestId("pos-back-to-cart").click();
  await expect(items, `${label}: cart visible after Back to Cart`).toBeVisible();
}

test("POS Active Cart 2-step register and mobile sheet stay unclipped across viewports", async ({
  page,
  request: apiRequest,
}) => {
  test.setTimeout(120_000);
  await resetManagerPreferences(apiRequest);

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
    await page.getByLabel("Domain code").fill("DUWUNSTAR");
    await page.getByLabel("Work email").fill("manager@duwun-star.local");
    await page.locator("#staff-password").fill("DevAdmin#2026!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/admin");

    await page.getByRole("link", { name: "POS Counter", exact: true }).click();
    await page.waitForURL("**/admin/pos");
    await expect(page.getByRole("heading", { name: "POS Counter" })).toBeVisible();

    // Verify Grid <-> Fast List View lens toggle
    await page.getByTestId("pos-view-list").click();
    await expect(page.getByTestId("pos-catalog-list")).toBeVisible();
    await page.getByTestId("pos-view-grid").click();

    const tiles = page.locator('.erp-pos-grid button:not([aria-disabled="true"])');
    await expect(tiles.first()).toBeVisible();
    for (let i = 0; i < 8; i += 1) {
      await tiles.nth(i).click();
    }
    await expect
      .poll(async () => page.locator('[data-testid^="pos-cart-line-"]').count())
      .toBeGreaterThanOrEqual(8);

    // Verify accessible 1-tap remove at qty=1 + Undo toast restores cart line cleanly
    const countBeforeRemove = await page.locator('[data-testid^="pos-cart-line-"]').count();
    await page.getByTestId("pos-qty-dec-0").click();
    await expect(page.locator('[data-testid^="pos-cart-line-"]')).toHaveCount(
      countBeforeRemove - 1,
    );
    await page.getByTestId("erp-toast-action-btn").first().click();
    await expect(page.locator('[data-testid^="pos-cart-line-"]')).toHaveCount(countBeforeRemove);

    // Add 2 split payment lines in Step 2 to stress-test checkout scrolling & footer pinning
    await page.getByTestId("pos-continue-checkout").click();
    const addPaymentBtn = page.getByRole("button", { name: /Add Payment Line/i });
    await expect(addPaymentBtn).toBeVisible();
    await addPaymentBtn.click();
    await addPaymentBtn.click();
    await page.getByTestId("pos-back-to-cart").click();

    for (const vp of [
      { width: 1440, height: 900, label: "1440x900" },
      { width: 1180, height: 820, label: "1180x820" },
      { width: 1024, height: 768, label: "1024x768" },
      { width: 820, height: 1180, label: "820x1180" },
      { width: 768, height: 1024, label: "768x1024" },
    ] as const) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.getByTestId("pos-mobile-checkout-pill")).toHaveCount(0);
      await assertTwoStepDesktopRegister(page, vp.label);
    }

    for (const vp of [{ width: 390, height: 844, label: "390x844" }] as const) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const pill = page.getByTestId("pos-mobile-checkout-pill");
      await expect(pill, `${vp.label}: floating cart pill visible`).toBeVisible();
      await pill.click();

      await expect(page.getByTestId("pos-cart-sheet")).toBeVisible();
      await expect(page.getByTestId("pos-cart-scroll-body")).toBeVisible();
      await expect(page.getByTestId("pos-cart-step-footer")).toBeVisible();
      await expect(page.getByTestId("pos-continue-checkout")).toBeVisible();

      // Allow the dialog's slide-up CSS transition to settle before reading viewport rects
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

      const cartStepMetrics = await page.evaluate(() => {
        const itemsEl = document.querySelector('[data-testid="pos-cart-scroll-body"]');
        const cartFooterEl = document.querySelector('[data-testid="pos-cart-step-footer"]');
        const continueEl = document.querySelector('[data-testid="pos-continue-checkout"]');
        if (!itemsEl || !cartFooterEl || !continueEl) return { missing: true };

        const lines = itemsEl.querySelectorAll('[data-testid^="pos-cart-line-"]');
        const lastEl = lines[lines.length - 1];
        if (lastEl) lastEl.scrollIntoView({ block: "end", behavior: "instant" });

        const itemsRect = itemsEl.getBoundingClientRect();
        const footerRect = cartFooterEl.getBoundingClientRect();
        const contRect = continueEl.getBoundingClientRect();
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

        const contHit = document.elementFromPoint(
          contRect.left + contRect.width / 2,
          contRect.top + contRect.height / 2,
        );

        return {
          missing: false,
          itemsBottom: itemsRect.bottom,
          itemsTop: itemsRect.top,
          footerTop: footerRect.top,
          lastTop: lastRect?.top ?? null,
          lastBottom: lastRect?.bottom ?? null,
          lastCovered,
          continueInViewport: contRect.top >= -1 && contRect.bottom <= window.innerHeight + 1,
          continueHit: Boolean(contHit && (continueEl === contHit || continueEl.contains(contHit))),
        };
      });

      expect(cartStepMetrics.missing).toBe(false);
      expect(cartStepMetrics.itemsBottom!).toBeLessThanOrEqual(cartStepMetrics.footerTop! + 1);
      expect(cartStepMetrics.lastTop!).toBeGreaterThanOrEqual(cartStepMetrics.itemsTop! - 1);
      expect(cartStepMetrics.lastBottom!).toBeLessThanOrEqual(cartStepMetrics.itemsBottom! + 1);
      expect(cartStepMetrics.lastCovered).toBe(false);
      expect(cartStepMetrics.continueInViewport).toBe(true);
      expect(cartStepMetrics.continueHit).toBe(true);

      const qty1 = page.getByLabel("Qty #1", { exact: true });
      await qty1.fill("2");
      await page.getByTestId("pos-continue-checkout").click();

      await expect(page.getByTestId("pos-cart-scroll-body")).toBeHidden();
      await expect(page.getByTestId("pos-checkout-region")).toBeVisible();
      await expect(page.getByTestId("pos-complete-footer")).toBeVisible();

      const payStepMetrics = await page.evaluate(() => {
        const checkoutEl = document.querySelector('[data-testid="pos-checkout-region"]');
        const footerEl = document.querySelector('[data-testid="pos-complete-footer"]');
        const submitEl = document.querySelector('#pos-checkout-dock button[type="submit"]');
        if (!checkoutEl || !footerEl || !submitEl) return { missing: true };
        const checkoutRect = checkoutEl.getBoundingClientRect();
        const footerRect = footerEl.getBoundingClientRect();
        const submitRect = submitEl.getBoundingClientRect();
        const submitHitEl = document.elementFromPoint(
          submitRect.left + submitRect.width / 2,
          submitRect.top + submitRect.height / 2,
        );
        const submitDisabled = (submitEl as HTMLButtonElement).disabled;
        return {
          missing: false,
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

      expect(payStepMetrics.missing).toBe(false);
      expect(payStepMetrics.checkoutBottom!).toBeLessThanOrEqual(payStepMetrics.footerTop! + 1);
      expect(payStepMetrics.submitInViewport).toBe(true);
      expect(payStepMetrics.submitHit).toBe(true);

      await page.getByTestId("pos-back-to-cart").click();
      await expect(page.getByTestId("pos-cart-scroll-body")).toBeVisible();
      await expect(page.getByLabel("Qty #1", { exact: true })).toHaveValue("2");
      expect(await page.locator('[data-testid^="pos-cart-line-"]').count()).toBeGreaterThanOrEqual(
        8,
      );

      await page.keyboard.press("Escape");
      await expect(page.getByTestId("pos-cart-sheet")).not.toBeVisible();
    }

    await page.setViewportSize({ width: 1280, height: 560 });
    await expect(page.getByTestId("pos-mobile-checkout-pill")).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    const clearBtn = page.getByRole("button", { name: "Clear Cart" });
    if (await clearBtn.isEnabled()) {
      await clearBtn.click();
    }
  } finally {
    await resetManagerPreferences(apiRequest);
  }
});
