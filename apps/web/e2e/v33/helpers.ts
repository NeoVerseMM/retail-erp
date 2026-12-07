import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { type APIRequestContext, expect, type Page } from "@playwright/test";
import {
  loginStaffApi,
  resolveApiBaseUrl,
  type StaffLoginCredentials,
} from "../helpers/pos-drawer-helper";

export const V33_ACCOUNTS = {
  matrixOwner: {
    domainCode: "DUWUNSTAR",
    email: "owner@duwun-star.local",
  },
  typographyOwner: {
    domainCode: "PILOT",
    email: "owner@pilot-electronics.local",
  },
  readonlyManager: {
    domainCode: "DUWUNSTAR",
    email: "manager@duwun-star.local",
  },
} as const satisfies Record<string, StaffLoginCredentials>;

export const DEFAULT_V33_PREFERENCES = {
  navigationLayout: "DRAWER",
  themeMode: "LIGHT",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  sidebarCollapsed: false,
} as const;

export type V33ThemeMode = "LIGHT" | "DARK";
export type V33LocaleCode = "EN" | "MY";

export interface ViewportSpec {
  readonly tier: "phone" | "large-phone" | "tablet" | "desktop" | "large-desktop" | "wide";
  readonly width: number;
  readonly height: number;
}

export const FIVE_TIER_VIEWPORTS: ReadonlyArray<ViewportSpec> = [
  { tier: "phone", width: 390, height: 844 },
  { tier: "large-phone", width: 680, height: 800 },
  { tier: "tablet", width: 768, height: 1024 },
  { tier: "desktop", width: 1024, height: 768 },
  { tier: "large-desktop", width: 1440, height: 900 },
] as const;

export const MATRIX_6_VIEWPORTS: ReadonlyArray<ViewportSpec> = [
  { tier: "phone", width: 390, height: 844 },
  { tier: "large-phone", width: 430, height: 932 },
  { tier: "tablet", width: 768, height: 1024 },
  { tier: "desktop", width: 1024, height: 768 },
  { tier: "large-desktop", width: 1440, height: 900 },
  { tier: "wide", width: 1920, height: 1080 },
] as const;

export const PUBLIC_ROUTES: ReadonlyArray<string> = [
  "/",
  "/login",
  "/login/admin",
  "/login/staff",
] as const;

export const COUNTER_ROUTES: ReadonlyArray<string> = ["/counter"] as const;

export const ADMIN_ROUTES: ReadonlyArray<string> = [
  "/admin",
  "/admin/pos",
  "/admin/cash",
  "/admin/invoices",
  "/admin/payments",
  "/admin/catalog",
  "/admin/inventory",
  "/admin/purchases",
  "/admin/customers",
  "/admin/loyalty",
  "/admin/expenses",
  "/admin/reports",
  "/admin/branches",
  "/admin/users",
  "/admin/imports",
  "/admin/settings",
  "/admin/design-system",
  "/admin/profile",
  "/admin/audit-logs",
] as const;

export const ALL_24_ROUTES: ReadonlyArray<string> = [
  ...PUBLIC_ROUTES,
  ...COUNTER_ROUTES,
  ...ADMIN_ROUTES,
] as const;

export interface PrimaryScreenTarget {
  readonly key: string;
  readonly path: string;
}

export const PRIMARY_5_SCREENS: ReadonlyArray<PrimaryScreenTarget> = [
  { key: "dashboard", path: "/admin" },
  { key: "pos", path: "/admin/pos" },
  { key: "inventory", path: "/admin/inventory" },
  { key: "invoices", path: "/admin/invoices" },
  { key: "design-system", path: "/admin/design-system" },
] as const;

export interface SemanticTypographyRoleSpec {
  readonly key: string;
  readonly displayName: string;
  readonly fontSizePx: number;
  readonly lineHeightPx: number;
  readonly fontWeight: number;
}

export const SEMANTIC_TYPOGRAPHY_ROLE_SPECS_15: ReadonlyArray<SemanticTypographyRoleSpec> = [
  {
    key: "displayHero",
    displayName: "Display/Hero",
    fontSizePx: 24,
    lineHeightPx: 30,
    fontWeight: 700,
  },
  {
    key: "pageTitle",
    displayName: "Page Title",
    fontSizePx: 20,
    lineHeightPx: 26,
    fontWeight: 600,
  },
  {
    key: "sectionTitle",
    displayName: "Section Title",
    fontSizePx: 15,
    lineHeightPx: 20,
    fontWeight: 600,
  },
  {
    key: "subsectionTitle",
    displayName: "Subsection Title",
    fontSizePx: 14,
    lineHeightPx: 20,
    fontWeight: 600,
  },
  {
    key: "bodyLarge",
    displayName: "Body Large",
    fontSizePx: 15,
    lineHeightPx: 22,
    fontWeight: 400,
  },
  { key: "body", displayName: "Body", fontSizePx: 13.5, lineHeightPx: 18, fontWeight: 400 },
  {
    key: "bodyStrong",
    displayName: "Body Strong",
    fontSizePx: 13.5,
    lineHeightPx: 18,
    fontWeight: 600,
  },
  { key: "label", displayName: "Label", fontSizePx: 11.5, lineHeightPx: 15, fontWeight: 600 },
  { key: "caption", displayName: "Caption", fontSizePx: 11.5, lineHeightPx: 15, fontWeight: 400 },
  {
    key: "helperText",
    displayName: "Helper Text",
    fontSizePx: 11.5,
    lineHeightPx: 16,
    fontWeight: 400,
  },
  {
    key: "financialAmount",
    displayName: "Financial Amount",
    fontSizePx: 16,
    lineHeightPx: 22,
    fontWeight: 700,
  },
  {
    key: "tableHeader",
    displayName: "Table Header",
    fontSizePx: 11.5,
    lineHeightPx: 15,
    fontWeight: 600,
  },
  {
    key: "tableCell",
    displayName: "Table Cell",
    fontSizePx: 12.5,
    lineHeightPx: 18,
    fontWeight: 400,
  },
  {
    key: "navigationLabel",
    displayName: "Navigation Label",
    fontSizePx: 12.5,
    lineHeightPx: 17,
    fontWeight: 500,
  },
  {
    key: "buttonLabel",
    displayName: "Button Label",
    fontSizePx: 13,
    lineHeightPx: 18,
    fontWeight: 600,
  },
] as const;

export const SEMANTIC_TYPOGRAPHY_ROLES_15: ReadonlyArray<string> =
  SEMANTIC_TYPOGRAPHY_ROLE_SPECS_15.map((r) => r.displayName);

export function resolveScreenshotDir(): string {
  const override = process.env["V33_SCREENSHOT_DIR"]?.trim();
  const dir = override
    ? path.resolve(override)
    : path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "../../../../docs/design-system/screenshots/v3.3/after",
      );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function resetUserPreferencesApi(
  apiRequest: APIRequestContext,
  creds: StaffLoginCredentials,
): Promise<void> {
  const apiBaseUrl = resolveApiBaseUrl();
  const { accessToken } = await loginStaffApi(apiRequest, creds);
  const res = await apiRequest.patch(`${apiBaseUrl}/api/v1/users/me/preferences`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    data: DEFAULT_V33_PREFERENCES,
  });
  expect(res.ok(), `Failed to reset preferences for ${creds.email}: ${await res.text()}`).toBe(
    true,
  );
}

export async function ensureReadonlyLightEnPreferences(
  page: Page,
  apiRequest: APIRequestContext,
  creds: StaffLoginCredentials,
): Promise<void> {
  const current = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute("data-theme"),
    locale: document.documentElement.getAttribute("data-locale"),
  }));
  if (current.theme !== "LIGHT" || current.locale !== "EN") {
    await resetUserPreferencesApi(apiRequest, creds);
    await page.reload();
    await waitForRouteSettled(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "LIGHT");
    await expect(page.locator("html")).toHaveAttribute("data-locale", "EN");
  }
}

export async function loginAsAdminUi(page: Page, creds: StaffLoginCredentials): Promise<void> {
  const password = creds.password ?? process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
  await page.goto("/login/admin");
  await expect(page.getByTestId("login-submit-button")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Domain code").fill(creds.domainCode);
  await page.getByLabel("Work email").fill(creds.email);
  await page.getByLabel("Password", { exact: true }).fill(password);

  const loginResponsePromise = page.waitForResponse(
    (res) => res.url().includes("/api/v1/auth/staff/login") && res.request().method() === "POST",
    { timeout: 20_000 },
  );
  await page.getByTestId("login-submit-button").click();
  const loginRes = await loginResponsePromise;

  if (loginRes.status() === 429) {
    const headers = loginRes.headers();
    const retryRaw =
      headers["retry-after-default"] ?? headers["retry-after"] ?? headers["x-ratelimit-reset"];
    const retrySec = Number.parseInt(retryRaw ?? "15", 10);
    const waitMs = (Number.isFinite(retrySec) ? Math.min(retrySec, 60) : 15) * 1000 + 1000;
    await page.waitForTimeout(waitMs);
    await page.getByTestId("login-submit-button").click();
  }

  await page.waitForURL("**/admin**", { timeout: 25_000 });
  await expect(page.getByTestId("header-page-title")).toBeVisible({ timeout: 20_000 });
}

export async function switchAdminPreferencesUi(
  page: Page,
  options: { readonly themeMode?: V33ThemeMode; readonly locale?: V33LocaleCode },
): Promise<void> {
  const trigger = page.getByTestId("header-user-menu-trigger");
  const popover = page.getByTestId("header-user-menu-popover");

  if (!(await popover.isVisible().catch(() => false))) {
    await trigger.click();
    await expect(popover).toBeVisible({ timeout: 10_000 });
  }

  if (options.themeMode) {
    const btn = page.getByTestId(`theme-option-${options.themeMode}`);
    if ((await btn.getAttribute("aria-pressed")) !== "true") {
      const patchPromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
        { timeout: 15_000 },
      );
      await btn.click();
      const res = await patchPromise;
      expect(res.ok(), `Theme switch PATCH failed with ${res.status()}`).toBe(true);
    }
    await expect(page.locator("html")).toHaveAttribute("data-theme", options.themeMode);
    if (options.themeMode === "DARK") {
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    } else {
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    }
  }

  if (options.locale) {
    const btn = page.getByTestId(`locale-option-${options.locale}`);
    if ((await btn.getAttribute("aria-pressed")) !== "true") {
      const patchPromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/v1/users/me/preferences") && res.request().method() === "PATCH",
        { timeout: 15_000 },
      );
      await btn.click();
      const res = await patchPromise;
      expect(res.ok(), `Locale switch PATCH failed with ${res.status()}`).toBe(true);
    }
    await expect(page.locator("html")).toHaveAttribute("data-locale", options.locale);
    await expect(page.locator("html")).toHaveAttribute(
      "lang",
      options.locale === "MY" ? "my" : "en",
    );
  }

  if (await popover.isVisible().catch(() => false)) {
    await page.keyboard.press("Escape");
    await expect(popover).not.toBeVisible();
  }
}

export async function navigateAdminRoute(page: Page, targetPath: string): Promise<void> {
  const currentUrl = new URL(page.url());
  if (currentUrl.pathname === targetPath) {
    await waitForRouteSettled(page);
    return;
  }

  const targetHrefSelector = `a[href="${targetPath}"]`;
  const sidebar = page.getByTestId("erp-drawer-sidebar");
  const viewportWidth = page.viewportSize()?.width ?? 1440;
  if (viewportWidth >= 1024 && currentUrl.pathname.startsWith("/admin")) {
    await sidebar.waitFor({ state: "visible", timeout: 5_000 }).catch(() => undefined);
  }
  const isSidebarVisible = await sidebar.isVisible().catch(() => false);

  if (isSidebarVisible) {
    let link = sidebar.locator(targetHrefSelector).first();
    if (!(await link.isVisible().catch(() => false))) {
      const settingsToggle = sidebar.getByTestId("sidebar-settings-toggle");
      if (
        (await settingsToggle.isVisible().catch(() => false)) &&
        (await settingsToggle.getAttribute("aria-expanded")) !== "true"
      ) {
        await settingsToggle.click();
        link = sidebar.locator(targetHrefSelector).first();
      }
    }
    if (await link.isVisible().catch(() => false)) {
      await link.click();
      await page.waitForURL((url) => url.pathname === targetPath, { timeout: 15_000 });
      await waitForRouteSettled(page);
      return;
    }
  }

  const mobileTrigger = page.getByTestId("mobile-nav-trigger");
  if (await mobileTrigger.isVisible().catch(() => false)) {
    const drawer = page.getByTestId("mobile-nav-drawer");
    if (!(await drawer.isVisible().catch(() => false))) {
      await mobileTrigger.click();
      await expect(drawer).toBeVisible({ timeout: 5_000 });
    }
    const mobileLink = drawer.locator(targetHrefSelector).first();
    if (await mobileLink.isVisible().catch(() => false)) {
      await mobileLink.click();
      await page.waitForURL((url) => url.pathname === targetPath, { timeout: 15_000 });
      await waitForRouteSettled(page);
      return;
    }
    await page.keyboard.press("Escape").catch(() => undefined);
  }

  await page.goto(targetPath);
  await waitForRouteSettled(page);
}

export async function waitForRouteSettled(page: Page): Promise<void> {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

export interface HorizontalOverflowResult {
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly innerWidth: number;
  readonly overflowPx: number;
  readonly culprits: ReadonlyArray<string>;
}

export async function measureHorizontalOverflow(page: Page): Promise<HorizontalOverflowResult> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const vw = window.innerWidth;
    const culprits: string[] = [];
    if (doc.scrollWidth > vw + 1) {
      for (const el of document.querySelectorAll("body *")) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
          continue;
        }
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") {
          continue;
        }
        if (rect.right > vw + 2) {
          const id = el.id ? `#${el.id}` : "";
          const testId = el.getAttribute("data-testid");
          const tag = el.tagName.toLowerCase();
          culprits.push(
            `${tag}${id}${testId ? `[data-testid="${testId}"]` : ""}(right=${Math.round(rect.right)})`,
          );
          if (culprits.length >= 8) {
            break;
          }
        }
      }
    }
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      innerWidth: vw,
      overflowPx: Math.max(0, doc.scrollWidth - vw),
      culprits,
    };
  });
}

export interface BackdropBlurAudit {
  readonly count: number;
  readonly maxBlurPx: number;
  readonly regions: ReadonlyArray<{
    readonly selector: string;
    readonly filter: string;
    readonly blurPx: number;
  }>;
}

export async function auditBackdropBlurs(page: Page): Promise<BackdropBlurAudit> {
  return page.evaluate(() => {
    const parseBlurPx = (value: string): number => {
      const match = /blur\(\s*([0-9.]+)px\s*\)/i.exec(value);
      return match && match[1] ? Number.parseFloat(match[1]) : 0;
    };

    const describeEl = (el: Element): string => {
      const tag = el.tagName.toLowerCase();
      const testId = el.getAttribute("data-testid");
      const id = el.id ? `#${el.id}` : "";
      return `${tag}${id}${testId ? `[data-testid="${testId}"]` : ""}`;
    };

    const regions: Array<{ selector: string; filter: string; blurPx: number }> = [];
    let maxBlurPx = 0;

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
      const after = getComputedStyle(el, "::after");
      const backdrop = el.matches("dialog[open]") ? getComputedStyle(el, "::backdrop") : null;
      const mainBlur = style.backdropFilter && style.backdropFilter !== "none";
      const beforeBlur =
        before.content !== "none" &&
        Boolean(before.backdropFilter && before.backdropFilter !== "none");
      const afterBlur =
        after.content !== "none" &&
        Boolean(after.backdropFilter && after.backdropFilter !== "none");
      const backdropBlur = Boolean(
        backdrop && backdrop.backdropFilter && backdrop.backdropFilter !== "none",
      );

      if (mainBlur) {
        const px = parseBlurPx(style.backdropFilter);
        maxBlurPx = Math.max(maxBlurPx, px);
        regions.push({
          selector: describeEl(el),
          filter: style.backdropFilter,
          blurPx: px,
        });
      }
      if (beforeBlur) {
        const px = parseBlurPx(before.backdropFilter);
        maxBlurPx = Math.max(maxBlurPx, px);
        regions.push({
          selector: `${describeEl(el)}::before`,
          filter: before.backdropFilter,
          blurPx: px,
        });
      }
      if (afterBlur) {
        const px = parseBlurPx(after.backdropFilter);
        maxBlurPx = Math.max(maxBlurPx, px);
        regions.push({
          selector: `${describeEl(el)}::after`,
          filter: after.backdropFilter,
          blurPx: px,
        });
      }
      if (backdropBlur && backdrop) {
        const px = parseBlurPx(backdrop.backdropFilter);
        maxBlurPx = Math.max(maxBlurPx, px);
        regions.push({
          selector: `${describeEl(el)}::backdrop`,
          filter: backdrop.backdropFilter,
          blurPx: px,
        });
      }
    }

    return {
      count: regions.length,
      maxBlurPx,
      regions,
    };
  });
}

export interface TextClipViolation {
  readonly selector: string;
  readonly text: string;
  readonly kind: "vertical" | "horizontal" | "line-height";
  readonly scrollSize: number;
  readonly clientSize: number;
}

export async function findClippedTextNodes(
  page: Page,
  selector: string,
): Promise<ReadonlyArray<TextClipViolation>> {
  return page.evaluate((sel) => {
    const violations: Array<TextClipViolation> = [];
    const hasMyanmarChars = (value: string) => /[\u1000-\u109F]/.test(value);

    for (const el of document.querySelectorAll(sel)) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 2 || rect.height <= 2 || el.classList.contains("sr-only")) {
        continue;
      }
      const cs = getComputedStyle(el);
      if (
        cs.display === "none" ||
        cs.visibility === "hidden" ||
        cs.display === "inline" ||
        cs.clipPath === "inset(50%)"
      ) {
        continue;
      }
      const text = (el.textContent ?? "").trim();
      if (!text) {
        continue;
      }

      const testId = el.getAttribute("data-testid");
      const label = `${el.tagName.toLowerCase()}${testId ? `[data-testid="${testId}"]` : ""}`;

      // 1. Vertical box clipping on constrained containers (overflow-y != visible or max-height set)
      // Multi-line clamps intentionally truncate vertically; single-line .truncate must never clip vertically.
      const isMultiLineClamped =
        el.classList.contains("erp-cell-clamp") ||
        (cs.webkitLineClamp !== "none" && cs.webkitLineClamp !== "");
      const isVerticallyConstrained = cs.overflowY !== "visible" || cs.maxHeight !== "none";

      if (
        isVerticallyConstrained &&
        !isMultiLineClamped &&
        el.clientHeight > 0 &&
        el.scrollHeight > el.clientHeight + 2
      ) {
        violations.push({
          selector: label,
          text: text.slice(0, 60),
          kind: "vertical",
          scrollSize: el.scrollHeight,
          clientSize: el.clientHeight,
        });
        continue;
      }

      // 2. Myanmar diacritic line-height safety on headings, buttons, tabs, and chips
      if (hasMyanmarChars(text)) {
        const fontSize = Number.parseFloat(cs.fontSize);
        const lineHeight = Number.parseFloat(cs.lineHeight);
        if (Number.isFinite(fontSize) && Number.isFinite(lineHeight) && fontSize > 0) {
          const ratio = lineHeight / fontSize;
          const minRatio = el.matches("h1, h2, h3, h4") ? 1.44 : 1.24;
          if (ratio < minRatio) {
            violations.push({
              selector: label,
              text: text.slice(0, 60),
              kind: "line-height",
              scrollSize: Math.round(ratio * 100),
              clientSize: Math.round(minRatio * 100),
            });
            continue;
          }
        }
      }

      // 3. Horizontal text overflow on non-intentionally-truncated controls
      const isIntentionalTruncate =
        el.classList.contains("truncate") ||
        el.classList.contains("erp-cell-clamp") ||
        cs.textOverflow === "ellipsis" ||
        cs.overflowX === "auto" ||
        cs.overflowX === "scroll";

      if (!isIntentionalTruncate && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
        violations.push({
          selector: label,
          text: text.slice(0, 60),
          kind: "horizontal",
          scrollSize: el.scrollWidth,
          clientSize: el.clientWidth,
        });
      }
    }
    return violations;
  }, selector);
}
