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
  SEMANTIC_TYPOGRAPHY_ROLE_SPECS_15,
  V33_ACCOUNTS,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

test.describe("Liquid Mist v3.5 — Tier 1 & 2: /admin/design-system Web Explorer Showcase", () => {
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

  test("Tier 1: Explorer declares v3.5.0 and showcases all 15 distinct semantic typography roles + live EN/MY comparison", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/design-system");
    await expect(page.getByTestId("design-system-page")).toBeVisible();
    await page.getByTestId("ds-tab-foundations").click();

    await expect(page.getByText("v3.5.0 · WCAG AA")).toBeVisible();

    // Verify EN + MY + mixed-script typography documentation with exact Latin Noto Sans & Noto Sans Myanmar
    const mainText = await page.locator("main").innerText();
    expect(mainText).toMatch(/[\u1000-\u109F]/);
    expect(mainText).toMatch(/\bNoto Sans\b(?!\s+Myanmar)/);
    expect(mainText).toMatch(/Noto Sans Myanmar/i);

    // Match each of the 15 semantic roles flexibly & distinctly (accepting human label or camelCase key,
    // without allowing "Body" to falsely satisfy inside "Body Large") and verify distinct computed metrics
    const roleAudit = await page.evaluate((specs) => {
      const specimenRows = Array.from(
        document.querySelectorAll(
          "main p, main h1, main h2, main h3, main h4, main [data-testid*='type-']:not(:has(p, h1, h2, h3, h4))",
        ),
      )
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        })
        .map((el) => {
          const cs = getComputedStyle(el);
          return {
            text: (el.textContent ?? "").trim(),
            styleSig: `${cs.fontSize}|${cs.lineHeight}|${cs.fontWeight}`,
          };
        });

      const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      const matchedRoles: string[] = [];
      const missingRoles: string[] = [];
      const matchedStyleSigs = new Set<string>();

      for (const spec of specs) {
        const displayPattern = escapeRegex(spec.displayName).replace(/\//g, "\\s*\\/\\s*");
        const keyPattern = escapeRegex(spec.key);
        // Require start-of-string (or after a delimiter) and end-of-label delimiter so "Body" does not match "Body Large"
        const roleRegex = new RegExp(
          `^(?:${displayPattern}|${keyPattern})(?:\\s*(?:—|-|:|·|$))`,
          "i",
        );

        const match = specimenRows.find((row) => roleRegex.test(row.text));
        if (match) {
          matchedRoles.push(spec.displayName);
          matchedStyleSigs.add(match.styleSig);
        } else {
          missingRoles.push(`${spec.displayName} (${spec.key})`);
        }
      }

      return {
        matchedCount: matchedRoles.length,
        missingRoles,
        distinctStyleCount: matchedStyleSigs.size,
      };
    }, SEMANTIC_TYPOGRAPHY_ROLE_SPECS_15);

    expect(
      roleAudit.missingRoles,
      `Missing or non-distinct v3.3 semantic typography roles on /admin/design-system: ${roleAudit.missingRoles.join(", ")}`,
    ).toEqual([]);
    expect(roleAudit.matchedCount).toBe(15);
    expect(
      roleAudit.distinctStyleCount,
      "Expected distinct computed fontSize/lineHeight/fontWeight styles across the 15 roles",
    ).toBeGreaterThanOrEqual(12);
  });

  test("Tier 1: Explorer demonstrates 5-tier responsive breakpoints, Light/Dark live preview, Liquid Mist stage & zero contrast FAILs", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/design-system");
    await page.getByTestId("ds-tab-foundations").click();

    await expect(page.locator('[data-testid^="foundation-swatch-"]')).toHaveCount(5);

    const mainText = await page.locator("main").innerText();
    for (const tierToken of ["640", "768", "1024", "1440"] as const) {
      expect(
        mainText,
        `Expected responsive breakpoint tier "${tierToken}" documented/showcased in Explorer`,
      ).toContain(tierToken);
    }

    // Liquid Mist stage & opaque fallbacks
    const stage = page.getByTestId("ds-mist-stage");
    await expect(stage).toBeVisible();
    await page.getByTestId("ds-mist-mode-reduced-transparency").click();
    await expect(stage).toHaveAttribute("data-mist-fallback", "reduced-transparency");
    await page.getByTestId("ds-mist-mode-high-contrast").click();
    await expect(stage).toHaveAttribute("data-mist-fallback", "high-contrast");
    await page.getByTestId("ds-mist-mode-standard").click();
    await expect(stage).not.toHaveAttribute("data-mist-fallback", /.+/);
    expect((await auditBackdropBlurs(page)).count).toBeLessThanOrEqual(2);

    // Light & Dark live preview toggle with zero WCAG AA contrast failures
    for (const schemeBtn of ["ds-scheme-light", "ds-scheme-dark"] as const) {
      await page.getByTestId(schemeBtn).click();
      const opaquePills = page.locator('[data-testid^="contrast-pill-"]');
      const materialPills = page.locator('[data-testid^="material-contrast-pill-"]');
      expect(await opaquePills.count()).toBeGreaterThanOrEqual(12);
      expect(await materialPills.count()).toBeGreaterThanOrEqual(9);
      await expect(opaquePills.filter({ hasText: "FAIL" })).toHaveCount(0);
      await expect(materialPills.filter({ hasText: "FAIL" })).toHaveCount(0);
    }
    await page.getByTestId("ds-scheme-light").click();
  });

  test("Tier 1 & 2: Explorer shared component states, accessibility demos, and zero horizontal overflow across tabs (390x844 & 1440x900)", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(page, "/admin/design-system");

    // Interactive shared components check
    await page.getByTestId("ds-tab-components").click();
    await expect(page.getByTestId("ds-panel-components")).toBeVisible();

    await page.getByRole("button", { name: "Open ModalDialog" }).click();
    try {
      await expect(page.getByTestId("ds-preview-modal")).toBeVisible();
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("ds-preview-modal")).toBeHidden();
    }

    await expect(page.getByTestId("ds-status-badge-showcase")).toBeVisible();
    await expect(page.getByTestId("ds-full-page-navigation-showcase")).toBeVisible();

    await page.getByTestId("ds-open-confirm-dialog-btn").click();
    try {
      await expect(page.getByTestId("ds-preview-confirm-dialog")).toBeVisible();
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("ds-preview-confirm-dialog")).toBeHidden();
    }

    await page.getByTestId("ds-mist-popover-trigger").click();
    try {
      await expect(page.getByTestId("ds-mist-popover")).toBeVisible();
    } finally {
      await page.keyboard.press("Escape").catch(() => undefined);
      await expect(page.getByTestId("ds-mist-popover")).toBeHidden();
    }

    await page.getByTestId("ds-trigger-toast-btn").click();
    await expect(page.getByTestId("erp-toast-info")).toBeVisible();

    // Verify Web-only Patterns & Governance contract (ADR-0023)
    await page.getByTestId("ds-tab-patterns").click();
    await expect(page.getByTestId("ds-web-component-catalog")).toBeVisible();
    const patternsText = await page.getByTestId("ds-panel-patterns").innerText();
    expect(patternsText).toContain("Web Component Governance Catalog");
    expect(patternsText).not.toContain("Mobile Implementation");
    expect(patternsText).not.toContain("Flutter σ");

    await page.getByTestId("ds-tab-governance").click();
    await expect(page.getByTestId("ds-platform-boundary-note")).toBeVisible();
    const governanceText = await page.getByTestId("ds-panel-governance").innerText();
    expect(governanceText).toContain("ADR-0023");
    expect(governanceText).toContain("generated/tokens.css");

    // Check every Explorer tab for zero overflow at desktop and mobile viewports
    const tabIds = [
      "ds-tab-foundations",
      "ds-tab-geometry",
      "ds-tab-motion",
      "ds-tab-components",
      "ds-tab-patterns",
      "ds-tab-governance",
    ] as const;

    for (const tabId of tabIds) {
      await page.getByTestId(tabId).click();
      for (const vp of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(vp);
        const overflow = await measureHorizontalOverflow(page);
        expect(
          overflow.overflowPx,
          `Horizontal overflow on /admin/design-system (${tabId}) at ${vp.width}x${vp.height}: ${overflow.culprits.join(", ")}`,
        ).toBe(0);
      }
    }
  });
});
