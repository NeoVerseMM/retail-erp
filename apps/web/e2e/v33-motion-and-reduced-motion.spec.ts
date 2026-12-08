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

function parseCssDurationMs(raw: string): number {
  const value = raw.trim();
  if (value.endsWith("ms")) {
    return Math.round(Number.parseFloat(value.slice(0, -2)));
  }
  if (value.endsWith("s")) {
    return Math.round(Number.parseFloat(value.slice(0, -1)) * 1000);
  }
  return Number.NaN;
}

function parseCssPx(raw: string): number {
  const value = raw.trim();
  if (value === "0") {
    return 0;
  }
  if (value.endsWith("px")) {
    return Number.parseFloat(value.slice(0, -2));
  }
  return Number.NaN;
}

function normalizeCubicBezier(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(^|[(,\s])\.(\d)/g, "$10.$2");
}

test.describe.configure({ mode: "default" });

test.describe("Liquid Mist v3.3 — Motion System & Explorer Showcase", () => {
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
    await context?.close();
    await apiRequest?.dispose();
  });

  test("exposes canonical Liquid Mist motion tokens on :root with zero redundant easings", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/design-system");
    await expect(page.getByTestId("design-system-page")).toBeVisible();

    const tokens = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement);
      const get = (name: string) => rootStyle.getPropertyValue(name).trim();
      return {
        instant: get("--motion-instant"),
        micro: get("--motion-micro"),
        fast: get("--motion-fast"),
        feedback: get("--motion-feedback"),
        normal: get("--motion-normal"),
        moderate: get("--motion-moderate"),
        page: get("--motion-page"),
        slow: get("--motion-slow"),
        easeStandard: get("--ease-standard"),
        easeEnter: get("--ease-enter"),
        easeExit: get("--ease-exit"),
        easeLinear: get("--ease-linear"),
        distMicro: get("--motion-distance-micro"),
        distSm: get("--motion-distance-sm"),
        distMd: get("--motion-distance-md"),
        scalePress: get("--motion-scale-press"),
        scaleEnter: get("--motion-scale-enter"),
      };
    });

    expect(parseCssDurationMs(tokens.instant)).toBe(0);
    expect(parseCssDurationMs(tokens.micro)).toBe(120);
    expect(parseCssDurationMs(tokens.fast)).toBe(160);
    expect(parseCssDurationMs(tokens.feedback)).toBe(180);
    expect(parseCssDurationMs(tokens.normal)).toBe(200);
    expect(parseCssDurationMs(tokens.moderate)).toBe(240);
    expect(parseCssDurationMs(tokens.page)).toBe(260);
    expect(parseCssDurationMs(tokens.slow)).toBe(240);
    expect(normalizeCubicBezier(tokens.easeStandard)).toBe("cubic-bezier(0.2, 0, 0, 1)");
    expect(normalizeCubicBezier(tokens.easeEnter)).toBe("cubic-bezier(0, 0, 0.2, 1)");
    expect(normalizeCubicBezier(tokens.easeExit)).toBe("cubic-bezier(0.4, 0, 1, 1)");
    expect(tokens.easeLinear).toBe("linear");
    expect(parseCssPx(tokens.distMicro)).toBe(2);
    expect(parseCssPx(tokens.distSm)).toBe(4);
    expect(parseCssPx(tokens.distMd)).toBe(8);
    expect(Number.parseFloat(tokens.scalePress)).toBeCloseTo(0.985, 3);
    expect(Number.parseFloat(tokens.scaleEnter)).toBeCloseTo(0.98, 3);
  });

  test("Explorer Motion tab renders all user-triggered demos, focus restore & zero overflow", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/design-system");
    await page.getByTestId("ds-tab-motion").click();
    await expect(page.getByTestId("ds-panel-motion")).toBeVisible();
    await expect(page.getByTestId("ds-motion-showcase")).toBeVisible();

    // Verify all 7 duration tokens and 4 easing curves render
    for (const id of ["instant", "micro", "fast", "feedback", "normal", "moderate", "page"]) {
      await expect(page.getByTestId(`ds-motion-duration-${id}`)).toBeVisible();
    }
    for (const id of ["standard", "enter", "exit", "linear"]) {
      await expect(page.getByTestId(`ds-motion-easing-${id}`)).toBeVisible();
    }

    // Skeleton must NOT auto-play on mount
    await expect(page.getByTestId("ds-motion-skeleton-preview")).toHaveCount(0);
    await page.getByTestId("ds-motion-toggle-skeleton").click();
    await expect(page.getByTestId("ds-motion-skeleton-preview")).toBeVisible();
    await page.getByTestId("ds-motion-toggle-skeleton").click();
    await expect(page.getByTestId("ds-motion-skeleton-preview")).toHaveCount(0);

    // User-triggered duration scale & easing comparison controls work without errors
    await page.getByTestId("ds-motion-play-durations").click();
    await page.getByTestId("ds-motion-play-easings").click();

    // StatusBadge transition keeps fixed height across state changes
    const badgeSlot = page.getByTestId("ds-motion-status-badge-slot");
    const initialBadgeBox = await badgeSlot.boundingBox();
    expect(initialBadgeBox).not.toBeNull();
    await page.getByTestId("ds-motion-cycle-badge").click();
    await page.waitForTimeout(240);
    const nextBadgeBox = await badgeSlot.boundingBox();
    expect(nextBadgeBox).not.toBeNull();
    expect(
      Math.abs((nextBadgeBox?.height ?? 0) - (initialBadgeBox?.height ?? 0)),
    ).toBeLessThanOrEqual(1.5);

    // Popover opens cleanly while staying within ADR-0011 <= 2 active blur cap
    const popoverTrigger = page.getByTestId("ds-motion-popover-trigger");
    await popoverTrigger.click();
    await expect(page.getByTestId("ds-motion-popover")).toBeVisible();
    const popoverBlurs = await auditBackdropBlurs(page);
    expect(popoverBlurs.count).toBeLessThanOrEqual(2);
    expect(popoverBlurs.maxBlurPx).toBeLessThanOrEqual(16);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("ds-motion-popover")).toBeHidden();

    // ModalDialog opens cleanly, preserves <= 2 blur budget, closes on Escape, and restores focus
    const dialogTrigger = page.getByTestId("ds-motion-dialog-trigger");
    await dialogTrigger.focus();
    await dialogTrigger.click();
    await expect(page.getByTestId("ds-motion-dialog")).toBeVisible();
    const dialogBlurs = await auditBackdropBlurs(page);
    expect(dialogBlurs.count).toBeLessThanOrEqual(2);
    expect(dialogBlurs.maxBlurPx).toBeLessThanOrEqual(16);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("ds-motion-dialog")).toBeHidden();
    await expect(dialogTrigger).toBeFocused();

    // Mini SPA route demo switches cleanly
    await page.getByTestId("ds-motion-route-invoice").click();
    await expect(page.getByTestId("ds-motion-route-stage")).toContainText("Invoice #INV-0412");

    // Zero horizontal overflow at Desktop (1440x900) and Mobile (390x844)
    const desktopOverflow = await measureHorizontalOverflow(page);
    expect(desktopOverflow.overflowPx).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobileOverflow = await measureHorizontalOverflow(page);
    expect(mobileOverflow.overflowPx).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("SPA navigation settles RouteTransitionShell cleanly and leaves zero persistent transform", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin");
    await expect(page.getByTestId("erp-route-transition")).toBeVisible();

    // Navigate via sidebar link to trigger client-side RouteTransitionShell
    await page.locator('nav a[href="/admin/reports"]').first().click();
    await page.waitForURL("**/admin/reports");
    await page.waitForTimeout(380);

    const routeState = await page.evaluate(() => {
      const el = document.querySelector("[data-testid='erp-route-transition']");
      if (!el) return null;
      return {
        hasEnterClass: el.classList.contains("erp-route-enter"),
        transform: getComputedStyle(el).transform,
      };
    });

    expect(routeState).not.toBeNull();
    expect(routeState?.hasEnterClass).toBe(false);
    expect(routeState?.transform).toBe("none");

    // Verify POS screen remains free of animated blur and responsive
    await navigateAdminRoute(page, "/admin/pos");
    await expect(page.getByTestId("pos-workspace")).toBeVisible();
    const posBlurs = await auditBackdropBlurs(page);
    expect(posBlurs.count).toBeLessThanOrEqual(2);
    expect(posBlurs.maxBlurPx).toBeLessThanOrEqual(16);
  });
});
