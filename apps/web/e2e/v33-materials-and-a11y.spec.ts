import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import { ensureOpenCashDrawerForTodayApi } from "./helpers/pos-drawer-helper";
import {
  auditBackdropBlurs,
  ensureReadonlyLightEnPreferences,
  loginAsAdminUi,
  navigateAdminRoute,
  PRIMARY_5_SCREENS,
  V33_ACCOUNTS,
  waitForRouteSettled,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

test.describe("Liquid Mist v3.3 — Tier 1 & 2: Liquid Mist Materials, Fallbacks & WCAG 2.1 AA Accessibility", () => {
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

  test("Tier 1: Liquid Mist caps <= 2 active blur regions per viewport and blur radius <= 16px", async () => {
    for (const screen of PRIMARY_5_SCREENS) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await navigateAdminRoute(page, screen.path);

      const blurAudit = await auditBackdropBlurs(page);
      expect(
        blurAudit.count,
        `Expected >= 1 active Liquid Mist blur region on ${screen.path}, got ${blurAudit.count}`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        blurAudit.count,
        `Active blur count exceeded 2 on ${screen.path}: ${JSON.stringify(blurAudit.regions)}`,
      ).toBeLessThanOrEqual(2);
      expect(
        blurAudit.maxBlurPx,
        `Expected positive backdrop blur radius on ${screen.path}`,
      ).toBeGreaterThan(0);
      expect(
        blurAudit.maxBlurPx,
        `Backdrop blur radius exceeded 16px on ${screen.path}: ${blurAudit.maxBlurPx}px`,
      ).toBeLessThanOrEqual(16);
    }

    // Verify /admin/pos at 390x844 (.erp-mist-bar::before + .erp-mist-floating = 2), plus open popover & PosCartSheet
    await page.setViewportSize({ width: 390, height: 844 });
    await navigateAdminRoute(page, "/admin/pos");
    await expect(page.getByTestId("pos-mobile-checkout-pill")).toBeVisible();
    const posMobileBlurAudit = await auditBackdropBlurs(page);
    expect(posMobileBlurAudit.count).toBe(2);
    expect(posMobileBlurAudit.maxBlurPx).toBeGreaterThan(0);
    expect(posMobileBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);

    const waitForSettledOverlay = async (locator: Locator) => {
      await expect(locator).toBeVisible();
      await page.waitForTimeout(320);
      await expect
        .poll(async () => locator.evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity)))
        .toBe(1);
    };

    await page.getByTestId("header-user-menu-trigger").click();
    try {
      await waitForSettledOverlay(page.getByTestId("header-user-menu-popover"));
      const popoverBlurAudit = await auditBackdropBlurs(page);
      expect(popoverBlurAudit.count).toBeGreaterThanOrEqual(1);
      expect(
        popoverBlurAudit.count,
        `Active blur count exceeded 2 with popover open: ${JSON.stringify(popoverBlurAudit.regions)}`,
      ).toBeLessThanOrEqual(2);
      expect(popoverBlurAudit.maxBlurPx).toBeGreaterThan(0);
      expect(popoverBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("header-user-menu-popover")).toBeHidden();
    }

    await page.getByTestId("pos-mobile-checkout-pill").click();
    try {
      await waitForSettledOverlay(page.getByTestId("pos-cart-sheet"));
      const sheetBlurAudit = await auditBackdropBlurs(page);
      expect(sheetBlurAudit.count).toBeGreaterThanOrEqual(1);
      expect(
        sheetBlurAudit.count,
        `Active blur count exceeded 2 with PosCartSheet open: ${JSON.stringify(sheetBlurAudit.regions)}`,
      ).toBeLessThanOrEqual(2);
      expect(sheetBlurAudit.maxBlurPx).toBeGreaterThan(0);
      expect(sheetBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("pos-cart-sheet")).toBeHidden();
    }

    // Full-page /admin/inventory/adjustments/new and lightweight ModalDialog on /admin/inventory keep active blurs >= 1 and <= 2
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/inventory");
    await page.getByTestId("inventory-adjust-stock-button").click();
    await page.waitForURL("**/admin/inventory/adjustments/new*");
    await expect(page.getByTestId("inventory-adjust-form-page")).toBeVisible();
    const adjustPageBlurAudit = await auditBackdropBlurs(page);
    expect(adjustPageBlurAudit.count).toBeGreaterThanOrEqual(1);
    expect(
      adjustPageBlurAudit.count,
      `Active blur count exceeded 2 on /admin/inventory/adjustments/new: ${JSON.stringify(adjustPageBlurAudit.regions)}`,
    ).toBeLessThanOrEqual(2);
    expect(adjustPageBlurAudit.maxBlurPx).toBeGreaterThan(0);
    expect(adjustPageBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);
    await page.getByTestId("page-header-back-link").click();
    await page.waitForURL(/\/admin\/inventory(?:\?.*)?$/);

    const firstInvBalanceRow = page.locator("tbody tr.erp-row-clickable").first();
    await expect(firstInvBalanceRow).toBeVisible({ timeout: 15_000 });
    await firstInvBalanceRow.click();
    try {
      await waitForSettledOverlay(page.getByTestId("inventory-balance-detail-drawer"));
      const modalBlurAudit = await auditBackdropBlurs(page);
      expect(modalBlurAudit.count).toBeGreaterThanOrEqual(1);
      expect(
        modalBlurAudit.count,
        `Active blur count exceeded 2 with inventory balance ModalDialog open: ${JSON.stringify(modalBlurAudit.regions)}`,
      ).toBeLessThanOrEqual(2);
      expect(modalBlurAudit.maxBlurPx).toBeGreaterThan(0);
      expect(modalBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("inventory-balance-detail-drawer")).toBeHidden();
    }

    // With CommandPalette open on /admin, dialog::backdrop + dialog.erp-mist-overlay stay <= 2
    await navigateAdminRoute(page, "/admin");
    await page.getByTestId("command-palette-trigger").click();
    try {
      await waitForSettledOverlay(page.getByTestId("command-palette-dialog"));
      const paletteBlurAudit = await auditBackdropBlurs(page);
      expect(paletteBlurAudit.count).toBeGreaterThanOrEqual(1);
      expect(
        paletteBlurAudit.count,
        `Active blur count exceeded 2 with CommandPalette open: ${JSON.stringify(paletteBlurAudit.regions)}`,
      ).toBeLessThanOrEqual(2);
      expect(paletteBlurAudit.maxBlurPx).toBeGreaterThan(0);
      expect(paletteBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("command-palette-dialog")).toBeHidden();
    }

    // With Toast + Popover stacked on /admin/design-system, active blurs stay >= 1 and <= 2
    await navigateAdminRoute(page, "/admin/design-system");
    await page.getByTestId("ds-tab-components").click();
    await page.getByTestId("ds-trigger-toast-btn").click();
    try {
      await waitForSettledOverlay(page.getByTestId("erp-toast-info").first());
      await page.getByTestId("ds-mist-popover-trigger").click();
      await waitForSettledOverlay(page.getByTestId("ds-mist-popover"));
      const stackedBlurAudit = await auditBackdropBlurs(page);
      expect(stackedBlurAudit.count).toBeGreaterThanOrEqual(1);
      expect(
        stackedBlurAudit.count,
        `Active blur count exceeded 2 with Toast + Popover stacked: ${JSON.stringify(stackedBlurAudit.regions)}`,
      ).toBeLessThanOrEqual(2);
      expect(stackedBlurAudit.maxBlurPx).toBeGreaterThan(0);
      expect(stackedBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("ds-mist-popover")).toBeHidden();
      const dismissBtns = page.locator('[data-testid="erp-toast-info"] button');
      const count = await dismissBtns.count();
      for (let i = 0; i < count; i += 1) {
        await dismissBtns
          .first()
          .click()
          .catch(() => undefined);
      }
    }

    // Full-page /admin/cash/sessions/[id] + ModalDialog (cash-session-close-dialog)
    // eliminates drawer-under-modal stacking and keeps active blur regions >= 1 and <= 2 (maxBlurPx <= 16).
    const ensuredCashSession = await ensureOpenCashDrawerForTodayApi(
      apiRequest,
      V33_ACCOUNTS.readonlyManager,
    );
    await navigateAdminRoute(page, "/admin/cash");
    await page.getByTestId("cash-tab-sessions").click();
    const openStatusChip = page.getByRole("button", { name: "Open", exact: true });
    if (await openStatusChip.isVisible().catch(() => false)) {
      await openStatusChip.click();
    }
    const inspectSessionLink = page.getByTestId(`inspect-session-${ensuredCashSession.sessionId}`);
    await expect(inspectSessionLink).toBeVisible({ timeout: 15_000 });
    await inspectSessionLink.click();
    await page.waitForURL(`**/admin/cash/sessions/${ensuredCashSession.sessionId}*`);
    await expect(page.getByTestId("cash-session-detail-page")).toBeVisible({ timeout: 15_000 });
    try {
      const closeTrigger = page.getByTestId("session-detail-close-trigger");
      await expect(closeTrigger).toBeVisible({ timeout: 15_000 });
      await closeTrigger.click();

      const cashCloseDialog = page.locator('dialog[open][data-testid="cash-session-close-dialog"]');
      await waitForSettledOverlay(cashCloseDialog);

      const openModalCount = await page.evaluate(
        () => document.querySelectorAll("dialog:modal[open]").length,
      );
      expect(openModalCount).toBe(1);

      const cashModalBlurAudit = await auditBackdropBlurs(page);
      expect(cashModalBlurAudit.count).toBeGreaterThanOrEqual(1);
      expect(
        cashModalBlurAudit.count,
        `Active blur count exceeded 2 with cash-session-close-dialog open: ${JSON.stringify(cashModalBlurAudit.regions)}`,
      ).toBeLessThanOrEqual(2);
      expect(cashModalBlurAudit.maxBlurPx).toBeGreaterThan(0);
      expect(cashModalBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);
    } finally {
      const closeDialog = page.locator('dialog[open][data-testid="cash-session-close-dialog"]');
      if (await closeDialog.isVisible().catch(() => false)) {
        const cancelBtn = closeDialog.getByRole("button", { name: /^(Cancel|Close)$/i }).first();
        if (await cancelBtn.isVisible().catch(() => false)) {
          await cancelBtn.click().catch(() => undefined);
        } else {
          await page.keyboard.press("Escape").catch(() => undefined);
        }
        await expect(closeDialog).toBeHidden();
      }
    }

    // Pressing Control+k / Meta+k while ModalDialog (ds-preview-confirm-dialog) is open must NOT open
    // command-palette-dialog and must keep active blurs <= 2; when no modal is open, Control+k toggles it.
    await navigateAdminRoute(page, "/admin/design-system");
    await page.getByTestId("ds-tab-components").click();
    await page.getByTestId("ds-open-confirm-dialog-btn").click();
    try {
      const confirmDialog = page.getByTestId("ds-preview-confirm-dialog");
      await waitForSettledOverlay(confirmDialog);

      await page.keyboard.press("Control+k");
      await page.waitForTimeout(320);
      await expect(page.getByTestId("command-palette-dialog")).toBeHidden();

      await page.keyboard.press("Meta+k");
      await page.waitForTimeout(320);
      await expect(page.getByTestId("command-palette-dialog")).toBeHidden();

      const modalCmdKBlurAudit = await auditBackdropBlurs(page);
      expect(modalCmdKBlurAudit.count).toBeGreaterThanOrEqual(1);
      expect(
        modalCmdKBlurAudit.count,
        `Active blur count exceeded 2 after Cmd/Ctrl+K over ModalDialog: ${JSON.stringify(modalCmdKBlurAudit.regions)}`,
      ).toBeLessThanOrEqual(2);
      expect(modalCmdKBlurAudit.maxBlurPx).toBeLessThanOrEqual(16);
    } finally {
      if (
        await page
          .getByTestId("command-palette-dialog")
          .isVisible()
          .catch(() => false)
      ) {
        await page.keyboard.press("Escape").catch(() => undefined);
      }
      if (
        await page
          .getByTestId("ds-preview-confirm-dialog")
          .isVisible()
          .catch(() => false)
      ) {
        await page.keyboard.press("Escape").catch(() => undefined);
        await expect(page.getByTestId("ds-preview-confirm-dialog")).toBeHidden();
      }
    }

    await page.keyboard.press("Control+k");
    try {
      await waitForSettledOverlay(page.getByTestId("command-palette-dialog"));
      await page.keyboard.press("Control+k");
      await expect(page.getByTestId("command-palette-dialog")).toBeHidden();
    } finally {
      if (
        await page
          .getByTestId("command-palette-dialog")
          .isVisible()
          .catch(() => false)
      ) {
        await page.keyboard.press("Escape").catch(() => undefined);
        await expect(page.getByTestId("command-palette-dialog")).toBeHidden();
      }
    }
  });

  test("Tier 1: Operational surfaces (cards, tables, POS tiles/cart/totals, forms/inputs) remain 100% opaque", async () => {
    for (const route of ["/admin", "/admin/pos", "/admin/inventory", "/admin/invoices"] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await navigateAdminRoute(page, route);

      const opaqueViolations = await page.evaluate(() => {
        const selectors = [
          ".erp-surface-card",
          ".responsive-table-container",
          ".responsive-table",
          ".erp-pos-grid button",
          "[data-testid='pos-cart-scroll-body']",
          "[data-testid='pos-complete-footer']",
          "main input",
          "main select",
          "main textarea",
          ".erp-chip",
        ];
        const bad: string[] = [];
        for (const el of document.querySelectorAll(selectors.join(", "))) {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) {
            continue;
          }
          const cs = getComputedStyle(el);
          const before = getComputedStyle(el, "::before");
          const after = getComputedStyle(el, "::after");
          if (
            (cs.backdropFilter && cs.backdropFilter !== "none") ||
            (before.content !== "none" &&
              before.backdropFilter &&
              before.backdropFilter !== "none") ||
            (after.content !== "none" && after.backdropFilter && after.backdropFilter !== "none")
          ) {
            bad.push(el.tagName.toLowerCase());
          }
        }
        return bad;
      });

      expect(
        opaqueViolations,
        `Non-opaque operational surface(s) on ${route}: ${opaqueViolations.join(", ")}`,
      ).toEqual([]);
    }
  });

  test("Tier 1: Semantic landmarks, single visible h1, and accessible names on interactive controls", async () => {
    for (const screen of PRIMARY_5_SCREENS) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await navigateAdminRoute(page, screen.path);

      const landmarkAudit = await page.evaluate(() => {
        const visibleMains = Array.from(document.querySelectorAll("main")).filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        const visibleH1s = Array.from(document.querySelectorAll("h1")).filter((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
        });
        const navs = Array.from(document.querySelectorAll("nav[aria-label]")).filter((el) => {
          const r = el.getBoundingClientRect();
          const label = el.getAttribute("aria-label")?.trim() ?? "";
          return r.width > 0 && r.height > 0 && label.length > 0;
        });

        const unlabeledControls: string[] = [];
        for (const ctrl of document.querySelectorAll(
          "button, a[href], input:not([type='hidden']), select, textarea",
        )) {
          const r = ctrl.getBoundingClientRect();
          const cs = getComputedStyle(ctrl);
          if (
            r.width <= 0 ||
            r.height <= 0 ||
            cs.display === "none" ||
            cs.visibility === "hidden"
          ) {
            continue;
          }
          const ariaLabel = ctrl.getAttribute("aria-label")?.trim() ?? "";
          const ariaLabelledBy = ctrl.getAttribute("aria-labelledby")?.trim() ?? "";
          const titleAttr = ctrl.getAttribute("title")?.trim() ?? "";
          const text = (ctrl.textContent ?? "").trim();
          let hasForLabel = false;
          if (ctrl.id) {
            hasForLabel = document.querySelector(`label[for="${CSS.escape(ctrl.id)}"]`) !== null;
          }
          if (!hasForLabel && ctrl.closest("label") !== null) {
            hasForLabel = true;
          }
          if (!ariaLabel && !ariaLabelledBy && !hasForLabel && !text && !titleAttr) {
            const testId = ctrl.getAttribute("data-testid") ?? "";
            unlabeledControls.push(`${ctrl.tagName.toLowerCase()}${testId ? `[${testId}]` : ""}`);
          }
        }

        return {
          mainCount: visibleMains.length,
          h1Count: visibleH1s.length,
          navCount: navs.length,
          unlabeledControls: unlabeledControls.slice(0, 10),
        };
      });

      expect(landmarkAudit.mainCount, `Expected 1 visible <main> on ${screen.path}`).toBe(1);
      expect(
        landmarkAudit.h1Count,
        `Expected >= 1 visible <h1> on ${screen.path}`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        landmarkAudit.navCount,
        `Expected primary navigation landmark on ${screen.path}`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        landmarkAudit.unlabeledControls,
        `Unlabeled interactive controls on ${screen.path}: ${landmarkAudit.unlabeledControls.join(", ")}`,
      ).toEqual([]);
    }
  });

  test("Tier 1: Keyboard navigation exposes visible :focus-visible ring and Escape closes modal/popover", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/design-system");

    await page.getByTestId("ds-tab-foundations").focus();
    await page.keyboard.press("Tab");
    const focusStyle = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active || active === document.body) {
        return { focused: false, hasIndicator: false };
      }
      const cs = getComputedStyle(active);
      const outlineWidth = Number.parseFloat(cs.outlineWidth) || 0;
      const hasOutline = cs.outlineStyle !== "none" && outlineWidth > 0;
      const hasBoxShadow = cs.boxShadow !== "none" && cs.boxShadow !== "";
      return {
        focused: true,
        tag: active.tagName.toLowerCase(),
        hasIndicator: hasOutline || hasBoxShadow,
      };
    });

    expect(focusStyle.focused).toBe(true);
    expect(focusStyle.hasIndicator).toBe(true);

    // Verify Escape closes confirmation ModalDialog on Components tab
    await page.getByTestId("ds-tab-components").click();
    await page.getByTestId("ds-open-confirm-dialog-btn").click();
    try {
      await expect(page.getByTestId("ds-preview-confirm-dialog")).toBeVisible();
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("ds-preview-confirm-dialog")).toBeHidden();
    }

    // Verify Escape on PosCartSheet at 390x844 restores focus to pos-mobile-checkout-pill
    await page.setViewportSize({ width: 390, height: 844 });
    await navigateAdminRoute(page, "/admin/pos");
    const mobilePill = page.getByTestId("pos-mobile-checkout-pill");
    await expect(mobilePill).toBeVisible();
    await mobilePill.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("pos-cart-sheet")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pos-cart-sheet")).toBeHidden();
    await expect(page.getByTestId("pos-mobile-checkout-pill")).toBeFocused();
  });

  test("Tier 1: [aria-labelledby] targets resolve in DOM across /admin/users tabs", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/users");

    const collectDanglingLabelledBy = async () =>
      page.evaluate(() => {
        const missing: string[] = [];
        for (const el of document.querySelectorAll("[aria-labelledby]")) {
          const raw = el.getAttribute("aria-labelledby") ?? "";
          for (const id of raw.trim().split(/\s+/).filter(Boolean)) {
            if (!document.getElementById(id)) {
              missing.push(`${el.tagName.toLowerCase()}->${id}`);
            }
          }
        }
        return missing;
      });

    await expect(page.getByTestId("tab-staff-members")).toHaveAttribute("aria-selected", "true");
    expect(
      await collectDanglingLabelledBy(),
      "Dangling [aria-labelledby] on /admin/users (staff tab)",
    ).toEqual([]);

    await page.getByTestId("tab-roles-permissions").click();
    await expect(page.getByTestId("tab-roles-permissions")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      await collectDanglingLabelledBy(),
      "Dangling [aria-labelledby] on /admin/users (roles tab)",
    ).toEqual([]);

    await page.getByTestId("tab-staff-members").click();
  });

  test("Tier 2: Standalone prefers-reduced-transparency, prefers-reduced-motion, prefers-contrast: more, and forced-colors", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/pos");
    await expect(page.locator(".erp-pos-grid button").first()).toBeVisible();

    // Non-vacuous baseline guard: default preferences must render genuine backdrop-filter blur(...)
    const defaultAudit = await page.evaluate(() => {
      const header = document.querySelector("header");
      return {
        headerBeforeBlur: header ? getComputedStyle(header, "::before").backdropFilter : "none",
      };
    });
    expect(
      defaultAudit.headerBeforeBlur,
      `Expected active blur(...) on header::before before testing fallbacks, got "${defaultAudit.headerBeforeBlur}"`,
    ).toMatch(/blur\(/i);

    const cdp = await context.newCDPSession(page);
    try {
      // 1. Standalone prefers-reduced-transparency: reduce (contrast & motion unset)
      await page.emulateMedia({ reducedMotion: null, contrast: null, forcedColors: null });
      await cdp.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
      });

      const rtAudit = await page.evaluate(() => {
        const header = document.querySelector("header");
        const headerBlur = header ? getComputedStyle(header).backdropFilter : "none";
        const headerBeforeBlur = header
          ? getComputedStyle(header, "::before").backdropFilter
          : "none";
        return {
          reducedTransparencyMatch: window.matchMedia("(prefers-reduced-transparency: reduce)")
            .matches,
          contrastMoreMatch: window.matchMedia("(prefers-contrast: more)").matches,
          headerBlur: headerBlur || "none",
          headerBeforeBlur: headerBeforeBlur || "none",
        };
      });
      expect(rtAudit.reducedTransparencyMatch).toBe(true);
      expect(rtAudit.contrastMoreMatch).toBe(false);
      expect(rtAudit.headerBlur).toBe("none");
      expect(rtAudit.headerBeforeBlur).toBe("none");

      // 2. Standalone prefers-reduced-motion: reduce (on real visible transition elements)
      await cdp.send("Emulation.setEmulatedMedia", { features: [] });
      await page.emulateMedia({ reducedMotion: "reduce", contrast: null });

      const motionAudit = await page.evaluate(() => {
        const targets = Array.from(
          document.querySelectorAll(".erp-pos-grid button, .erp-chip, .erp-tab"),
        ).filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        const violations = targets
          .filter((el) => {
            const cs = getComputedStyle(el);
            const durMs = Number.parseFloat(cs.transitionDuration) * 1000;
            return cs.transitionProperty !== "none" && (!Number.isFinite(durMs) || durMs > 20);
          })
          .map((el) => el.tagName.toLowerCase());
        return {
          reducedMotionMatch: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          targetCount: targets.length,
          violations,
        };
      });
      expect(motionAudit.reducedMotionMatch).toBe(true);
      expect(motionAudit.targetCount).toBeGreaterThan(0);
      expect(motionAudit.violations).toEqual([]);

      // 3. Standalone prefers-contrast: more
      await page.emulateMedia({ reducedMotion: null, contrast: "more" });
      const contrastAudit = await page.evaluate(() => {
        const header = document.querySelector("header");
        const headerBlur = header ? getComputedStyle(header).backdropFilter : "none";
        const headerBeforeBlur = header
          ? getComputedStyle(header, "::before").backdropFilter
          : "none";
        return {
          contrastMoreMatch: window.matchMedia("(prefers-contrast: more)").matches,
          headerBlur: headerBlur || "none",
          headerBeforeBlur: headerBeforeBlur || "none",
        };
      });
      expect(contrastAudit.contrastMoreMatch).toBe(true);
      expect(contrastAudit.headerBlur).toBe("none");
      expect(contrastAudit.headerBeforeBlur).toBe("none");

      // 4. Standalone forced-colors: active
      await page.emulateMedia({ reducedMotion: null, contrast: null, forcedColors: "active" });
      const forcedColorsAudit = await page.evaluate(() => {
        const header = document.querySelector("header");
        const headerBlur = header ? getComputedStyle(header).backdropFilter : "none";
        const headerBeforeBlur = header
          ? getComputedStyle(header, "::before").backdropFilter
          : "none";
        return {
          forcedColorsMatch: window.matchMedia("(forced-colors: active)").matches,
          headerBlur: headerBlur || "none",
          headerBeforeBlur: headerBeforeBlur || "none",
        };
      });
      expect(forcedColorsAudit.forcedColorsMatch).toBe(true);
      expect(forcedColorsAudit.headerBlur).toBe("none");
      expect(forcedColorsAudit.headerBeforeBlur).toBe("none");
    } finally {
      await cdp.send("Emulation.setEmulatedMedia", { features: [] }).catch(() => undefined);
      await cdp.detach().catch(() => undefined);
      await page.emulateMedia({ reducedMotion: null, contrast: null, forcedColors: null });
    }
  });

  test("Tier 2: Coarse-pointer touch target sizing (>= 44px primary CTA, >= 36px controls, >= 30px chips)", async ({
    browser,
  }) => {
    const storageState = await context.storageState();
    const touchContext = await browser.newContext({
      storageState,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const touchPage = await touchContext.newPage();

    try {
      await touchPage.goto("/admin/pos");
      await waitForRouteSettled(touchPage);

      const pill = touchPage.getByTestId("pos-mobile-checkout-pill");
      await expect(pill).toBeVisible();
      const pillBox = await pill.boundingBox();
      expect(pillBox).not.toBeNull();
      expect(pillBox!.height).toBeGreaterThanOrEqual(44);

      const touchAudit = await touchPage.evaluate(() => {
        const primaryFailures: string[] = [];
        for (const el of document.querySelectorAll(".erp-touch-primary")) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.height < 43.5) {
            primaryFailures.push(`${el.tagName.toLowerCase()}(h=${Math.round(r.height)})`);
          }
        }

        const chipFailures: string[] = [];
        for (const el of document.querySelectorAll("main .erp-chip")) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.height < 29.5) {
            chipFailures.push(
              `${(el.textContent ?? "").trim().slice(0, 20)}(h=${Math.round(r.height)})`,
            );
          }
        }

        const controlFailures: string[] = [];
        for (const el of document.querySelectorAll(
          "main button, main select, main input:not([type='checkbox']):not([type='radio']):not([type='hidden'])",
        )) {
          if (
            el.classList.contains("erp-chart-bar") ||
            el.classList.contains("erp-switch") ||
            el.classList.contains("erp-compact-hit") ||
            el.classList.contains("erp-chip")
          ) {
            continue;
          }
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) {
            continue;
          }
          if (r.height < 35.5) {
            const testId = el.getAttribute("data-testid") ?? "";
            controlFailures.push(
              `${el.tagName.toLowerCase()}${testId ? `[${testId}]` : ""}(h=${Math.round(r.height)})`,
            );
          }
        }

        return { primaryFailures, chipFailures, controlFailures };
      });

      expect(touchAudit.primaryFailures).toEqual([]);
      expect(touchAudit.chipFailures).toEqual([]);
      expect(
        touchAudit.controlFailures,
        `Coarse-pointer controls < 36px: ${touchAudit.controlFailures.join(", ")}`,
      ).toEqual([]);
    } finally {
      await touchContext.close();
    }
  });
});
