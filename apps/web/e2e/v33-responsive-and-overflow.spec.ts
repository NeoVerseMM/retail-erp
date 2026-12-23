import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import {
  ADMIN_ROUTES,
  COUNTER_ROUTES,
  ensureReadonlyLightEnPreferences,
  loginAsAdminUi,
  FIVE_TIER_VIEWPORTS,
  measureHorizontalOverflow,
  navigateAdminRoute,
  PUBLIC_ROUTES,
  switchAdminPreferencesUi,
  V33_ACCOUNTS,
  waitForRouteSettled,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

test.describe("Liquid Mist v3.3 — Tier 1 & 2: 5-Tier Breakpoints, PageHeader/Badge Visibility & All 24-Route Overflow", () => {
  let adminContext: BrowserContext;
  let adminPage: Page;
  let apiRequest: APIRequestContext;

  test.beforeAll(async ({ browser, playwright }) => {
    apiRequest = await playwright.request.newContext();
    adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    adminPage = await adminContext.newPage();
    await loginAsAdminUi(adminPage, V33_ACCOUNTS.readonlyManager);
    await ensureReadonlyLightEnPreferences(adminPage, apiRequest, V33_ACCOUNTS.readonlyManager);
  });

  test.afterAll(async () => {
    await adminContext?.close();
    await apiRequest?.dispose();
  });

  test("Tier 1: 5-tier breakpoints (<640, 640-767, 768-1023, 1024-1439, 1440+) adapt shell navigation & keep header overlap-free", async () => {
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(adminPage, "/admin");

    for (const vp of FIVE_TIER_VIEWPORTS) {
      await adminPage.setViewportSize({ width: vp.width, height: vp.height });
      await expect(adminPage.getByTestId("header-page-title")).toBeVisible();

      if (vp.width < 1024) {
        await expect(
          adminPage.getByTestId("mobile-nav-trigger"),
          `Expected mobile nav trigger visible at ${vp.tier} (${vp.width}x${vp.height})`,
        ).toBeVisible();
        await expect(adminPage.getByTestId("erp-drawer-sidebar")).not.toBeVisible();
      } else {
        await expect(
          adminPage.getByTestId("erp-drawer-sidebar"),
          `Expected desktop drawer sidebar visible at ${vp.tier} (${vp.width}x${vp.height})`,
        ).toBeVisible();
        await expect(adminPage.getByTestId("mobile-nav-trigger")).not.toBeVisible();
      }

      const headerBox = await adminPage.locator("header").first().boundingBox();
      const leftBox = await adminPage.getByTestId("header-left-cluster").boundingBox();
      const rightBox = await adminPage.getByTestId("header-right-cluster").boundingBox();

      expect(headerBox).not.toBeNull();
      expect(leftBox).not.toBeNull();
      expect(rightBox).not.toBeNull();
      expect(headerBox!.height).toBeLessThanOrEqual(72);
      expect(
        leftBox!.x + leftBox!.width,
        `Header left/right overlap at ${vp.tier} (${vp.width}x${vp.height})`,
      ).toBeLessThanOrEqual(rightBox!.x + 1);

      const overflow = await measureHorizontalOverflow(adminPage);
      expect(
        overflow.overflowPx,
        `Horizontal overflow at ${vp.tier} (${vp.width}x${vp.height}) on /admin: ${overflow.culprits.join(", ")}`,
      ).toBe(0);
    }
  });

  test("Tier 1: PageHeader renders subtitle/eyebrow and badge remains visible at BOTH <1280px and >=1280px", async () => {
    const badgeViewports = [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ] as const;

    const readHeaderRegionsText = async () =>
      adminPage.evaluate(() => {
        const els = document.querySelectorAll(
          'header, [data-testid="page-header-subbar"], [data-testid="page-header"]',
        );
        return Array.from(els)
          .map((el) => (el as HTMLElement).innerText ?? "")
          .join("\n");
      });

    // Check /admin/design-system (renders eyebrow, title, subtitle, and version badge)
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(adminPage, "/admin/design-system");

    for (const vp of badgeViewports) {
      await adminPage.setViewportSize({ width: vp.width, height: vp.height });

      const badge = adminPage.locator("text=/v3\\.[0-9]+\\.[0-9]+\\s*·\\s*WCAG AA/").first();
      await expect(
        badge,
        `PageHeader badge hidden on /admin/design-system at ${vp.width}x${vp.height}`,
      ).toBeVisible();

      const badgeBox = await badge.boundingBox();
      expect(
        badgeBox,
        `PageHeader badge missing bounding box at ${vp.width}x${vp.height}`,
      ).not.toBeNull();
      expect(badgeBox!.width).toBeGreaterThan(0);
      expect(badgeBox!.height).toBeGreaterThan(0);

      // Assert directly on PageHeader/header region (never falling back to <main> body copy)
      const dsHeaderText = await readHeaderRegionsText();
      expect(
        dsHeaderText,
        `PageHeader on /admin/design-system must render pages.designSystem.subtitle at ${vp.width}x${vp.height}`,
      ).toContain(
        "Web Liquid Mist foundations, design tokens, accessible components, and UI governance for the Staff Admin ERP.",
      );
    }

    // Check /admin (renders title, subtitle with tenant slug, and currency badge)
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(adminPage, "/admin");

    for (const vp of badgeViewports) {
      await adminPage.setViewportSize({ width: vp.width, height: vp.height });
      const currencyBadge = adminPage.locator("text=/MMK.*decimals/i").first();
      await expect(
        currencyBadge,
        `Dashboard PageHeader badge hidden at ${vp.width}x${vp.height}`,
      ).toBeVisible();

      const dashHeaderText = await readHeaderRegionsText();
      expect(
        dashHeaderText,
        `Dashboard PageHeader must render tenant shop title at ${vp.width}x${vp.height}`,
      ).toMatch(/Duwun Star/i);
    }
  });

  test("Tier 2: Zero horizontal overflow across all 2 public routes & 1 counter route (360x800, 390x844, 412x924, 768x1024, 1440x900)", async ({
    browser,
  }) => {
    const publicContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const publicPage = await publicContext.newPage();
    const pageErrors: string[] = [];
    publicPage.on("pageerror", (err) => pageErrors.push(err.message));

    const viewports = [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 412, height: 924 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ] as const;

    try {
      for (const route of [...PUBLIC_ROUTES, ...COUNTER_ROUTES]) {
        for (const vp of viewports) {
          await publicPage.setViewportSize({ width: vp.width, height: vp.height });
          await publicPage.goto(route);
          await waitForRouteSettled(publicPage);

          await expect(
            publicPage.locator("h1").first(),
            `Primary h1 not visible on ${route} at ${vp.width}x${vp.height}`,
          ).toBeVisible();

          const overflow = await measureHorizontalOverflow(publicPage);
          expect(
            overflow.overflowPx,
            `Horizontal overflow on ${route} at ${vp.width}x${vp.height}: ${overflow.culprits.join(", ")}`,
          ).toBe(0);
        }
      }
      expect(
        pageErrors,
        `Uncaught runtime errors on public/counter routes: ${pageErrors.join("; ")}`,
      ).toEqual([]);
    } finally {
      await publicContext.close();
    }
  });

  test("Tier 2: Zero horizontal overflow across all 19 authenticated /admin* routes (390x844, 768x1024, 1440x900)", async () => {
    test.setTimeout(180_000);

    const pageErrors: string[] = [];
    adminPage.on("pageerror", (err) => pageErrors.push(`${adminPage.url()}: ${err.message}`));

    const viewports = [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ] as const;

    for (const route of ADMIN_ROUTES) {
      await adminPage.setViewportSize({ width: 1440, height: 900 });
      await navigateAdminRoute(adminPage, route);

      for (const vp of viewports) {
        await adminPage.setViewportSize({ width: vp.width, height: vp.height });
        await expect(
          adminPage.getByTestId("header-page-title"),
          `Header title missing on ${route} at ${vp.width}x${vp.height}`,
        ).toBeVisible();

        const overflow = await measureHorizontalOverflow(adminPage);
        expect(
          overflow.overflowPx,
          `Horizontal overflow on ${route} at ${vp.width}x${vp.height}: ${overflow.culprits.join(", ")}`,
        ).toBe(0);
      }
    }

    expect(
      pageErrors,
      `Uncaught runtime errors across /admin* routes: ${pageErrors.join("; ")}`,
    ).toEqual([]);
  });

  test("Tier 2: Mobile navigation drawer opens, navigates cleanly, and closes at 390x844", async () => {
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await navigateAdminRoute(adminPage, "/admin");

    await adminPage.getByTestId("mobile-nav-trigger").click();
    const drawer = adminPage.getByTestId("mobile-nav-drawer");
    await expect(drawer).toHaveAttribute("open", "");
    await expect(drawer).toBeVisible();

    await drawer.locator('a[href="/admin/inventory"]').click();
    await adminPage.waitForURL("**/admin/inventory");
    await waitForRouteSettled(adminPage);
    await expect(drawer).not.toHaveAttribute("open", "");

    const overflow = await measureHorizontalOverflow(adminPage);
    expect(overflow.overflowPx).toBe(0);
  });

  test("Tier 2: .erp-tablist wraps cleanly without horizontal clipping on catalog, imports, reports, payments, expenses, and users", async () => {
    const tablistRoutes = [
      "/admin/catalog",
      "/admin/imports",
      "/admin/reports",
      "/admin/payments",
      "/admin/expenses",
      "/admin/users",
    ] as const;
    const viewports = [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
    ] as const;

    for (const route of tablistRoutes) {
      await adminPage.setViewportSize({ width: 1440, height: 900 });
      await navigateAdminRoute(adminPage, route);
      await expect(
        adminPage.locator('.erp-tablist, [role="tablist"]').first(),
        `Expected tablist on ${route}`,
      ).toBeVisible({ timeout: 15_000 });

      for (const vp of viewports) {
        await adminPage.setViewportSize(vp);
        const tablistAudit = await adminPage.evaluate(() => {
          const lists = Array.from(
            document.querySelectorAll<HTMLElement>('.erp-tablist, [role="tablist"]'),
          ).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          return lists.map((el) => ({
            ariaLabel: el.getAttribute("aria-label") ?? "",
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          }));
        });

        expect(tablistAudit.length, `Expected tablist on ${route}`).toBeGreaterThanOrEqual(1);
        for (const list of tablistAudit) {
          expect(
            list.scrollWidth,
            `.erp-tablist (${list.ariaLabel}) clipped on ${route} at ${vp.width}x${vp.height}: ${list.scrollWidth} vs ${list.clientWidth}`,
          ).toBeLessThanOrEqual(list.clientWidth + 2);
        }
      }
    }
  });

  test("Tier 2: Myanmar header-page-title wraps at 390x844 and never clips vertically across >=640px (VIS-06)", async () => {
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await navigateAdminRoute(adminPage, "/admin");
    await switchAdminPreferencesUi(adminPage, { locale: "MY" });

    const myanmarHeaderViewports = [
      { width: 390, height: 844 },
      { width: 640, height: 900 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ] as const;

    try {
      for (const route of [
        "/admin",
        "/admin/inventory",
        "/admin/customers",
        "/admin/users",
        "/admin/reports",
      ] as const) {
        await adminPage.setViewportSize({ width: 1440, height: 900 });
        await navigateAdminRoute(adminPage, route);

        for (const vp of myanmarHeaderViewports) {
          await adminPage.setViewportSize(vp);
          const titleEl = adminPage.getByTestId("header-page-title");
          await expect(titleEl).toBeVisible();
          const headerBox = await adminPage.locator("header").first().boundingBox();
          expect(headerBox).not.toBeNull();
          expect(
            headerBox!.height,
            `Header height exceeded 72px on ${route} MY ${vp.width}x${vp.height}`,
          ).toBeLessThanOrEqual(72);

          const titleMetrics = await titleEl.evaluate((el) => {
            const cs = getComputedStyle(el);
            return {
              text: (el.textContent ?? "").trim(),
              scrollWidth: el.scrollWidth,
              clientWidth: el.clientWidth,
              scrollHeight: el.scrollHeight,
              clientHeight: el.clientHeight,
              whiteSpace: cs.whiteSpace,
              textOverflow: cs.textOverflow,
            };
          });

          if (vp.width < 640) {
            expect(
              titleMetrics.scrollWidth,
              `header-page-title truncated horizontally on ${route} MY ${vp.width}x${vp.height} ("${titleMetrics.text}")`,
            ).toBeLessThanOrEqual(titleMetrics.clientWidth + 1);
            expect(titleMetrics.whiteSpace).not.toBe("nowrap");
          }

          expect(
            titleMetrics.scrollHeight,
            `header-page-title clipped vertically on ${route} MY ${vp.width}x${vp.height} ("${titleMetrics.text}": ${titleMetrics.scrollHeight} vs ${titleMetrics.clientHeight})`,
          ).toBeLessThanOrEqual(titleMetrics.clientHeight + 2);

          const overflow = await measureHorizontalOverflow(adminPage);
          expect(
            overflow.overflowPx,
            `Horizontal overflow on ${route} MY ${vp.width}x${vp.height}: ${overflow.culprits.join(", ")}`,
          ).toBe(0);
        }
      }
    } finally {
      await adminPage.setViewportSize({ width: 1440, height: 900 });
      await switchAdminPreferencesUi(adminPage, { locale: "EN" }).catch(async () =>
        ensureReadonlyLightEnPreferences(adminPage, apiRequest, V33_ACCOUNTS.readonlyManager),
      );
    }
  });

  test("Tier 3: Zero crushed text columns, single-line POS mobile checkout pill, and viewport-fit buttons across 360x800 & Pixel 9 412x924 (EN & MY)", async () => {
    test.setTimeout(180_000);

    const mobileViewports = [
      { label: "compact-360", width: 360, height: 800 },
      { label: "pixel9-412", width: 412, height: 924 },
    ] as const;

    // 1. Audit all 19 /admin* routes + Design System Live Components tab for crushed alerts/banners or overflowing buttons at 412x924 & 360x800
    for (const route of ADMIN_ROUTES) {
      await adminPage.setViewportSize({ width: 1440, height: 900 });
      await navigateAdminRoute(adminPage, route);
      if (route === "/admin/design-system") {
        await adminPage.getByTestId("ds-tab-components").click();
      }

      for (const vp of mobileViewports) {
        await adminPage.setViewportSize({ width: vp.width, height: vp.height });

        const overflow = await measureHorizontalOverflow(adminPage);
        expect(
          overflow.overflowPx,
          `Horizontal overflow on ${route} at ${vp.label}: ${overflow.culprits.join(", ")}`,
        ).toBe(0);

        const squishIssues = await adminPage.evaluate((vw) => {
          const issues: string[] = [];

          // Check every visible Alert & ExceptionBanner text block is never crushed into a narrow vertical column
          for (const alertEl of document.querySelectorAll<HTMLElement>(".erp-alert")) {
            const rect = alertEl.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            if (rect.right > vw + 1 || rect.left < -1) {
              issues.push(
                `alert out of viewport (${Math.round(rect.left)}..${Math.round(rect.right)})`,
              );
            }
            for (const textEl of alertEl.querySelectorAll<HTMLElement>(
              'h3, h4, p, div[class*="erp-type-"]',
            )) {
              if (textEl.closest("button, a")) continue;
              const tr = textEl.getBoundingClientRect();
              const txt = (textEl.textContent ?? "").trim();
              if (tr.width > 0 && txt.length >= 20 && tr.width < 170) {
                issues.push(
                  `crushed alert text (${Math.round(tr.width)}px wide x ${Math.round(tr.height)}px tall): "${txt.slice(0, 36)}"`,
                );
              }
            }
          }

          // Check every visible non-carousel button stays inside viewport bounds
          const hasHorizontalScrollAncestor = (node: HTMLElement): boolean => {
            let cur: HTMLElement | null = node.parentElement;
            while (cur && cur !== document.body) {
              const ox = getComputedStyle(cur).overflowX;
              if (ox === "auto" || ox === "scroll") {
                const cr = cur.getBoundingClientRect();
                return cr.left >= -1.5 && cr.right <= vw + 1.5;
              }
              cur = cur.parentElement;
            }
            return false;
          };

          for (const btn of document.querySelectorAll<HTMLElement>("main button")) {
            const br = btn.getBoundingClientRect();
            if (br.width === 0 || br.height === 0) continue;
            if (hasHorizontalScrollAncestor(btn)) continue;
            if (br.right > vw + 1.5 || br.left < -1.5) {
              const label = (btn.textContent ?? "").trim().slice(0, 28);
              issues.push(
                `button exceeds viewport (${Math.round(br.left)}..${Math.round(br.right)} vs ${vw}): "${label}"`,
              );
            }
          }

          return issues;
        }, vp.width);

        expect(
          squishIssues,
          `Responsive squish/bounds issues on ${route} at ${vp.label}: ${squishIssues.join("; ")}`,
        ).toEqual([]);
      }
    }

    // 2. Specifically audit POS mobile floating checkout pill & drawer-closed alert at 360x800 & Pixel 9 412x924 in both EN and MY
    try {
      for (const locale of ["EN", "MY"] as const) {
        await adminPage.setViewportSize({ width: 1440, height: 900 });
        await switchAdminPreferencesUi(adminPage, { locale });
        await navigateAdminRoute(adminPage, "/admin/pos");

        for (const vp of mobileViewports) {
          await adminPage.setViewportSize({ width: vp.width, height: vp.height });
          const pill = adminPage.getByTestId("pos-mobile-checkout-pill");
          await expect(pill, `POS checkout pill missing at ${vp.label} (${locale})`).toBeVisible();

          const pillMetrics = await pill.evaluate((el, vw) => {
            const pillRect = el.getBoundingClientRect();
            const leafSpans = Array.from(el.querySelectorAll<HTMLElement>("span")).filter(
              (s) => s.children.length === 0 && (s.textContent ?? "").trim().length > 0,
            );
            const wrappedSpans = leafSpans
              .map((s) => {
                const cs = getComputedStyle(s);
                const lh = Number.parseFloat(cs.lineHeight) || 20;
                const padAndBorderY =
                  (Number.parseFloat(cs.paddingTop) || 0) +
                  (Number.parseFloat(cs.paddingBottom) || 0) +
                  (Number.parseFloat(cs.borderTopWidth) || 0) +
                  (Number.parseFloat(cs.borderBottomWidth) || 0);
                const sr = s.getBoundingClientRect();
                const contentHeight = Math.max(0, sr.height - padAndBorderY);
                return {
                  text: (s.textContent ?? "").trim(),
                  contentHeight: Math.round(contentHeight * 10) / 10,
                  lineHeight: lh,
                  multiline: contentHeight > lh * 1.45,
                };
              })
              .filter((x) => x.multiline);

            return {
              withinViewport: pillRect.left >= -1 && pillRect.right <= vw + 1,
              pillHeight: Math.round(pillRect.height),
              wrappedSpans,
            };
          }, vp.width);

          expect(pillMetrics.withinViewport).toBe(true);
          expect(
            pillMetrics.wrappedSpans,
            `POS mobile checkout pill wrapped onto multiple lines at ${vp.label} (${locale}): ${JSON.stringify(pillMetrics.wrappedSpans)}`,
          ).toEqual([]);
          expect(pillMetrics.pillHeight).toBeLessThanOrEqual(76);
        }
      }
    } finally {
      await adminPage.setViewportSize({ width: 1440, height: 900 });
      await switchAdminPreferencesUi(adminPage, { locale: "EN" }).catch(async () =>
        ensureReadonlyLightEnPreferences(adminPage, apiRequest, V33_ACCOUNTS.readonlyManager),
      );
    }
  });
});
