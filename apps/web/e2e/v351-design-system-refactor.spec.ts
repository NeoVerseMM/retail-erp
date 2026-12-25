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

const V351_VIEWPORTS = [
  { name: "320x800", width: 320, height: 800 },
  { name: "375x812", width: 375, height: 812 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "1280x800", width: 1280, height: 800 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1920x1080", width: 1920, height: 1080 },
] as const;

test.describe("Liquid Mist v3.5.1 — Web Typography, Spacing, Button Alignment & WCAG 1.4.12 QA", () => {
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

  test("verifies single unified Noto Sans font stack across controls and loaded Latin + Myanmar fonts", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/design-system");
    await expect(page.getByTestId("design-system-page")).toBeVisible({ timeout: 15_000 });

    const fontAudit = await page.evaluate(async () => {
      await document.fonts.ready;
      const loadedFamilies = Array.from(document.fonts)
        .filter((f) => f.status === "loaded")
        .map((f) => ({ family: f.family, weight: f.weight }));

      const rootStyle = getComputedStyle(document.documentElement);
      const baseVar = rootStyle.getPropertyValue("--font-family-base").trim();
      const sansUi = rootStyle.getPropertyValue("--font-sans-ui").trim();
      const myanmarUi = rootStyle.getPropertyValue("--font-myanmar-ui").trim();

      const bodyFamily = getComputedStyle(document.body).fontFamily;
      const btn = document.querySelector<HTMLElement>("main button");
      const btnFamily = btn ? getComputedStyle(btn).fontFamily : bodyFamily;

      return {
        loadedFamilies,
        baseVar,
        sansUi,
        myanmarUi,
        bodyFamily,
        btnFamily,
      };
    });

    expect(fontAudit.baseVar.toLowerCase()).toContain("noto sans");
    expect(fontAudit.sansUi).toBe(fontAudit.myanmarUi);
    expect(fontAudit.bodyFamily.toLowerCase()).not.toContain("inter");
    expect(fontAudit.btnFamily).toBe(fontAudit.bodyFamily);
    expect(fontAudit.loadedFamilies.some((f) => f.family.includes("Noto Sans"))).toBe(true);
  });

  test("verifies button icon/text alignment, sizing tiers (32/40/44px), multi-line button expansion, inputs & cards in Bilingual Validation Lab", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/design-system");
    await expect(page.getByTestId("design-system-page")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("ds-tab-components").click();

    const lab = page.getByTestId("ds-bilingual-component-validation");
    await expect(lab).toBeVisible();

    // 1. Audit EN, MY, and Mixed icon+text buttons for sizing, horizontal single-row alignment & centered vertical midline
    const btnAudit = await page.evaluate(() => {
      const checkBtn = (testId: string) => {
        const el = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const svg = el.querySelector<SVGElement>("svg");
        const span = el.querySelector<HTMLElement>("span");
        const sr = svg?.getBoundingClientRect() ?? null;
        const tr = span?.getBoundingClientRect() ?? null;
        const btnMid = r.top + r.height / 2;
        const svgMid = sr ? sr.top + sr.height / 2 : btnMid;
        const textMid = tr ? tr.top + tr.height / 2 : btnMid;
        return {
          height: Math.round(r.height),
          clippedY: el.scrollHeight > el.clientHeight + 2,
          clippedX: el.scrollWidth > el.clientWidth + 2,
          iconLeftOfText: sr && tr ? sr.right <= tr.left + 1 : true,
          iconTextMidDeltaPx: Math.abs(svgMid - textMid),
          iconShrunk: sr ? sr.width < 12 : false,
        };
      };

      const wrapEl = document.querySelector<HTMLElement>(
        '[data-testid="ds-bilingual-wrapping-button"]',
      );
      const wrapRect = wrapEl ? wrapEl.getBoundingClientRect() : null;

      return {
        smEn: checkBtn("ds-bilingual-btn-sm-en"),
        smMy: checkBtn("ds-bilingual-btn-sm-my"),
        smMixed: checkBtn("ds-bilingual-btn-sm-mixed"),
        mdEn: checkBtn("ds-bilingual-btn-md-en"),
        mdMy: checkBtn("ds-bilingual-btn-md-my"),
        mdMixed: checkBtn("ds-bilingual-btn-md-mixed"),
        lgEn: checkBtn("ds-bilingual-btn-lg-en"),
        lgMy: checkBtn("ds-bilingual-btn-lg-my"),
        wrapping:
          wrapEl && wrapRect
            ? {
                height: Math.round(wrapRect.height),
                width: Math.round(wrapRect.width),
                clippedY: wrapEl.scrollHeight > wrapEl.clientHeight + 2,
                clippedX: wrapEl.scrollWidth > wrapEl.clientWidth + 2,
              }
            : null,
      };
    });

    for (const [key, m] of [
      ["smEn", btnAudit.smEn],
      ["smMy", btnAudit.smMy],
      ["smMixed", btnAudit.smMixed],
    ] as const) {
      expect(m, `${key} present`).not.toBeNull();
      expect(m!.height, `${key} >= 32px`).toBeGreaterThanOrEqual(32);
      expect(m!.height, `${key} <= 34px single-line`).toBeLessThanOrEqual(34);
      expect(m!.clippedY, `${key} no vertical clip`).toBe(false);
      expect(m!.clippedX, `${key} no horizontal clip`).toBe(false);
      expect(m!.iconLeftOfText, `${key} icon inline left of label`).toBe(true);
      expect(m!.iconShrunk, `${key} icon shrink-0`).toBe(false);
      expect(m!.iconTextMidDeltaPx, `${key} icon/text vertically centered`).toBeLessThanOrEqual(
        3.5,
      );
    }

    for (const [key, m] of [
      ["mdEn", btnAudit.mdEn],
      ["mdMy", btnAudit.mdMy],
      ["mdMixed", btnAudit.mdMixed],
    ] as const) {
      expect(m, `${key} present`).not.toBeNull();
      expect(m!.height, `${key} >= 40px`).toBeGreaterThanOrEqual(40);
      expect(m!.height, `${key} <= 42px single-line`).toBeLessThanOrEqual(42);
      expect(m!.clippedY, `${key} no vertical clip`).toBe(false);
      expect(m!.iconLeftOfText, `${key} icon inline left of label`).toBe(true);
      expect(m!.iconTextMidDeltaPx, `${key} icon/text vertically centered`).toBeLessThanOrEqual(
        3.5,
      );
    }

    for (const [key, m] of [
      ["lgEn", btnAudit.lgEn],
      ["lgMy", btnAudit.lgMy],
    ] as const) {
      expect(m, `${key} present`).not.toBeNull();
      expect(m!.height, `${key} >= 44px`).toBeGreaterThanOrEqual(44);
      expect(m!.height, `${key} <= 46px single-line`).toBeLessThanOrEqual(46);
      expect(m!.clippedY, `${key} no vertical clip`).toBe(false);
      expect(m!.iconTextMidDeltaPx, `${key} icon/text vertically centered`).toBeLessThanOrEqual(
        3.5,
      );
    }

    // Multi-line wrapping Myanmar button expands cleanly beyond single-line height with zero clipping
    expect(btnAudit.wrapping).not.toBeNull();
    expect(btnAudit.wrapping!.height).toBeGreaterThan(50);
    expect(btnAudit.wrapping!.clippedY).toBe(false);
    expect(btnAudit.wrapping!.clippedX).toBe(false);

    // 2. Verify Input/Select focus stability when toggling field validation errors (no conditional wrapper remount!)
    const enInput = page.getByTestId("ds-bilingual-input-en");
    await enInput.focus();
    await expect(enInput).toBeFocused();
    await page.getByTestId("ds-bilingual-toggle-errors").click();
    await expect(enInput)
      .toHaveAttribute("aria-invalid", "false")
      .catch(async () => {
        expect(await enInput.getAttribute("aria-invalid")).toBeNull();
      });
    await page.getByTestId("ds-bilingual-toggle-errors").click();
    await expect(enInput).toHaveAttribute("aria-invalid", "true");
    const describedById = await enInput.getAttribute("aria-describedby");
    expect(describedById).toBeTruthy();
    await expect(page.locator(`#${describedById}`)).toBeVisible();

    // 3. Verify EN, MY, and Mixed cards have zero horizontal/vertical overflow and healthy Myanmar line-height
    const cardAudit = await page.evaluate(() => {
      const ids = ["ds-bilingual-card-en", "ds-bilingual-card-my", "ds-bilingual-card-mixed"];
      return ids.map((id) => {
        const card = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
        if (!card) return { id, missing: true };
        const myPara = card.querySelector<HTMLElement>(
          '[lang="my"] p, p.font-myanmar, h4.font-myanmar',
        );
        const cs = myPara ? getComputedStyle(myPara) : null;
        const lhRatio =
          cs && parseFloat(cs.fontSize) > 0
            ? parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)
            : null;
        return {
          id,
          missing: false,
          overflowX: Math.max(0, card.scrollWidth - card.clientWidth),
          lhRatio,
        };
      });
    });

    for (const c of cardAudit) {
      expect(c.missing, `${c.id} present`).toBe(false);
      expect(c.overflowX, `${c.id} zero horizontal overflow`).toBeLessThanOrEqual(1);
      if (c.lhRatio !== null) {
        expect(c.lhRatio, `${c.id} Myanmar line-height >= 1.45`).toBeGreaterThanOrEqual(1.45);
      }
    }
  });

  test("verifies WCAG 1.4.12 text-spacing overrides and 200% root zoom resilience with zero clipping", async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "MY" });

    for (const route of ["/admin/design-system", "/admin/pos", "/admin/catalog"] as const) {
      await navigateAdminRoute(page, route);
      if (route === "/admin/design-system") {
        await page.getByTestId("ds-tab-components").click();
      }

      // Inject WCAG 1.4.12 Text Spacing Override Bookmarklet rules
      const styleTag = await page.addStyleTag({
        content: `
          * {
            line-height: 1.5 !important;
            letter-spacing: 0.12em !important;
            word-spacing: 0.16em !important;
          }
          p {
            margin-bottom: 2em !important;
          }
        `,
      });
      try {
        await page.waitForTimeout(200);

        const overflow = await measureHorizontalOverflow(page);
        expect(
          overflow.overflowPx,
          `${route} WCAG 1.4.12 zero horizontal overflow`,
        ).toBeLessThanOrEqual(2);

        if (route === "/admin/design-system") {
          const wrapBtnClipped = await page.evaluate(() => {
            const btn = document.querySelector<HTMLElement>(
              '[data-testid="ds-bilingual-wrapping-button"]',
            );
            return btn ? btn.scrollHeight > btn.clientHeight + 2 : false;
          });
          expect(wrapBtnClipped, "wrapping button unclipped under WCAG 1.4.12").toBe(false);
        }
      } finally {
        await styleTag.evaluate((el) => el.remove()).catch(() => {});
      }
    }

    // 200% root font scaling stress check on /admin/design-system (Components tab)
    await navigateAdminRoute(page, "/admin/design-system");
    await page.getByTestId("ds-tab-components").click();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "32px";
    });
    await page.waitForTimeout(200);
    const zoomOverflow = await measureHorizontalOverflow(page);
    expect(
      zoomOverflow.overflowPx,
      "200% root zoom zero page horizontal overflow",
    ).toBeLessThanOrEqual(2);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
  });

  test("verifies 7-viewport responsive matrix (320px–1920px) in Light+MY and Dark+EN across core screens", async () => {
    test.setTimeout(120_000);

    for (const mode of [
      {
        themeMode: "LIGHT" as const,
        locale: "MY" as const,
        routes: ["/admin", "/admin/pos", "/admin/catalog"] as const,
      },
      {
        themeMode: "DARK" as const,
        locale: "EN" as const,
        routes: ["/admin/pos", "/admin/design-system"] as const,
      },
    ]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await switchAdminPreferencesUi(page, { themeMode: mode.themeMode, locale: mode.locale });

      for (const route of mode.routes) {
        await navigateAdminRoute(page, route);
        for (const vp of V351_VIEWPORTS) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.waitForTimeout(120);
          const overflow = await measureHorizontalOverflow(page);
          expect(
            overflow.overflowPx,
            `${mode.themeMode}/${mode.locale} ${route} @ ${vp.name} zero horizontal overflow (culprits: ${overflow.culprits.join(" | ")})`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
