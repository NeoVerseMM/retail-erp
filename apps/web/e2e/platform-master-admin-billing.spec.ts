import { expect, test } from "@playwright/test";
import { loginPlatformAdmin, readPlatformAdminCredentials } from "./helpers/platform-admin";

const credentials = readPlatformAdminCredentials();

test.describe("Master Admin console — shops and SaaS billing", () => {
  test.skip(
    credentials === null,
    "Set E2E_PLATFORM_EMAIL, E2E_PLATFORM_PASSWORD and E2E_PLATFORM_TOTP_SECRET to run Master Admin specs.",
  );

  test("signs in with TOTP, issues a SaaS invoice via shop search and previews the lifecycle sweep", async ({
    page,
  }) => {
    await loginPlatformAdmin(page, credentials!);

    await page.goto("/platform/tenants");
    await expect(page.getByTestId("platform-tenants-page")).toBeVisible();
    await expect(page.getByTestId("tenants-register-shop-button")).toBeVisible();

    await page.goto("/platform/billing");

    await page.getByTestId("billing-issue-invoice-btn").click();
    const modal = page.getByTestId("issue-invoice-modal");
    await expect(modal).toBeVisible();

    await page.getByTestId("issue-invoice-shop-search").fill("Duwun");
    const shopSelect = page.getByTestId("issue-invoice-shop-select");
    await expect(shopSelect.locator("option")).not.toHaveCount(1, { timeout: 15_000 });
    const firstShopValue = await shopSelect
      .locator("option:not([value=''])")
      .first()
      .getAttribute("value");
    expect(firstShopValue).toBeTruthy();
    await shopSelect.selectOption(firstShopValue!);

    await page.getByTestId("submit-issue-invoice-btn").click();
    await expect(modal).toBeHidden({ timeout: 20_000 });

    await page.getByTestId("billing-sweep-dry-run-btn").click();
    await expect(page.getByTestId("billing-sweep-result")).toBeVisible({ timeout: 20_000 });
  });
});
