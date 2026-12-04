import * as path from "node:path";
import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import {
  auditBackdropBlurs,
  findClippedTextNodes,
  loginAsAdminUi,
  MATRIX_6_VIEWPORTS,
  measureHorizontalOverflow,
  navigateAdminRoute,
  PRIMARY_5_SCREENS,
  resetUserPreferencesApi,
  resolveScreenshotDir,
  switchAdminPreferencesUi,
  V33_ACCOUNTS,
  type V33LocaleCode,
  type V33ThemeMode,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

const MATRIX_THEMES: ReadonlyArray<V33ThemeMode> = ["LIGHT", "DARK"] as const;
const MATRIX_LOCALES: ReadonlyArray<V33LocaleCode> = ["EN", "MY"] as const;

test.describe("Liquid Mist v3.3 — Tier 3: 24-Combination Visual & Layout Matrix (5 Primary Screens)", () => {
  let context: BrowserContext;
  let page: Page;
  let apiRequest: APIRequestContext;
  let screenshotDir: string;

  test.beforeAll(async ({ browser, playwright }) => {
    screenshotDir = resolveScreenshotDir();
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

  for (const theme of MATRIX_THEMES) {
    for (const locale of MATRIX_LOCALES) {
      test(`Tier 3 Matrix: ${theme} + ${locale} across 6 viewports x 5 primary screens`, async () => {
        test.setTimeout(180_000);

        await page.setViewportSize({ width: 1440, height: 900 });
        await navigateAdminRoute(page, "/admin");
        await switchAdminPreferencesUi(page, { themeMode: theme, locale });

        const failures: string[] = [];

        for (const screen of PRIMARY_5_SCREENS) {
          await page.setViewportSize({ width: 1440, height: 900 });
          await navigateAdminRoute(page, screen.path);

          for (const vp of MATRIX_6_VIEWPORTS) {
            await page.setViewportSize({ width: vp.width, height: vp.height });
            await page.evaluate(
              () =>
                new Promise<void>((resolve) => {
                  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
                }),
            );

            const htmlTheme = await page.locator("html").getAttribute("data-theme");
            const htmlLocale = await page.locator("html").getAttribute("data-locale");
            const hasDarkClass = await page.evaluate(() =>
              document.documentElement.classList.contains("dark"),
            );

            if (
              htmlTheme !== theme ||
              htmlLocale !== locale ||
              hasDarkClass !== (theme === "DARK")
            ) {
              failures.push(
                `${screen.key} ${theme}_${locale} ${vp.width}x${vp.height}: html mismatch (theme=${String(htmlTheme)}, locale=${String(htmlLocale)}, dark=${String(hasDarkClass)})`,
              );
            }

            const titleVisible = await page
              .getByTestId("header-page-title")
              .isVisible()
              .catch(() => false);
            if (!titleVisible) {
              failures.push(
                `${screen.key} ${theme}_${locale} ${vp.width}x${vp.height}: header-page-title not visible`,
              );
            }

            const overflow = await measureHorizontalOverflow(page);
            if (overflow.overflowPx > 0) {
              failures.push(
                `${screen.key} ${theme}_${locale} ${vp.width}x${vp.height}: horizontal overflow +${overflow.overflowPx}px (${overflow.culprits.join(", ")})`,
              );
            }

            const blurAudit = await auditBackdropBlurs(page);
            if (blurAudit.count > 2 || blurAudit.maxBlurPx > 16) {
              failures.push(
                `${screen.key} ${theme}_${locale} ${vp.width}x${vp.height}: blur cap violation (count=${blurAudit.count}, maxPx=${blurAudit.maxBlurPx})`,
              );
            }

            const clipped = await findClippedTextNodes(
              page,
              "main h1, main h2, main h3, main button, main [role='tab'], .erp-chip, .erp-metric-value",
            );
            if (clipped.length > 0) {
              failures.push(
                `${screen.key} ${theme}_${locale} ${vp.width}x${vp.height}: clipped text (${clipped[0]?.selector} ${clipped[0]?.kind}: "${clipped[0]?.text}")`,
              );
            }

            const filename = `${screen.key}__${theme}_${locale}__${vp.width}x${vp.height}.png`;
            await page.screenshot({
              path: path.join(screenshotDir, filename),
              fullPage: false,
            });
          }
        }

        expect(
          failures,
          `24-Combo Matrix failures for ${theme}+${locale}:\n${failures.join("\n")}`,
        ).toEqual([]);
      });
    }
  }
});
