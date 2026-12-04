import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import {
  auditBackdropBlurs,
  loginAsAdminUi,
  navigateAdminRoute,
  resetUserPreferencesApi,
  switchAdminPreferencesUi,
  V33_ACCOUNTS,
  waitForRouteSettled,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

test.describe("Liquid Mist v3.3.1 — Stabilization Regressions (Myanmar Typography, Modal/Drawer Stacking & Stacked Tables)", () => {
  let context: BrowserContext;
  let page: Page;
  let apiRequest: APIRequestContext;

  test.beforeAll(async ({ browser, playwright }) => {
    apiRequest = await playwright.request.newContext();
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    await loginAsAdminUi(page, V33_ACCOUNTS.matrixOwner);
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });
  });

  test.afterAll(async () => {
    try {
      await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" }).catch(async () =>
        resetUserPreferencesApi(apiRequest, V33_ACCOUNTS.matrixOwner),
      );
    } finally {
      await context?.close();
      await apiRequest?.dispose();
    }
  });

  test("Phase 2: Myanmar diacritic non-clipping across full-page detail/form routes and audited text roles (EN, MY, and mixed EN/MY)", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });

    // 1. Preserve English typography and baseline 32px control heights in EN mode
    await navigateAdminRoute(page, "/admin/inventory");
    await expect(page.locator('[data-table-mode="stack"] tbody tr').first()).toBeVisible({
      timeout: 15_000,
    });
    const enBaseline = await page.evaluate(() => {
      const findVisible = <T extends Element>(selector: string): T | null => {
        for (const el of document.querySelectorAll<T>(selector)) {
          if (el.closest("dialog:not([open])")) {
            continue;
          }
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            return el;
          }
        }
        return null;
      };
      const searchInput = findVisible<HTMLInputElement>('main input[type="search"]');
      const selectEl = findVisible<HTMLSelectElement>("main select");
      const h1 = document.querySelector("h1");
      return {
        searchHeight: searchInput ? Math.round(searchInput.getBoundingClientRect().height) : null,
        selectHeight: selectEl ? Math.round(selectEl.getBoundingClientRect().height) : null,
        h1LineHeight: h1 ? getComputedStyle(h1).lineHeight : null,
      };
    });
    expect(enBaseline.searchHeight).toBe(32);
    if (enBaseline.selectHeight !== null) {
      expect(enBaseline.selectHeight).toBe(32);
    }
    expect(enBaseline.h1LineHeight).toBe("20px");

    // 2. Mixed EN/MY customer name on full-page /admin/customers/[id] header while UI locale is EN must not clip
    await navigateAdminRoute(page, "/admin/customers");
    const customerRows = page.locator("tbody tr");
    await expect(customerRows.first()).toBeVisible({ timeout: 15_000 });
    const customerCount = await customerRows.count();
    let openedMixedCustomer = false;
    for (let i = 0; i < customerCount; i += 1) {
      const rowText = await customerRows.nth(i).innerText();
      if (/walk[\s-]?in/i.test(rowText)) {
        continue;
      }
      await customerRows.nth(i).click();
      openedMixedCustomer = true;
      break;
    }
    expect(openedMixedCustomer).toBe(true);
    await page.waitForURL(/\/admin\/customers\/(?!new)[^/?#]+/);
    const custDetailPage = page.getByTestId("customer-detail-page");
    await expect(custDetailPage).toBeVisible();
    const mixedHeaderAudit = await custDetailPage.evaluate((root) => {
      const titleEl = root.querySelector('[data-testid="page-header-detail-title"]');
      const subEl = root.querySelector('[data-testid="page-header-subbar"] .erp-type-caption');
      if (!titleEl) {
        return null;
      }
      const titleCs = getComputedStyle(titleEl);
      const subCs = subEl ? getComputedStyle(subEl) : null;
      return {
        titleOverflowY: titleCs.overflowY,
        titleTextOverflow: titleCs.textOverflow,
        titleWhiteSpace: titleCs.whiteSpace,
        titleClipped: titleEl.scrollHeight > titleEl.clientHeight + 2,
        subOverflowY: subCs?.overflowY ?? "visible",
        subTextOverflow: subCs?.textOverflow ?? "clip",
        subWhiteSpace: subCs?.whiteSpace ?? "normal",
      };
    });
    expect(mixedHeaderAudit).not.toBeNull();
    expect(mixedHeaderAudit!.titleOverflowY).toBe("visible");
    expect(mixedHeaderAudit!.titleTextOverflow).not.toBe("ellipsis");
    expect(mixedHeaderAudit!.titleWhiteSpace).not.toBe("nowrap");
    expect(mixedHeaderAudit!.titleClipped).toBe(false);
    expect(mixedHeaderAudit!.subOverflowY).toBe("visible");
    expect(mixedHeaderAudit!.subTextOverflow).not.toBe("ellipsis");
    expect(mixedHeaderAudit!.subWhiteSpace).not.toBe("nowrap");

    // 3. Switch to Myanmar (MY) and audit full-page /admin/inventory/adjustments/new + all text roles
    await switchAdminPreferencesUi(page, { locale: "MY" });
    await navigateAdminRoute(page, "/admin/inventory");
    await page.getByTestId("inventory-adjust-stock-button").click();
    await page.waitForURL("**/admin/inventory/adjustments/new*");

    const adjustFormPage = page.getByTestId("inventory-adjust-form-page");
    await expect(adjustFormPage).toBeVisible();
    const adjustFormAudit = await adjustFormPage.evaluate((root) => {
      const h2 = root.querySelector('[data-testid="page-header-detail-title"]');
      const subbar = root.querySelector('[data-testid="page-header-subbar"]');
      const desc = subbar
        ? (Array.from(subbar.querySelectorAll("div.erp-type-caption")).at(-1) ?? null)
        : null;
      const labels = Array.from(root.querySelectorAll("label, .erp-type-label"));
      const helpers = Array.from(root.querySelectorAll(".erp-type-helper-text"));
      const h2Cs = h2 ? getComputedStyle(h2) : null;
      const descCs = desc ? getComputedStyle(desc) : null;

      const clippedItems: string[] = [];
      for (const el of root.querySelectorAll("h2, p, label, span, button")) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 2 || rect.height <= 2 || el.classList.contains("sr-only")) {
          continue;
        }
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.display === "inline") {
          continue;
        }
        if (
          cs.overflowY !== "visible" &&
          el.clientHeight > 0 &&
          el.scrollHeight > el.clientHeight + 1
        ) {
          clippedItems.push(
            `${el.tagName.toLowerCase()}(sh=${el.scrollHeight},ch=${el.clientHeight}):${(el.textContent ?? "").slice(0, 30)}`,
          );
        }
      }

      const labelMinRatio = labels.reduce((min, el) => {
        const cs = getComputedStyle(el);
        const fs = Number.parseFloat(cs.fontSize);
        const lh = Number.parseFloat(cs.lineHeight);
        return fs > 0 && lh > 0 ? Math.min(min, lh / fs) : min;
      }, 99);

      const helperMinRatio = helpers.reduce((min, el) => {
        const cs = getComputedStyle(el);
        const fs = Number.parseFloat(cs.fontSize);
        const lh = Number.parseFloat(cs.lineHeight);
        return fs > 0 && lh > 0 ? Math.min(min, lh / fs) : min;
      }, 99);

      return {
        h2:
          h2 && h2Cs
            ? {
                scrollHeight: h2.scrollHeight,
                clientHeight: h2.clientHeight,
                overflowY: h2Cs.overflowY,
                ratio: Number.parseFloat(h2Cs.lineHeight) / Number.parseFloat(h2Cs.fontSize),
              }
            : null,
        desc:
          desc && descCs
            ? {
                scrollHeight: desc.scrollHeight,
                clientHeight: desc.clientHeight,
                overflowY: descCs.overflowY,
                textOverflow: descCs.textOverflow,
                ratio: Number.parseFloat(descCs.lineHeight) / Number.parseFloat(descCs.fontSize),
              }
            : null,
        labelCount: labels.length,
        labelMinRatio,
        helperCount: helpers.length,
        helperMinRatio,
        clippedItems,
      };
    });

    expect(adjustFormAudit.h2).not.toBeNull();
    expect(adjustFormAudit.h2!.overflowY).toBe("visible");
    expect(adjustFormAudit.h2!.ratio).toBeGreaterThanOrEqual(1.44);
    expect(adjustFormAudit.h2!.scrollHeight).toBeLessThanOrEqual(
      adjustFormAudit.h2!.clientHeight + 2,
    );

    expect(adjustFormAudit.desc).not.toBeNull();
    expect(adjustFormAudit.desc!.overflowY).toBe("visible");
    expect(adjustFormAudit.desc!.textOverflow).not.toBe("ellipsis");
    expect(adjustFormAudit.desc!.ratio).toBeGreaterThanOrEqual(1.55);
    expect(adjustFormAudit.desc!.scrollHeight).toBeLessThanOrEqual(
      adjustFormAudit.desc!.clientHeight + 1,
    );

    expect(adjustFormAudit.labelCount).toBeGreaterThan(0);
    expect(adjustFormAudit.labelMinRatio).toBeGreaterThanOrEqual(1.55);
    expect(adjustFormAudit.helperCount).toBeGreaterThan(0);
    expect(adjustFormAudit.helperMinRatio).toBeGreaterThanOrEqual(1.55);
    expect(adjustFormAudit.clippedItems).toEqual([]);

    // 4. Audit headings, labels, captions, helper text, error messages & financial amounts on /admin/design-system (Components tab) in MY
    await navigateAdminRoute(page, "/admin/design-system");
    await page.getByTestId("ds-tab-components").click();
    await waitForRouteSettled(page);

    const dsMyAudit = await page.evaluate(() => {
      const violations: string[] = [];
      for (const el of document.querySelectorAll(
        "h1, h2, h3, p, label, span.truncate, .erp-type-helper-text, .erp-type-caption, .erp-type-financial-amount, [role='alert'] h3, [role='alert'] div",
      )) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 2 || rect.height <= 2 || el.classList.contains("sr-only")) {
          continue;
        }
        if ((el as HTMLElement).style.lineHeight === "1") {
          continue;
        }
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.display === "inline") {
          continue;
        }
        const isMultiLineClamp = cs.webkitLineClamp !== "none" && cs.webkitLineClamp !== "";
        if (
          !isMultiLineClamp &&
          cs.overflowY !== "visible" &&
          el.clientHeight > 0 &&
          el.scrollHeight > el.clientHeight + 1
        ) {
          violations.push(
            `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}(sh=${el.scrollHeight},ch=${el.clientHeight})`,
          );
        }
      }

      // Verify <h3 class="erp-type-body-strong"> (AlertTitle) gets 1.6 MY line-height instead of unlayered h3 1.45 override
      const alertTitle = document.querySelector('[role="alert"] h3.erp-type-body-strong');
      const alertTitleRatio = alertTitle
        ? Number.parseFloat(getComputedStyle(alertTitle).lineHeight) /
          Number.parseFloat(getComputedStyle(alertTitle).fontSize)
        : null;

      return { violations, alertTitleRatio };
    });

    expect(dsMyAudit.violations).toEqual([]);
    if (dsMyAudit.alertTitleRatio !== null) {
      expect(dsMyAudit.alertTitleRatio).toBeGreaterThanOrEqual(1.55);
    }

    // 5. Audit truncated captions/labels on /admin and inside user-menu-popover in MY
    await navigateAdminRoute(page, "/admin");
    await page.getByTestId("header-user-menu-trigger").click();
    await expect(page.getByTestId("header-user-menu-popover")).toBeVisible();
    try {
      const myTruncateClips = await page.evaluate(() => {
        const bad: string[] = [];
        for (const el of document.querySelectorAll(".truncate")) {
          if (el.matches("input, select, textarea")) {
            continue;
          }
          const rect = el.getBoundingClientRect();
          if (rect.width <= 2 || rect.height <= 2) {
            continue;
          }
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") {
            continue;
          }
          if (cs.overflowY !== "visible") {
            bad.push(
              `${el.tagName.toLowerCase()}(oy=${cs.overflowY}):${(el.textContent ?? "").slice(0, 25)}`,
            );
          } else if (el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 1) {
            bad.push(
              `${el.tagName.toLowerCase()}(sh=${el.scrollHeight},ch=${el.clientHeight}):${(el.textContent ?? "").slice(0, 25)}`,
            );
          }
        }
        return bad;
      });
      expect(myTruncateClips).toEqual([]);
    } finally {
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("header-user-menu-popover")).toBeHidden();
      await switchAdminPreferencesUi(page, { locale: "EN" });
    }
  });

  test("Phase 4: /admin/customers/[id] full-page detail -> Store Credits & Manage Portal ModalDialog blur, focus trap, Escape, focus restore, and scroll lock", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });
    await navigateAdminRoute(page, "/admin/customers");

    const waitSettled = async (locator: ReturnType<Page["getByTestId"]>) => {
      await expect(locator).toBeVisible();
      await page.waitForTimeout(260);
      await expect
        .poll(async () => locator.evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity)))
        .toBe(1);
    };

    // Baseline: page is unlocked before any dialog opens
    const initialOverflowY = await page.evaluate(
      () => getComputedStyle(document.documentElement).overflowY,
    );
    expect(initialOverflowY).not.toBe("hidden");

    // Open a non-walk-in customer full-page detail route via its row chevron link
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 15_000 });
    const rowCount = await rows.count();
    let foundNonWalkIn = false;
    for (let i = 0; i < rowCount; i += 1) {
      const row = rows.nth(i);
      const text = await row.innerText();
      if (/walk[\s-]?in/i.test(text)) {
        continue;
      }
      await row.locator("a[href*='/admin/customers/']").first().click();
      foundNonWalkIn = true;
      break;
    }
    expect(foundNonWalkIn).toBe(true);
    await page.waitForURL(/\/admin\/customers\/(?!new)[^/?#]+/);

    const detailPage = page.getByTestId("customer-detail-page");
    const creditsModal = page.getByTestId("customer-credits-modal");
    const portalModal = page.getByTestId("customer-portal-modal");
    const creditsBtn = page.getByTestId("customer-detail-credits-button");
    const portalBtn = page.getByTestId("customer-detail-portal-button");

    await expect(detailPage).toBeVisible();
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).overflowY),
    ).not.toBe("hidden");

    try {
      // Step 1: Open Store Credits ModalDialog from full-page customer detail
      await creditsBtn.click();
      await waitSettled(creditsModal);

      const openCountCredits = await page.evaluate(
        () => document.querySelectorAll("dialog:modal[open]").length,
      );
      expect(openCountCredits).toBe(1);
      await expect(creditsModal).toHaveAttribute("data-modal-top", "true");

      const creditsModalAudit = await page.evaluate(() => {
        const m = document.querySelector('[data-testid="customer-credits-modal"]');
        return {
          modalBackdropBlur: m ? getComputedStyle(m, "::backdrop").backdropFilter : "",
          htmlOverflowY: getComputedStyle(document.documentElement).overflowY,
          focusInCredits: Boolean(
            document.activeElement && m && m.contains(document.activeElement),
          ),
        };
      });
      expect(creditsModalAudit.modalBackdropBlur).toMatch(/blur\(/i);
      expect(creditsModalAudit.htmlOverflowY).toBe("hidden");
      expect(creditsModalAudit.focusInCredits).toBe(true);

      const creditsBlurs = await auditBackdropBlurs(page);
      expect(creditsBlurs.count).toBe(1);
      expect(creditsBlurs.regions[0]?.selector).toContain('data-testid="customer-credits-modal"');
      expect(creditsBlurs.maxBlurPx).toBeLessThanOrEqual(16);

      // Tab stays trapped inside Store Credits modal
      await page.keyboard.press("Tab");
      expect(
        await page.evaluate(() =>
          Boolean(
            document
              .querySelector('[data-testid="customer-credits-modal"]')
              ?.contains(document.activeElement),
          ),
        ),
      ).toBe(true);

      // Step 2: Escape closes Store Credits, restores focus to Credits button, and releases scroll lock
      await page.keyboard.press("Escape");
      await expect(creditsModal).toBeHidden();
      await expect(creditsBtn).toBeFocused();
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).overflowY),
      ).not.toBe("hidden");

      // Step 3: Open Manage/Enable Portal ModalDialog from full-page customer detail
      await portalBtn.click();
      await waitSettled(portalModal);

      const openCountPortal = await page.evaluate(
        () => document.querySelectorAll("dialog:modal[open]").length,
      );
      expect(openCountPortal).toBe(1);
      await expect(portalModal).toHaveAttribute("data-modal-top", "true");
      await expect(page.locator("#portal-phone")).toBeFocused();

      const portalModalAudit = await page.evaluate(() => {
        const m = document.querySelector('[data-testid="customer-portal-modal"]');
        return {
          modalBackdropBlur: m ? getComputedStyle(m, "::backdrop").backdropFilter : "",
          htmlOverflowY: getComputedStyle(document.documentElement).overflowY,
        };
      });
      expect(portalModalAudit.modalBackdropBlur).toMatch(/blur\(/i);
      expect(portalModalAudit.htmlOverflowY).toBe("hidden");

      const portalBlurs = await auditBackdropBlurs(page);
      expect(portalBlurs.count).toBe(1);
      expect(portalBlurs.regions[0]?.selector).toContain('data-testid="customer-portal-modal"');
      expect(portalBlurs.maxBlurPx).toBeLessThanOrEqual(16);

      // Forward Tab & reverse Shift+Tab cycle completely inside Manage Portal without escaping to body
      for (let i = 0; i < 8; i += 1) {
        await page.keyboard.press("Tab");
        const inPortal = await page.evaluate(() =>
          Boolean(
            document
              .querySelector('[data-testid="customer-portal-modal"]')
              ?.contains(document.activeElement),
          ),
        );
        expect(inPortal, `Forward Tab #${i + 1} escaped Manage Portal modal`).toBe(true);
      }
      for (let i = 0; i < 3; i += 1) {
        await page.keyboard.press("Shift+Tab");
        const inPortal = await page.evaluate(() =>
          Boolean(
            document
              .querySelector('[data-testid="customer-portal-modal"]')
              ?.contains(document.activeElement),
          ),
        );
        expect(inPortal, `Reverse Shift+Tab #${i + 1} escaped Manage Portal modal`).toBe(true);
      }

      // Step 4: Escape closes Manage Portal, restores focus to Portal button, and releases scroll lock
      await page.keyboard.press("Escape");
      await expect(portalModal).toBeHidden();
      await expect(portalBtn).toBeFocused();
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).overflowY),
      ).not.toBe("hidden");

      // Step 5: Back link returns cleanly to /admin/customers listing
      await detailPage.getByTestId("page-header-back-link").click();
      await page.waitForURL(/\/admin\/customers(?:\?.*)?$/);
    } finally {
      for (const dlg of [portalModal, creditsModal]) {
        if (await dlg.isVisible().catch(() => false)) {
          await page.keyboard.press("Escape").catch(() => undefined);
        }
      }
    }
  });

  test("Phase 7 P1: Stacked responsive table cells override desktop max-w-[...] across tablet and phone breakpoints", async () => {
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });

    // 1. /admin/inventory at 768x1024 (data-stack-below="lg")
    await page.setViewportSize({ width: 768, height: 1024 });
    await navigateAdminRoute(page, "/admin/inventory");
    await expect(page.locator('[data-table-mode="stack"] tbody tr').first()).toBeVisible({
      timeout: 15_000,
    });

    const invStackAudit = await page.evaluate(() => {
      const firstRow = document.querySelector('[data-table-mode="stack"] tbody tr');
      if (!firstRow) {
        return null;
      }
      const rowRect = firstRow.getBoundingClientRect();
      const cells = Array.from(firstRow.querySelectorAll("td")).map((td) => ({
        maxWidth: getComputedStyle(td).maxWidth,
        width: td.getBoundingClientRect().width,
        rowWidth: rowRect.width,
      }));
      return cells;
    });
    expect(invStackAudit).not.toBeNull();
    expect(invStackAudit!.length).toBeGreaterThan(0);
    for (const cell of invStackAudit!) {
      expect(cell.maxWidth).toBe("none");
      expect(cell.width).toBeGreaterThanOrEqual(cell.rowWidth - 30);
    }

    // 2. /admin/invoices at 390x844 (@container erp-table width < 560px)
    await page.setViewportSize({ width: 390, height: 844 });
    await navigateAdminRoute(page, "/admin/invoices");
    await page
      .locator('[data-table-mode="stack"] tbody tr')
      .first()
      .waitFor({ state: "visible", timeout: 10_000 })
      .catch(() => undefined);

    const invoiceStackAudit = await page.evaluate(() => {
      const firstRow = document.querySelector('[data-table-mode="stack"] tbody tr');
      if (!firstRow) {
        return null;
      }
      const rowRect = firstRow.getBoundingClientRect();
      return Array.from(firstRow.querySelectorAll("td")).map((td) => ({
        maxWidth: getComputedStyle(td).maxWidth,
        width: td.getBoundingClientRect().width,
        rowWidth: rowRect.width,
      }));
    });
    if (invoiceStackAudit && invoiceStackAudit.length > 0) {
      for (const cell of invoiceStackAudit) {
        expect(cell.maxWidth).toBe("none");
        expect(cell.width).toBeGreaterThanOrEqual(cell.rowWidth - 30);
      }
    }
  });
});
