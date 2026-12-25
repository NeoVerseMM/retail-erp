import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import {
  findClippedTextNodes,
  loginAsAdminUi,
  measureHorizontalOverflow,
  navigateAdminRoute,
  resetUserPreferencesApi,
  switchAdminPreferencesUi,
  V33_ACCOUNTS,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

test.describe("Liquid Mist v3.3 — Tier 1 & 2: Typography, Dual-Script Fonts & Tabular Numerals", () => {
  let context: BrowserContext;
  let page: Page;
  let apiRequest: APIRequestContext;

  test.beforeAll(async ({ browser, playwright }) => {
    apiRequest = await playwright.request.newContext();
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    await loginAsAdminUi(page, V33_ACCOUNTS.typographyOwner);
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });
  });

  test.afterAll(async () => {
    try {
      await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" }).catch(async () =>
        resetUserPreferencesApi(apiRequest, V33_ACCOUNTS.typographyOwner),
      );
    } finally {
      await context?.close();
      await apiRequest?.dispose();
    }
  });

  test("Tier 1: Latin UI resolves Noto Sans font family, loaded FontFace, and CSS variables in EN mode", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin");
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });

    const fontAudit = await page.evaluate(async () => {
      await document.fonts.ready;
      const loadedNotoSansFonts = Array.from(document.fonts)
        .filter(
          (font) =>
            !/myanmar/i.test(font.family) &&
            /noto[_ ]sans/i.test(font.family) &&
            font.status === "loaded",
        )
        .map((font) => `${font.family}:${font.weight}:${font.status}`);

      const rootStyle = getComputedStyle(document.documentElement);
      const bodyStyle = getComputedStyle(document.body);
      const h1 = document.querySelector("h1");
      const h1Style = h1 ? getComputedStyle(h1) : null;
      return {
        fontSansVar: rootStyle.getPropertyValue("--font-sans").trim(),
        fontNotoSansVar: rootStyle.getPropertyValue("--font-noto-sans").trim(),
        bodyFontFamily: bodyStyle.fontFamily,
        h1FontFamily: h1Style?.fontFamily ?? "",
        loadedNotoSansFonts,
      };
    });

    expect(
      fontAudit.fontSansVar,
      `Expected --font-sans CSS token to resolve Noto Sans, got "${fontAudit.fontSansVar}"`,
    ).toMatch(/noto\s+sans(?!\s+myanmar)/i);
    expect(
      fontAudit.fontSansVar,
      "Expected --font-sans CSS token not to include Inter",
    ).not.toMatch(/\bInter\b/i);
    expect(
      fontAudit.fontNotoSansVar,
      `Expected --font-noto-sans CSS variable to resolve Noto Sans, got "${fontAudit.fontNotoSansVar}"`,
    ).toMatch(/noto[_ ]sans(?!_?myanmar|\s+myanmar)/i);
    expect(
      fontAudit.bodyFontFamily,
      `Expected body fontFamily to include Noto Sans, got "${fontAudit.bodyFontFamily}"`,
    ).toMatch(/noto[_ ]sans(?!_?myanmar|\s+myanmar)/i);
    expect(
      fontAudit.h1FontFamily,
      `Expected h1 fontFamily to include Noto Sans, got "${fontAudit.h1FontFamily}"`,
    ).toMatch(/noto[_ ]sans(?!_?myanmar|\s+myanmar)/i);
    expect(
      fontAudit.loadedNotoSansFonts.length,
      `Expected at least one loaded Latin Noto Sans FontFace in document.fonts, got ${JSON.stringify(fontAudit.loadedNotoSansFonts)}`,
    ).toBeGreaterThanOrEqual(1);
  });

  test("Tier 1: Tabular numerals (tabular-nums) enforced on financial amounts and KPI cards across routes", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin");
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });

    for (const route of ["/admin", "/admin/pos", "/admin/invoices", "/admin/inventory"] as const) {
      await navigateAdminRoute(page, route);
      await expect(
        page
          .locator(
            ".tabular-nums, .erp-metric-value, [data-testid^='kpi-card-'] .font-mono, [data-testid='pos-grand-total-display']",
          )
          .first(),
        `Expected >= 1 visible tabular-nums candidate on ${route} so check is non-vacuous`,
      ).toBeVisible({ timeout: 15_000 });

      const tabularAudit = await page.evaluate(() => {
        const candidates = document.querySelectorAll(
          ".tabular-nums, .erp-metric-value, [data-testid^='kpi-card-'] .font-mono, table td.text-end, [data-testid='pos-grand-total-display']",
        );
        let checkedCount = 0;
        const failures: string[] = [];
        for (const el of candidates) {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) {
            continue;
          }
          // Skip icon-only right-aligned table cells (e.g. RowChevronCell) with no digits
          if (el.matches("table td.text-end") && !/\d/.test(el.textContent ?? "")) {
            continue;
          }
          checkedCount += 1;
          const cs = getComputedStyle(el);
          if (!cs.fontVariantNumeric.includes("tabular-nums")) {
            failures.push(`${el.tagName.toLowerCase()}.${el.className}`);
          }
        }
        return { checkedCount, failures };
      });

      expect(
        tabularAudit.checkedCount,
        `Expected >= 1 visible tabular-nums candidate on ${route} so check is non-vacuous`,
      ).toBeGreaterThan(0);
      expect(
        tabularAudit.failures,
        `Expected tabular-nums on financial elements in ${route}: ${tabularAudit.failures.join(", ")}`,
      ).toEqual([]);
    }
  });

  test("Tier 1 & 2: Myanmar (MY) font stack, loaded FontFace, heading (>=1.45) & body (>=1.55) line heights, and non-clipping", async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await navigateAdminRoute(page, "/admin");
    await switchAdminPreferencesUi(page, { locale: "MY" });

    for (const route of ["/admin", "/admin/pos", "/admin/inventory", "/admin/invoices"] as const) {
      await navigateAdminRoute(page, route);

      const myanmarAudit = await page.evaluate(async () => {
        await document.fonts.ready;
        const loadedMyanmarFonts = Array.from(document.fonts)
          .filter(
            (font) => /noto[_ ]sans[_ ]myanmar/i.test(font.family) && font.status === "loaded",
          )
          .map((font) => `${font.family}:${font.weight}:${font.status}`);

        const html = document.documentElement;
        const bodyStyle = getComputedStyle(document.body);
        const bodySize = Number.parseFloat(bodyStyle.fontSize) || 14;
        const bodyLine = Number.parseFloat(bodyStyle.lineHeight);
        const bodyRatio = Number.isFinite(bodyLine) ? bodyLine / bodySize : 0;

        const headingIssues: string[] = [];
        for (const heading of document.querySelectorAll("h1, h2, h3")) {
          const rect = heading.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) {
            continue;
          }
          const cs = getComputedStyle(heading);
          if (cs.display === "none" || cs.visibility === "hidden") {
            continue;
          }
          const size = Number.parseFloat(cs.fontSize);
          const line = Number.parseFloat(cs.lineHeight);
          if (Number.isFinite(size) && Number.isFinite(line) && size > 0) {
            const ratio = line / size;
            if (ratio < 1.44) {
              headingIssues.push(
                `${heading.tagName.toLowerCase()}("${(heading.textContent ?? "").trim().slice(0, 24)}") ratio=${ratio.toFixed(2)}`,
              );
            }
          }
        }

        return {
          localeAttr: html.dataset["locale"] ?? "",
          langAttr: html.lang,
          bodyFontFamily: bodyStyle.fontFamily,
          bodyRatio,
          headingIssues,
          loadedMyanmarFonts,
        };
      });

      expect(myanmarAudit.localeAttr).toBe("MY");
      expect(myanmarAudit.langAttr).toBe("my");
      expect(
        myanmarAudit.bodyFontFamily,
        `Expected Noto Sans Myanmar in MY font stack on ${route}`,
      ).toMatch(/noto[_ ]sans[_ ]myanmar/i);
      expect(
        myanmarAudit.loadedMyanmarFonts.length,
        `Expected loaded Noto Sans Myanmar FontFace in document.fonts on ${route}`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        myanmarAudit.bodyRatio,
        `Expected body line-height ratio >= 1.55 on ${route} in MY mode`,
      ).toBeGreaterThanOrEqual(1.55);
      expect(
        myanmarAudit.headingIssues,
        `Myanmar heading line-height < 1.45 on ${route}: ${myanmarAudit.headingIssues.join("; ")}`,
      ).toEqual([]);

      const clippedNodes = await findClippedTextNodes(
        page,
        "header h1, main h1, main h2, main h3, main button, main [role='tab'], .erp-chip, .erp-metric-value",
      );
      expect(
        clippedNodes,
        `Clipped Myanmar text nodes on ${route}: ${JSON.stringify(clippedNodes)}`,
      ).toEqual([]);

      const headerTitleMetrics = await page.getByTestId("header-page-title").evaluate((el) => ({
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
      }));
      expect(
        headerTitleMetrics.scrollHeight,
        `Myanmar header h1 vertically clipped on ${route}: ${headerTitleMetrics.scrollHeight} vs ${headerTitleMetrics.clientHeight}`,
      ).toBeLessThanOrEqual(headerTitleMetrics.clientHeight + 2);

      if (route === "/admin/inventory") {
        // Verify full-page adjustment form h2 non-clipping in Myanmar locale
        await page.getByTestId("inventory-adjust-stock-button").click();
        await page.waitForURL("**/admin/inventory/adjustments/new*");
        const adjustPage = page.getByTestId("inventory-adjust-form-page");
        await expect(adjustPage).toBeVisible();
        const adjustHeadingClipped = await findClippedTextNodes(
          page,
          '[data-testid="page-header-detail-title"]',
        );
        expect(
          adjustHeadingClipped,
          `Clipped Myanmar full-page detail h2 on /admin/inventory/adjustments/new: ${JSON.stringify(adjustHeadingClipped)}`,
        ).toEqual([]);
        const pageH2Metrics = await page
          .getByTestId("page-header-detail-title")
          .first()
          .evaluate((el) => ({
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
          }));
        expect(
          pageH2Metrics.scrollHeight,
          `Myanmar full-page detail h2 vertically clipped: ${pageH2Metrics.scrollHeight} vs ${pageH2Metrics.clientHeight}`,
        ).toBeLessThanOrEqual(pageH2Metrics.clientHeight + 2);

        await page.getByTestId("page-header-back-link").click();
        await page.waitForURL(/\/admin\/inventory(?:\?.*)?$/);

        // Also verify lightweight ModalDialog h2 non-clipping in Myanmar locale
        const firstBalanceRow = page.locator("tbody tr.erp-row-clickable").first();
        await expect(firstBalanceRow).toBeVisible({ timeout: 15_000 });
        await firstBalanceRow.click();
        try {
          const balanceModal = page.getByTestId("inventory-balance-detail-drawer");
          await expect(balanceModal).toBeVisible();
          const modalHeadingClipped = await findClippedTextNodes(page, "dialog[open] h2");
          expect(
            modalHeadingClipped,
            `Clipped Myanmar ModalDialog h2 on ${route}: ${JSON.stringify(modalHeadingClipped)}`,
          ).toEqual([]);
          const h2Metrics = await balanceModal
            .locator("h2")
            .first()
            .evaluate((el) => ({
              scrollHeight: el.scrollHeight,
              clientHeight: el.clientHeight,
            }));
          expect(
            h2Metrics.scrollHeight,
            `Myanmar ModalDialog h2 vertically clipped: ${h2Metrics.scrollHeight} vs ${h2Metrics.clientHeight}`,
          ).toBeLessThanOrEqual(h2Metrics.clientHeight + 2);
        } finally {
          await page.keyboard.press("Escape").catch(() => undefined);
          await expect(page.getByTestId("inventory-balance-detail-drawer")).toBeHidden();
        }
      }
    }
  });

  test("Tier 2: .uppercase transform is disabled and letter-spacing normalized in MY locale", async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await navigateAdminRoute(page, "/admin");
    await switchAdminPreferencesUi(page, { locale: "MY" });

    const uppercaseAudit = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.className = "uppercase tracking-wider";
      probe.textContent = "ဘဏ္ဍာရေးအစီရင်ခံစာ";
      document.body.appendChild(probe);
      const cs = getComputedStyle(probe);

      const roleProbe = document.createElement("span");
      roleProbe.className = "erp-type-label";
      roleProbe.textContent = "ငွေပေးချေနည်း";
      document.body.appendChild(roleProbe);
      const roleTracking = getComputedStyle(roleProbe).letterSpacing;

      const rootEl = document.documentElement;
      const baseRoleSize = Number.parseFloat(getComputedStyle(roleProbe).fontSize);
      rootEl.style.fontSize = "32px";
      const scaledRoleSize = Number.parseFloat(getComputedStyle(roleProbe).fontSize);
      rootEl.style.fontSize = "";

      const result = {
        textTransform: cs.textTransform,
        letterSpacing: cs.letterSpacing,
        roleTracking,
        baseRoleSize,
        scaledRoleSize,
      };
      probe.remove();
      roleProbe.remove();

      const liveUppercaseViolations: string[] = [];
      for (const el of document.querySelectorAll(".uppercase")) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
          continue;
        }
        if (getComputedStyle(el).textTransform === "uppercase") {
          liveUppercaseViolations.push((el.textContent ?? "").trim().slice(0, 30));
        }
      }
      return { ...result, liveUppercaseViolations };
    });

    expect(uppercaseAudit.textTransform).toBe("none");
    expect(uppercaseAudit.letterSpacing).toBe("normal");
    expect(uppercaseAudit.roleTracking).toBe("normal");
    expect(uppercaseAudit.baseRoleSize).toBe(12);
    expect(uppercaseAudit.scaledRoleSize).toBe(24);
    expect(uppercaseAudit.liveUppercaseViolations).toEqual([]);
  });

  test("Tier 2: Mixed EN/MY bilingual text and wide MMK numbers (3,937,784.00 MMK) render cleanly at 390x844", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await navigateAdminRoute(page, "/admin");
    await switchAdminPreferencesUi(page, { locale: "MY" });

    const overflow = await measureHorizontalOverflow(page);
    expect(
      overflow.overflowPx,
      `Horizontal overflow in MY 390x844 on /admin: culprits=${overflow.culprits.join(", ")}`,
    ).toBe(0);

    // Check real KPI metric values AND a constrained narrow container with overflow: hidden
    const wideAmountAudit = await page.evaluate(() => {
      const realMetrics = Array.from(document.querySelectorAll(".erp-metric-value")).filter(
        (el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        },
      );
      const realClipped = realMetrics
        .filter((el) => {
          const cs = getComputedStyle(el);
          const horizClip = el.scrollWidth > el.clientWidth + 2;
          const vertClip = cs.overflowY !== "visible" && el.scrollHeight > el.clientHeight + 2;
          return horizClip || vertClip;
        })
        .map((el) => (el.textContent ?? "").trim());

      const card =
        document.querySelector('[data-testid^="kpi-card-"]') ?? document.querySelector("main");
      if (!card) {
        return { realCount: realMetrics.length, realClipped, probeFailed: true };
      }

      const probe = document.createElement("div");
      probe.className = "font-myanmar tabular-nums break-words";
      probe.style.width = "148px";
      probe.style.maxWidth = "100%";
      probe.style.overflowX = "hidden";
      probe.textContent = "Duwun Star · ဓူဝံကြယ် — 3,937,784.00 MMK";
      card.appendChild(probe);

      const probeHorizClipped = probe.scrollWidth > probe.clientWidth + 2;
      const probeCs = getComputedStyle(probe);
      const probeRatio =
        (Number.parseFloat(probeCs.lineHeight) || 0) / (Number.parseFloat(probeCs.fontSize) || 14);
      const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      probe.remove();

      return {
        realCount: realMetrics.length,
        realClipped,
        probeFailed: probeHorizClipped || probeRatio < 1.55 || docOverflow,
      };
    });

    expect(wideAmountAudit.realCount).toBeGreaterThanOrEqual(4);
    expect(
      wideAmountAudit.realClipped,
      `Clipped live KPI metric values: ${wideAmountAudit.realClipped.join(", ")}`,
    ).toEqual([]);
    expect(wideAmountAudit.probeFailed).toBe(false);

    // Restore EN immediately after typography tests
    await switchAdminPreferencesUi(page, { locale: "EN" });
  });
});
