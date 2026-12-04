import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { loginStaffApi, resolveApiBaseUrl } from "./helpers/pos-drawer-helper";
import {
  loginAsAdminUi,
  navigateAdminRoute,
  resetUserPreferencesApi,
  switchAdminPreferencesUi,
  V33_ACCOUNTS,
  waitForRouteSettled,
} from "./v33/helpers";

test.describe.configure({ mode: "default" });

const RAW_ENUM_LEAK_PATTERN =
  /\b(?:LOW_STOCK|FINALIZED|LIVE_SALE|BANK_TRANSFER|VOIDED|DRAFT|OUT_OF_STOCK|IN_STOCK|PARTIALLY_RECEIVED|PENDING_APPROVAL|EARN_ON_PAID|COMMITTED|PURCHASE_RETURN|SALES_RETURN_INVOICE|HISTORICAL_MANUAL|HISTORICAL_IMPORT|PAYMENT_ALLOCATION|PAYMENT_REVERSAL|MANUAL_ADJUSTMENT|EXPIRY_SWEEP)\b/;

interface BadgeAuditResult {
  readonly count: number;
  readonly tonesSeen: string[];
  readonly sizesSeen: string[];
  readonly geometryViolations: string[];
  readonly iconViolations: string[];
  readonly rawEnumLeaks: string[];
  readonly clippingViolations: string[];
  readonly contrastViolations: string[];
}

async function auditStatusBadgesOnPage(
  page: Page,
  scopeSelector = "main",
): Promise<BadgeAuditResult> {
  return page.evaluate(
    ({ selector, rawEnumSource }) => {
      const rawEnumRegex = new RegExp(rawEnumSource);

      type Rgba = { r: number; g: number; b: number; a: number };

      function parseCssColor(value: string): Rgba | null {
        const trimmed = value.trim();
        if (!trimmed || trimmed === "transparent") {
          return { r: 0, g: 0, b: 0, a: 0 };
        }
        const rgbMatch = trimmed.match(
          /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+%?))?\s*\)$/i,
        );
        if (rgbMatch) {
          const rawAlpha = rgbMatch[4];
          const a =
            rawAlpha === undefined
              ? 1
              : rawAlpha.endsWith("%")
                ? Number.parseFloat(rawAlpha) / 100
                : Number.parseFloat(rawAlpha);
          return {
            r: Number.parseFloat(rgbMatch[1] ?? "0"),
            g: Number.parseFloat(rgbMatch[2] ?? "0"),
            b: Number.parseFloat(rgbMatch[3] ?? "0"),
            a: Number.isFinite(a) ? a : 1,
          };
        }
        // Fallback: resolve via canvas 2D context for modern color spaces (oklab/oklch/color-mix)
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          return null;
        }
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = trimmed;
        ctx.fillRect(0, 0, 1, 1);
        const pixel = ctx.getImageData(0, 0, 1, 1).data;
        return {
          r: pixel[0] ?? 0,
          g: pixel[1] ?? 0,
          b: pixel[2] ?? 0,
          a: (pixel[3] ?? 255) / 255,
        };
      }

      function compositeOver(fg: Rgba, bg: Rgba): Rgba {
        const outA = fg.a + bg.a * (1 - fg.a);
        if (outA <= 0) {
          return { r: 255, g: 255, b: 255, a: 1 };
        }
        return {
          r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / outA,
          g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / outA,
          b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / outA,
          a: outA,
        };
      }

      function relativeLuminance(c: Rgba): number {
        const channels = [c.r, c.g, c.b].map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
      }

      function contrastRatio(fg: Rgba, bg: Rgba): number {
        const l1 = relativeLuminance(fg);
        const l2 = relativeLuminance(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }

      function resolveEffectiveBackground(el: Element): Rgba {
        const layers: Rgba[] = [];
        let cur: Element | null = el;
        while (cur) {
          const parsed = parseCssColor(getComputedStyle(cur).backgroundColor);
          if (parsed && parsed.a > 0) {
            layers.unshift(parsed);
            if (parsed.a >= 0.999) {
              break;
            }
          }
          cur = cur.parentElement;
        }
        let acc: Rgba = { r: 255, g: 255, b: 255, a: 1 };
        for (const layer of layers) {
          acc = compositeOver(layer, acc);
        }
        return acc;
      }

      const root = document.querySelector(selector) ?? document.body;
      const badges = Array.from(root.querySelectorAll<HTMLElement>(".erp-status-badge")).filter(
        (el) => {
          const rect = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            cs.display !== "none" &&
            cs.visibility !== "hidden" &&
            !el.closest("dialog:not([open])")
          );
        },
      );

      const tonesSeen = new Set<string>();
      const sizesSeen = new Set<string>();
      const geometryViolations: string[] = [];
      const iconViolations: string[] = [];
      const rawEnumLeaks: string[] = [];
      const clippingViolations: string[] = [];
      const contrastViolations: string[] = [];

      for (const badge of badges) {
        const cs = getComputedStyle(badge);
        const text = (badge.textContent ?? "").trim();
        const tone = badge.dataset["statusTone"] ?? "";
        const size = badge.dataset["statusSize"] ?? "";
        if (tone) tonesSeen.add(tone);
        if (size) sizesSeen.add(size);

        if (
          !badge.classList.contains("inline-flex") ||
          (cs.display !== "inline-flex" && cs.display !== "flex")
        ) {
          geometryViolations.push(`display=${cs.display} ("${text}")`);
        }
        if (cs.alignItems !== "center") {
          geometryViolations.push(`alignItems=${cs.alignItems} ("${text}")`);
        }
        const colGap = Number.parseFloat(cs.columnGap);
        if (!Number.isFinite(colGap) || Math.abs(colGap - 6) > 0.5) {
          geometryViolations.push(`columnGap=${cs.columnGap} ("${text}")`);
        }
        const borderWidth = Number.parseFloat(cs.borderTopWidth);
        const borderColor = parseCssColor(cs.borderTopColor);
        if (
          !Number.isFinite(borderWidth) ||
          Math.abs(borderWidth - 1) > 0.5 ||
          cs.borderTopStyle !== "solid" ||
          !borderColor ||
          borderColor.a <= 0.01
        ) {
          geometryViolations.push(
            `border=${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor} ("${text}")`,
          );
        }
        if (cs.boxShadow !== "none") {
          geometryViolations.push(`boxShadow=${cs.boxShadow} ("${text}")`);
        }
        if (cs.backgroundImage !== "none") {
          geometryViolations.push(`backgroundImage=${cs.backgroundImage} ("${text}")`);
        }

        const svg = badge.querySelector("svg");
        if (svg) {
          const svgRect = svg.getBoundingClientRect();
          const expectedPx = size === "md" ? 16 : 14;
          if (
            Math.abs(svgRect.width - expectedPx) > 1.5 ||
            Math.abs(svgRect.height - expectedPx) > 1.5
          ) {
            iconViolations.push(
              `size=${size} icon=${svgRect.width.toFixed(1)}x${svgRect.height.toFixed(1)} expected=${expectedPx} ("${text}")`,
            );
          }
        }

        if (rawEnumRegex.test(text)) {
          rawEnumLeaks.push(text);
        }

        if (badge.clientHeight > 0 && badge.scrollHeight > badge.clientHeight + 1) {
          clippingViolations.push(
            `badge(sh=${badge.scrollHeight},ch=${badge.clientHeight}):"${text}"`,
          );
        }
        const labelSpan = badge.querySelector("span:last-child");
        if (
          labelSpan &&
          labelSpan.clientHeight > 0 &&
          labelSpan.scrollHeight > labelSpan.clientHeight + 1
        ) {
          clippingViolations.push(
            `label(sh=${labelSpan.scrollHeight},ch=${labelSpan.clientHeight}):"${text}"`,
          );
        }

        const fg = parseCssColor(cs.color);
        const bg = resolveEffectiveBackground(badge);
        if (fg) {
          const effectiveFg = fg.a < 0.999 ? compositeOver(fg, bg) : fg;
          const ratio = contrastRatio(effectiveFg, bg);
          if (ratio < 4.5) {
            contrastViolations.push(
              `tone=${tone} size=${size} ratio=${ratio.toFixed(2)} ("${text}")`,
            );
          }
        }
      }

      return {
        count: badges.length,
        tonesSeen: Array.from(tonesSeen),
        sizesSeen: Array.from(sizesSeen),
        geometryViolations,
        iconViolations,
        rawEnumLeaks,
        clippingViolations,
        contrastViolations,
      };
    },
    { selector: scopeSelector, rawEnumSource: RAW_ENUM_LEAK_PATTERN.source },
  );
}

test.describe("Liquid Mist v3.3 — Phase 5: Full-Page Navigation & Premium StatusBadge Verification", () => {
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

  test("Full-Page Navigation: Product Listing filter -> Detail -> Edit (Cancel & Save) -> Back restores query", async () => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });

    // Discover a real seeded product via API so we can safely test Edit + revert cleanly
    const apiBaseUrl = resolveApiBaseUrl();
    const { accessToken } = await loginStaffApi(apiRequest, V33_ACCOUNTS.matrixOwner);
    const authHeaders = { Authorization: `Bearer ${accessToken}` };

    const prodListRes = await apiRequest.get(`${apiBaseUrl}/api/v1/products?page=1&limit=5`, {
      headers: authHeaders,
    });
    expect(prodListRes.ok()).toBe(true);
    const prodListBody = (await prodListRes.json()) as {
      data: Array<{ id: string; sku: string; name: string; description?: string | null }>;
    };
    const targetProduct = prodListBody.data[0];
    expect(targetProduct).toBeDefined();

    const prodDetailRes = await apiRequest.get(
      `${apiBaseUrl}/api/v1/products/${targetProduct!.id}`,
      { headers: authHeaders },
    );
    expect(prodDetailRes.ok()).toBe(true);
    const originalProduct = (await prodDetailRes.json()) as {
      id: string;
      sku: string;
      name: string;
      nameSecondary?: string | null;
    };

    const tempSecondaryName = `${originalProduct.nameSecondary ?? originalProduct.name} [E2E]`;
    let editedInUi = false;

    try {
      // 1. Navigate to /admin/catalog and apply a search filter
      await navigateAdminRoute(page, "/admin/catalog");
      const searchBox = page.getByRole("searchbox", { name: "Search products", exact: true });
      await expect(searchBox).toBeVisible();
      await searchBox.fill(targetProduct!.sku);

      await expect
        .poll(() => new URL(page.url()).searchParams.get("search"))
        .toBe(targetProduct!.sku);

      const filteredRow = page.locator("tbody tr", { hasText: targetProduct!.sku }).first();
      await expect(filteredRow).toBeVisible({ timeout: 15_000 });

      // 2. Click product row -> /admin/catalog/[id]
      await filteredRow.click();
      await page.waitForURL(new RegExp(`/admin/catalog/${targetProduct!.id}\\?returnTo=`));
      await waitForRouteSettled(page);

      const detailPage = page.getByTestId("product-detail-page");
      await expect(detailPage).toBeVisible();

      // Verify breadcrumbs, all required sections, and md header StatusBadge
      const breadcrumbs = detailPage.getByTestId("page-header-breadcrumbs");
      await expect(breadcrumbs).toBeVisible();
      await expect(breadcrumbs).toContainText(/Catalog|Products/i);
      await expect(breadcrumbs).toContainText(targetProduct!.name);

      for (const sectionId of [
        "product-pricing-summary",
        "product-info-section",
        "product-inventory-section",
        "product-conversions-section",
        "product-attachments-section",
        "product-metadata-section",
      ] as const) {
        await expect(detailPage.getByTestId(sectionId)).toBeVisible();
      }

      const mdBadge = detailPage.locator('.erp-status-badge[data-status-size="md"]').first();
      await expect(mdBadge).toBeVisible();

      // 3. Edit Product -> Cancel returns to detail without modifying
      await detailPage.getByTestId("product-detail-edit-btn").click();
      await page.waitForURL(new RegExp(`/admin/catalog/${targetProduct!.id}/edit\\?returnTo=`));
      const formPage = page.getByTestId("product-form-page");
      await expect(formPage).toBeVisible();
      await expect(formPage.getByTestId("page-header-breadcrumbs")).toBeVisible();

      await formPage.getByRole("link", { name: "Cancel", exact: true }).click();
      await page.waitForURL(new RegExp(`/admin/catalog/${targetProduct!.id}\\?returnTo=`));
      await expect(detailPage).toBeVisible();

      // 4. Edit Product -> Save -> returns to detail with persisted update
      await detailPage.getByTestId("product-detail-edit-btn").click();
      await page.waitForURL(new RegExp(`/admin/catalog/${targetProduct!.id}/edit\\?returnTo=`));
      await expect(formPage).toBeVisible();

      const secondaryInput = formPage.getByLabel("Secondary Name (Burmese / English)");
      await secondaryInput.fill(tempSecondaryName);
      editedInUi = true;
      await formPage.getByTestId("inspector-save-product-btn").click();

      await page.waitForURL(new RegExp(`/admin/catalog/${targetProduct!.id}\\?returnTo=`));
      await expect(detailPage).toBeVisible();
      await expect(detailPage).toContainText(tempSecondaryName);

      // 5. Back link restores /admin/catalog WITH the search query preserved!
      await detailPage.getByTestId("page-header-back-link").click();
      await page.waitForURL(/\/admin\/catalog\?.*search=/);
      await waitForRouteSettled(page);
      expect(new URL(page.url()).searchParams.get("search")).toBe(targetProduct!.sku);
      await expect(
        page.getByRole("searchbox", { name: "Search products", exact: true }),
      ).toHaveValue(targetProduct!.sku);
    } finally {
      if (editedInUi) {
        await apiRequest
          .patch(`${apiBaseUrl}/api/v1/products/${targetProduct!.id}`, {
            headers: authHeaders,
            data: { nameSecondary: originalProduct.nameSecondary ?? null },
          })
          .catch(() => undefined);
      }
    }
  });

  test("Full-Page Navigation: Direct URL deep links, browser Back/Forward, Not-Found state & RBAC guard", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await switchAdminPreferencesUi(page, { themeMode: "LIGHT", locale: "EN" });

    const pageErrors: string[] = [];
    const onPageError = (err: Error) => pageErrors.push(err.message);
    page.on("pageerror", onPageError);

    try {
      const apiBaseUrl = resolveApiBaseUrl();
      const { accessToken } = await loginStaffApi(apiRequest, V33_ACCOUNTS.matrixOwner);
      const headers = { Authorization: `Bearer ${accessToken}` };

      const [prodRes, custRes, supRes, invRes, poRes] = await Promise.all([
        apiRequest.get(`${apiBaseUrl}/api/v1/products?page=1&limit=1`, { headers }),
        apiRequest.get(`${apiBaseUrl}/api/v1/customers?page=1&limit=5`, { headers }),
        apiRequest.get(`${apiBaseUrl}/api/v1/suppliers?page=1&limit=1`, { headers }),
        apiRequest.get(`${apiBaseUrl}/api/v1/invoices?page=1&limit=1`, { headers }),
        apiRequest.get(`${apiBaseUrl}/api/v1/purchases?page=1&limit=1`, { headers }),
      ]);

      expect(prodRes.ok()).toBe(true);
      expect(custRes.ok()).toBe(true);
      expect(supRes.ok()).toBe(true);
      expect(invRes.ok()).toBe(true);
      expect(poRes.ok()).toBe(true);

      const productId = ((await prodRes.json()) as { data: Array<{ id: string }> }).data[0]?.id;
      const customers = (
        (await custRes.json()) as { data: Array<{ id: string; isWalkIn?: boolean }> }
      ).data;
      const customerId = (customers.find((c) => !c.isWalkIn) ?? customers[0])?.id;
      const supplierId = ((await supRes.json()) as { data: Array<{ id: string }> }).data[0]?.id;
      const invoiceId = ((await invRes.json()) as { data: Array<{ id: string }> }).data[0]?.id;
      const purchaseId = ((await poRes.json()) as { data: Array<{ id: string }> }).data[0]?.id;

      expect(productId).toBeTruthy();
      expect(customerId).toBeTruthy();
      expect(supplierId).toBeTruthy();
      expect(invoiceId).toBeTruthy();
      expect(purchaseId).toBeTruthy();

      // 1. Direct URL navigation to all 5 core ERP detail pages
      const deepLinks: ReadonlyArray<{ url: string; testId: string }> = [
        { url: `/admin/catalog/${productId}`, testId: "product-detail-page" },
        { url: `/admin/customers/${customerId}`, testId: "customer-detail-page" },
        { url: `/admin/purchases/suppliers/${supplierId}`, testId: "supplier-detail-page" },
        { url: `/admin/invoices/${invoiceId}`, testId: "invoice-detail-page" },
        { url: `/admin/purchases/${purchaseId}`, testId: "purchase-detail-page" },
      ];

      for (const route of deepLinks) {
        await page.goto(route.url);
        await waitForRouteSettled(page);
        const root = page.getByTestId(route.testId);
        await expect(root, `Direct URL ${route.url} failed to render`).toBeVisible({
          timeout: 15_000,
        });
        await expect(root.getByTestId("page-header-breadcrumbs")).toBeVisible();
        await expect(root.getByTestId("page-header-back-link")).toBeVisible();
      }

      // 2. Browser Back / Forward navigation works naturally
      await page.goto("/admin/catalog");
      await waitForRouteSettled(page);
      await page.goto(`/admin/catalog/${productId}`);
      await waitForRouteSettled(page);
      await expect(page.getByTestId("product-detail-page")).toBeVisible();

      await page.goBack();
      await page.waitForURL(/\/admin\/catalog(?:\?.*)?$/);
      await waitForRouteSettled(page);
      await expect(page.getByTestId("catalog-new-product-button")).toBeVisible();

      await page.goForward();
      await page.waitForURL(new RegExp(`/admin/catalog/${productId}`));
      await waitForRouteSettled(page);
      await expect(page.getByTestId("product-detail-page")).toBeVisible();

      // 3. Not-Found state renders clean UI + working Back link without crashing
      await page.goto("/admin/catalog/00000000-0000-0000-0000-000000000000");
      await waitForRouteSettled(page);
      const notFoundPage = page.getByTestId("product-detail-page");
      await expect(notFoundPage).toBeVisible();
      await expect(notFoundPage.getByTestId("page-header-back-link")).toBeVisible();
      await expect(
        notFoundPage.getByText(/Not Found|not found|unavailable/i).first(),
      ).toBeVisible();
      await notFoundPage.getByTestId("page-header-back-link").click();
      await page.waitForURL(/\/admin\/catalog(?:\?.*)?$/);

      expect(pageErrors, `Unexpected runtime page errors: ${pageErrors.join("; ")}`).toEqual([]);

      // 4. Unauthorized / RBAC protection check for Cashier on restricted full-page routes
      const cashierContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const cashierPage = await cashierContext.newPage();
      try {
        const seedPassword = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
        await cashierPage.goto("/login/staff");
        await cashierPage.getByLabel("Domain code").fill("DUWUNSTAR");
        await cashierPage.getByLabel("Work email").fill("cashier@duwun-star.local");
        await cashierPage.getByLabel("Password", { exact: true }).fill(seedPassword);
        await cashierPage.getByTestId("login-submit-button").click();
        await cashierPage.waitForURL("**/admin/pos");

        await cashierPage.goto("/admin/users/roles/new");
        await waitForRouteSettled(cashierPage);
        await expect(cashierPage.locator("main").getByRole("alert")).toContainText(
          /roles\.write|permission/i,
        );
        await expect(cashierPage.getByTestId("role-editor-submit")).toHaveCount(0);
        await expect(cashierPage.getByTestId("page-header-back-link")).toBeVisible();

        await cashierPage.goto("/admin/catalog/new");
        await waitForRouteSettled(cashierPage);
        await expect(cashierPage.locator("main").getByRole("alert")).toContainText(
          /products\.write|permission/i,
        );
        await expect(cashierPage.getByTestId("create-product-form")).toHaveCount(0);
        await expect(cashierPage.getByTestId("page-header-back-link")).toBeVisible();
      } finally {
        await cashierContext.close();
      }
    } finally {
      page.off("pageerror", onPageError);
    }
  });

  test("Premium StatusBadge: 5 tones, sm/md sizes, Light/Dark, EN/MY, zero raw enums, zero MY clipping & WCAG AA contrast", async () => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    const apiBaseUrl = resolveApiBaseUrl();
    const { accessToken } = await loginStaffApi(apiRequest, V33_ACCOUNTS.matrixOwner);
    const prodRes = await apiRequest.get(`${apiBaseUrl}/api/v1/products?page=1&limit=1`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(prodRes.ok()).toBe(true);
    const productId = ((await prodRes.json()) as { data: Array<{ id: string }> }).data[0]?.id;
    expect(productId).toBeTruthy();

    const combos: ReadonlyArray<{ themeMode: "LIGHT" | "DARK"; locale: "EN" | "MY" }> = [
      { themeMode: "LIGHT", locale: "EN" },
      { themeMode: "DARK", locale: "EN" },
      { themeMode: "LIGHT", locale: "MY" },
      { themeMode: "DARK", locale: "MY" },
    ];

    for (const combo of combos) {
      const label = `${combo.themeMode}/${combo.locale}`;
      await switchAdminPreferencesUi(page, combo);

      // 1. /admin/design-system (Components tab -> ds-status-badge-showcase): all 5 tones + sm & md
      await navigateAdminRoute(page, "/admin/design-system");
      await page.getByTestId("ds-tab-components").click();
      await expect(page.getByTestId("ds-status-badge-showcase")).toBeVisible();

      const dsAudit = await auditStatusBadgesOnPage(
        page,
        '[data-testid="ds-status-badge-showcase"]',
      );
      expect(dsAudit.count, `Expected StatusBadges in showcase (${label})`).toBeGreaterThanOrEqual(
        10,
      );
      expect(dsAudit.tonesSeen.sort(), `Expected all 5 tones in showcase (${label})`).toEqual([
        "danger",
        "info",
        "neutral",
        "success",
        "warning",
      ]);
      expect(dsAudit.sizesSeen.sort(), `Expected sm & md sizes in showcase (${label})`).toEqual([
        "md",
        "sm",
      ]);
      expect(
        dsAudit.geometryViolations,
        `StatusBadge geometry violations on design-system (${label})`,
      ).toEqual([]);
      expect(
        dsAudit.iconViolations,
        `StatusBadge icon size violations on design-system (${label})`,
      ).toEqual([]);
      expect(
        dsAudit.rawEnumLeaks,
        `Raw UPPER_SNAKE_CASE enum leaks on design-system (${label})`,
      ).toEqual([]);
      expect(
        dsAudit.clippingViolations,
        `StatusBadge clipping violations on design-system (${label})`,
      ).toEqual([]);
      expect(
        dsAudit.contrastViolations,
        `StatusBadge WCAG AA contrast (<4.5:1) on design-system (${label})`,
      ).toEqual([]);

      // 2. Real operational ERP pages: /admin/invoices, /admin/inventory, /admin/catalog/[id]
      for (const opRoute of [
        "/admin/invoices",
        "/admin/inventory",
        `/admin/catalog/${productId}`,
      ] as const) {
        await navigateAdminRoute(page, opRoute);
        await expect(page.locator("main .erp-status-badge").first()).toBeVisible({
          timeout: 15_000,
        });
        const opAudit = await auditStatusBadgesOnPage(page, "main");
        expect(
          opAudit.count,
          `Expected >= 1 StatusBadge on ${opRoute} (${label})`,
        ).toBeGreaterThanOrEqual(1);
        expect(
          opAudit.geometryViolations,
          `StatusBadge geometry violations on ${opRoute} (${label})`,
        ).toEqual([]);
        expect(
          opAudit.iconViolations,
          `StatusBadge icon size violations on ${opRoute} (${label})`,
        ).toEqual([]);
        expect(
          opAudit.rawEnumLeaks,
          `Raw UPPER_SNAKE_CASE enum leaks on ${opRoute} (${label})`,
        ).toEqual([]);
        expect(
          opAudit.clippingViolations,
          `StatusBadge clipping violations on ${opRoute} (${label})`,
        ).toEqual([]);
        expect(
          opAudit.contrastViolations,
          `StatusBadge WCAG AA contrast (<4.5:1) on ${opRoute} (${label})`,
        ).toEqual([]);

        if (opRoute.startsWith("/admin/catalog/")) {
          expect(opAudit.sizesSeen, `Expected md StatusBadge on ${opRoute} (${label})`).toContain(
            "md",
          );
        }
      }
    }
  });
});
