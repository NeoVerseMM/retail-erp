import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

const API_BASE_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000";

const DEFAULT_PREFERENCES = {
  navigationLayout: "DRAWER",
  themeMode: "LIGHT",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  sidebarCollapsed: false,
} as const;

async function resetManagerPreferences(apiRequest: APIRequestContext): Promise<void> {
  const loginRes = await apiRequest.post(`${API_BASE_URL}/api/v1/auth/staff/login`, {
    data: {
      domainCode: "DUWUNSTAR",
      email: "manager@duwun-star.local",
      password: process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!",
      surface: "staff",
    },
  });
  expect(loginRes.ok()).toBe(true);
  const body = (await loginRes.json()) as { accessToken: string };

  const patchRes = await apiRequest.patch(`${API_BASE_URL}/api/v1/users/me/preferences`, {
    headers: {
      Authorization: `Bearer ${body.accessToken}`,
    },
    data: DEFAULT_PREFERENCES,
  });
  expect(patchRes.ok()).toBe(true);
}

async function signInAsManager(page: Page): Promise<void> {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
  await page.getByLabel("Domain code").fill("DUWUNSTAR");
  await page.getByLabel("Work email").fill("manager@duwun-star.local");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin");
  await expect(page.getByRole("heading", { name: "Shop Overview", level: 1 })).toBeVisible();
}

async function readEffectiveBackdropFilter(page: Page, testId: string): Promise<string[]> {
  return page.getByTestId(testId).evaluate((element) => {
    const main = getComputedStyle(element).backdropFilter;
    const before = getComputedStyle(element, "::before").backdropFilter;
    return [main || "none", before || "none"];
  });
}

async function countVisibleBlurLayers(page: Page): Promise<number> {
  return page.evaluate(() => {
    const seen = new Set<Element>();
    for (const el of document.querySelectorAll("*")) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        continue;
      }
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        continue;
      }
      const before = getComputedStyle(el, "::before");
      const hasMainBlur = Boolean(style.backdropFilter && style.backdropFilter !== "none");
      const hasBeforeBlur =
        before.content !== "none" &&
        Boolean(before.backdropFilter && before.backdropFilter !== "none");
      if (hasMainBlur || hasBeforeBlur) {
        seen.add(el);
      }
    }
    return seen.size;
  });
}

async function assertOperationalSurfacesOpaque(page: Page): Promise<void> {
  const blurredDataCount = await page.evaluate(() => {
    const targets = document.querySelectorAll(
      ".erp-surface-card, .responsive-table, input, select, textarea, main .grid button",
    );
    let failures = 0;
    for (const node of targets) {
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        continue;
      }
      const cs = getComputedStyle(node);
      const before = getComputedStyle(node, "::before");
      if (
        (cs.backdropFilter && cs.backdropFilter !== "none") ||
        (before.content !== "none" && before.backdropFilter && before.backdropFilter !== "none")
      ) {
        failures += 1;
      }
    }
    return failures;
  });
  expect(blurredDataCount).toBe(0);
}

test("Liquid Mist v3.5.0 Web Design System Explorer, Typography, Responsive Tiers, Accessibility Fallbacks, Material Audit & Scoped Blur Budget", async ({
  page,
  request: apiRequest,
}) => {
  test.setTimeout(90_000);

  await resetManagerPreferences(apiRequest);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAsManager(page);

  await page.goto("/admin/design-system");
  await expect(page.getByTestId("design-system-page")).toBeVisible();
  await expect(page.getByText("v3.5.0 · WCAG AA")).toBeVisible();

  await expect(page.locator('[data-testid^="foundation-swatch-"]')).toHaveCount(5);

  // Verify v3.3 Typography Showcase (all 15 semantic roles, EN/MY comparison, tabular decimal alignment), 5-tier breakpoints, and accessibility specimens
  await expect(page.locator('[data-testid^="ds-type-role-"]')).toHaveCount(15);
  await expect(page.getByTestId("ds-typography-en-my-comparison")).toBeVisible();
  await expect(page.getByTestId("ds-typography-tabular-specimen")).toBeVisible();
  await expect(page.locator('[data-testid^="ds-breakpoint-tier-"]')).toHaveCount(5);
  await expect(page.getByTestId("ds-responsive-live-grid")).toBeVisible();
  await expect(page.getByTestId("ds-accessibility-specimens")).toBeVisible();
  await expect(page.getByTestId("ds-a11y-focus-ring")).toBeVisible();
  await expect(page.getByTestId("ds-a11y-touch-targets")).toBeVisible();
  await expect(page.getByTestId("ds-a11y-myanmar-clearance")).toBeVisible();

  const showcase = page.getByTestId("ds-materials-showcase");
  await expect(showcase).toBeVisible();

  const stage = page.getByTestId("ds-mist-stage");
  await expect(stage).not.toHaveAttribute("data-mist-fallback", /.+/);
  expect(await countVisibleBlurLayers(page)).toBeLessThanOrEqual(2);

  // Verify Reduced Transparency & High Contrast disable backdrop blur completely
  await page.getByTestId("ds-mist-mode-reduced-transparency").click();
  await expect(stage).toHaveAttribute("data-mist-fallback", "reduced-transparency");
  expect(await readEffectiveBackdropFilter(page, "ds-live-mist-sample")).toEqual(["none", "none"]);

  await page.getByTestId("ds-mist-mode-high-contrast").click();
  await expect(stage).toHaveAttribute("data-mist-fallback", "high-contrast");
  expect(await readEffectiveBackdropFilter(page, "ds-live-mist-sample")).toEqual(["none", "none"]);

  // Switch back to Standard Mist and verify Floating/Overlay tiers also respect <= 2 blur budget
  await page.getByTestId("ds-mist-mode-standard").click();
  await expect(stage).not.toHaveAttribute("data-mist-fallback", /.+/);
  await page.getByTestId("ds-mist-tier-floating").click();
  expect(await countVisibleBlurLayers(page)).toBeLessThanOrEqual(2);
  await page.getByTestId("ds-mist-tier-overlay").click();
  expect(await countVisibleBlurLayers(page)).toBeLessThanOrEqual(2);
  await page.getByTestId("ds-mist-tier-chrome").click();

  // Verify global Light/Dark preview toggle switches stage theme and zero FAIL badges appear across contrast audits
  for (const modeButtonTestId of ["ds-scheme-light", "ds-scheme-dark"] as const) {
    const expectedTheme = modeButtonTestId === "ds-scheme-dark" ? "dark" : "light";
    await page.getByTestId(modeButtonTestId).click();
    await expect(page.getByTestId("ds-panel-foundations")).toHaveAttribute(
      "data-theme-preview",
      expectedTheme,
    );
    const opaquePills = page.locator('[data-testid^="contrast-pill-"]');
    const materialPills = page.locator('[data-testid^="material-contrast-pill-"]');
    expect(await opaquePills.count()).toBeGreaterThanOrEqual(12);
    expect(await materialPills.count()).toBeGreaterThanOrEqual(9);
    await expect(opaquePills.filter({ hasText: "FAIL" })).toHaveCount(0);
    await expect(materialPills.filter({ hasText: "FAIL" })).toHaveCount(0);
  }
  await page.getByTestId("ds-scheme-light").click();

  // Probe 2 regression guard: global theme round-trip must clear any prior manual Stage Theme Preview override
  async function setGlobalThemeViaHeaderMenu(mode: "LIGHT" | "DARK"): Promise<void> {
    await page.getByTestId("header-user-menu-trigger").click();
    const popover = page.getByTestId("header-user-menu-popover");
    await expect(popover).toBeVisible();
    await page.getByTestId(`theme-option-${mode}`).click();
    await expect(page.getByTestId(`theme-option-${mode}`)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();
  }

  // Forward round-trip: LIGHT -> manual ds-scheme-dark -> global DARK -> global LIGHT
  await page.getByTestId("ds-scheme-dark").click();
  await expect(page.getByTestId("ds-panel-foundations")).toHaveAttribute(
    "data-theme-preview",
    "dark",
  );
  await setGlobalThemeViaHeaderMenu("DARK");
  await expect(page.getByTestId("ds-panel-foundations")).toHaveAttribute(
    "data-theme-preview",
    "dark",
  );
  await setGlobalThemeViaHeaderMenu("LIGHT");
  await expect(page.getByTestId("ds-panel-foundations")).toHaveAttribute(
    "data-theme-preview",
    "light",
  );
  await expect(page.getByTestId("ds-scheme-light")).toHaveAttribute("aria-pressed", "true");

  // Symmetric reverse: DARK -> manual ds-scheme-light -> global LIGHT -> global DARK -> restore LIGHT
  await setGlobalThemeViaHeaderMenu("DARK");
  await page.getByTestId("ds-scheme-light").click();
  await expect(page.getByTestId("ds-panel-foundations")).toHaveAttribute(
    "data-theme-preview",
    "light",
  );
  await setGlobalThemeViaHeaderMenu("LIGHT");
  await expect(page.getByTestId("ds-panel-foundations")).toHaveAttribute(
    "data-theme-preview",
    "light",
  );
  await setGlobalThemeViaHeaderMenu("DARK");
  await expect(page.getByTestId("ds-panel-foundations")).toHaveAttribute(
    "data-theme-preview",
    "dark",
  );
  await expect(page.getByTestId("ds-scheme-dark")).toHaveAttribute("aria-pressed", "true");
  await setGlobalThemeViaHeaderMenu("LIGHT");

  // Switch to Live Components tab and verify shared primitives, v3.3 states & overlays
  await page.getByTestId("ds-tab-components").click();
  await expect(page.getByTestId("ds-panel-components")).toBeVisible();
  await expect(page.getByTestId("ds-panel-components")).toHaveAttribute(
    "data-theme-preview",
    "light",
  );
  await page.getByTestId("ds-scheme-dark").click();
  await expect(page.getByTestId("ds-panel-components")).toHaveAttribute(
    "data-theme-preview",
    "dark",
  );
  await page.getByTestId("ds-scheme-light").click();

  // SegmentedControl, Tabs, FilterChips, MetricStrip, ResponsiveTableWrapper, TableSkeleton, Input error state
  await page.getByTestId("ds-live-seg-90d").click();
  await expect(page.getByTestId("ds-live-seg-90d")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("ds-live-metric-revenue")).toContainText("90d");

  await page.getByTestId("ds-live-tab-ledger").click();
  await expect(page.getByTestId("ds-live-tab-ledger")).toHaveAttribute("aria-selected", "true");

  await page.getByTestId("ds-live-chip-credit-hold").click();
  await expect(page.getByTestId("ds-live-chip-credit-hold")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByTestId("ds-live-table-mode-scroll").click();
  await expect(page.locator('[data-table-mode="scroll"]').first()).toBeVisible();
  await page.getByTestId("ds-live-table-mode-stack").click();
  await expect(page.locator('[data-table-mode="stack"]').first()).toBeVisible();

  await page.getByTestId("ds-live-skeleton-toggle").click();
  await expect(page.locator(".erp-table-skeleton").first()).toBeVisible();
  await page.getByTestId("ds-live-skeleton-toggle").click();

  await page.getByTestId("ds-preview-input-error-toggle").click();
  await expect(page.getByTestId("ds-preview-sku")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/SKU must match registered catalog pattern/)).toBeVisible();
  await page.getByTestId("ds-preview-input-error-toggle").click();
  await expect(page.getByTestId("ds-preview-sku")).not.toHaveAttribute("aria-invalid", "true");

  const branchSelect = page.getByTestId("ds-preview-branch");
  await branchSelect.selectOption("MDY-01");
  await expect(branchSelect).toHaveValue("MDY-01");

  const lowStockCheckbox = page.getByTestId("ds-preview-low-stock");
  await expect(lowStockCheckbox).toBeChecked();
  await lowStockCheckbox.uncheck();
  await expect(lowStockCheckbox).not.toBeChecked();
  await lowStockCheckbox.check();
  await expect(lowStockCheckbox).toBeChecked();

  const toolbarSearch = page.locator("#ds-toolbar-search");
  await toolbarSearch.fill("DW-CBL");
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(toolbarSearch).toHaveValue("");

  // ModalDialog single bottom Close button & Escape close
  await page.getByRole("button", { name: "Open ModalDialog" }).click();
  const previewModal = page.getByTestId("ds-preview-modal");
  await expect(previewModal).toBeVisible();
  const modalCloseButtons = previewModal.getByRole("button", { name: "Close" });
  await expect(modalCloseButtons).toHaveCount(1);
  await modalCloseButtons.click();
  await expect(previewModal).toBeHidden();

  await page.getByRole("button", { name: "Open ModalDialog" }).click();
  await expect(previewModal).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(previewModal).toBeHidden();

  // StatusBadge showcase & Full-Page Navigation + Confirmation ModalDialog preview
  await expect(page.getByTestId("ds-status-badge-showcase")).toBeVisible();
  await expect(page.getByTestId("ds-status-badge-sizes")).toBeVisible();
  await expect(page.getByTestId("ds-status-badge-bilingual")).toBeVisible();
  await expect(page.getByTestId("ds-status-badge-wrapping")).toBeVisible();

  const fullPageShowcase = page.getByTestId("ds-full-page-navigation-showcase");
  await expect(fullPageShowcase).toBeVisible();
  await expect(fullPageShowcase.getByTestId("page-header-breadcrumbs")).toBeVisible();
  await expect(fullPageShowcase.getByTestId("page-header-back-link")).toBeVisible();
  await page.getByTestId("ds-nav-mode-edit").click();
  await expect(page.getByTestId("ds-nav-mode-edit")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("ds-nav-mode-detail").click();
  await expect(page.getByTestId("ds-nav-mode-detail")).toHaveAttribute("aria-pressed", "true");

  // Confirmation ModalDialog Cancel button & Escape close
  await page.getByTestId("ds-open-confirm-dialog-btn").click();
  const confirmModal = page.getByTestId("ds-preview-confirm-dialog");
  await expect(confirmModal).toBeVisible();
  await confirmModal.getByRole("button", { name: "Cancel" }).click();
  await expect(confirmModal).toBeHidden();

  await page.getByTestId("ds-open-confirm-dialog-btn").click();
  await expect(confirmModal).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirmModal).toBeHidden();

  // Native HTML Mist Popover Escape close
  await page.getByTestId("ds-mist-popover-trigger").click();
  await expect(page.getByTestId("ds-mist-popover")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ds-mist-popover")).toBeHidden();

  // Top-layer Toast notification
  await page.getByTestId("ds-trigger-toast-btn").click();
  await expect(page.getByTestId("erp-toast-info")).toBeVisible();

  // Verify Rounded Geometry tab: 8 canonical tokens, side-by-side Light + Dark stages & <= 2 blur budget
  await page.getByTestId("ds-tab-geometry").click();
  await expect(page.getByTestId("ds-panel-geometry")).toBeVisible();
  await expect(page.getByTestId("ds-geometry-showcase")).toBeVisible();
  await expect(page.locator('[data-testid^="ds-radius-token-"]')).toHaveCount(8);

  const lightStage = page.getByTestId("ds-geometry-light-stage");
  const darkStage = page.getByTestId("ds-geometry-dark-stage");
  await expect(lightStage).toBeVisible();
  await expect(darkStage).toBeVisible();
  await expect(lightStage).toHaveAttribute("data-theme-preview", "light");
  await expect(darkStage).toHaveAttribute("data-theme-preview", "dark");

  // Enforce <= 2 active blur regions when toggling active Mist preview between Light and Dark stages
  expect(await countVisibleBlurLayers(page)).toBeLessThanOrEqual(2);
  await page.getByTestId("ds-geometry-mist-dark").click();
  expect(await countVisibleBlurLayers(page)).toBeLessThanOrEqual(2);
  await page.getByTestId("ds-geometry-mist-light").click();
  expect(await countVisibleBlurLayers(page)).toBeLessThanOrEqual(2);

  // Step 2.5 Fix #2: Light & Dark stage mist header buttons remain aligned on one line at 1440x900
  const lightBtnBox = await page.getByTestId("ds-geom-light-activate-mist").boundingBox();
  const darkBtnBox = await page.getByTestId("ds-geom-dark-activate-mist").boundingBox();
  expect(lightBtnBox).not.toBeNull();
  expect(darkBtnBox).not.toBeNull();
  expect(Math.abs(darkBtnBox!.y - lightBtnBox!.y)).toBeLessThanOrEqual(8);
  expect(lightBtnBox!.height).toBeLessThanOrEqual(36);
  expect(darkBtnBox!.height).toBeLessThanOrEqual(36);

  for (const scheme of ["light", "dark"] as const) {
    const p = `ds-geom-${scheme}`;
    const btnRadius = await page
      .getByTestId(`${p}-btn-primary`)
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).borderTopLeftRadius));
    expect(btnRadius).toBeGreaterThanOrEqual(999);

    const searchRadius = await page
      .getByTestId(`${p}-search`)
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).borderTopLeftRadius));
    expect(searchRadius).toBeGreaterThanOrEqual(999);

    const inputRadius = await page
      .getByTestId(`${p}-input`)
      .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
    expect(inputRadius).toBe("10px");

    const selectMetrics = await page.getByTestId(`${p}-select`).evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        paddingRight: Number.parseFloat(cs.paddingRight),
        backgroundImage: cs.backgroundImage,
      };
    });
    expect(selectMetrics.paddingRight).toBeGreaterThanOrEqual(38);
    expect(selectMetrics.backgroundImage).toBe("none");

    const textareaRadius = await page
      .getByTestId(`${p}-textarea`)
      .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
    expect(textareaRadius).toBe("14px");

    const checkboxRadius = await page
      .getByTestId(`${p}-checkbox`)
      .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
    expect(checkboxRadius).toBe("6px");

    const cardRadius = await page
      .getByTestId(`${p}-product-card`)
      .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
    expect(cardRadius).toBe("18px");

    const dialogRadius = await page
      .getByTestId(`${p}-dialog`)
      .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
    expect(dialogRadius).toBe("24px");

    const sheetRadii = await page.getByTestId(`${p}-sheet`).evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        topLeft: cs.borderTopLeftRadius,
        topRight: cs.borderTopRightRadius,
        bottomLeft: cs.borderBottomLeftRadius,
      };
    });
    expect(sheetRadii.topLeft).toBe("28px");
    expect(sheetRadii.topRight).toBe("28px");
    expect(sheetRadii.bottomLeft).toBe("0px");

    const navRadius = await page
      .getByTestId(`${p}-floating-nav`)
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).borderTopLeftRadius));
    expect(navRadius).toBeGreaterThanOrEqual(999);
  }

  await page
    .getByTestId("ds-geometry-light-stage")
    .getByRole("button", { name: "Open Live Dialog" })
    .click();
  await expect(page.getByTestId("ds-preview-modal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ds-preview-modal")).toBeHidden();

  // Verify Web-only Component Governance Catalog & ADR-0023 Platform Boundary (zero Flutter/Dart token drift)
  await page.getByTestId("ds-tab-patterns").click();
  await expect(page.getByTestId("ds-web-component-catalog")).toBeVisible();
  const patternsText = await page.getByTestId("ds-panel-patterns").innerText();
  expect(patternsText).toContain("Web Component Governance Catalog");
  expect(patternsText).toContain("Purpose & A11y Requirements");
  expect(patternsText).not.toContain("Mobile Implementation");

  await page.getByTestId("ds-tab-governance").click();
  await expect(page.getByTestId("ds-platform-boundary-note")).toBeVisible();
  const governanceText = await page.getByTestId("ds-panel-governance").innerText();
  expect(governanceText).toContain("ADR-0023");
  expect(governanceText).toContain("generated/tokens.css");
  expect(governanceText).not.toContain("flutter analyze");

  // Zero tab clipping & zero horizontal overflow at 1440x900, 768x1024, and 390x844 across all 6 tabs
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await expect(page.getByText("v3.5.0 · WCAG AA")).toBeVisible();

    const tabOverflow = await page.getByTestId("design-system-tablist").evaluate((tablist) => {
      const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]'));
      return tabs.some((tab) => {
        const rect = tab.getBoundingClientRect();
        return (
          rect.left < 0 ||
          rect.right > window.innerWidth + 1 ||
          tab.scrollWidth > tab.clientWidth + 1
        );
      });
    });
    expect(tabOverflow, `Tablist clipping at ${vp.width}x${vp.height}`).toBe(false);

    for (const tabTestId of [
      "ds-tab-foundations",
      "ds-tab-geometry",
      "ds-tab-motion",
      "ds-tab-components",
      "ds-tab-patterns",
      "ds-tab-governance",
    ] as const) {
      await page.getByTestId(tabTestId).click();
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      );
      expect(
        hasOverflow,
        `Horizontal overflow on /admin/design-system (${tabTestId}) at ${vp.width}x${vp.height}`,
      ).toBe(false);
    }
  }

  // Enforce Scoped Material Contract caps & non-zero button/input geometry on /admin and /admin/pos
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of ["/admin", "/admin/pos"] as const) {
    await page.goto(route);
    const headerBox = await page.locator("header").first().boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThanOrEqual(72);
    expect(await countVisibleBlurLayers(page), `Active blur cap on ${route}`).toBeLessThanOrEqual(
      2,
    );
    await assertOperationalSurfacesOpaque(page);
    const squareControlCount = await page.evaluate(() => {
      let count = 0;
      for (const el of document.querySelectorAll(
        "main button, main input, main select, main textarea",
      )) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const r = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius);
        if (r === 0) count += 1;
      }
      return count;
    });
    expect(squareControlCount, `Unexpected 0px square controls on ${route}`).toBe(0);
  }
});
