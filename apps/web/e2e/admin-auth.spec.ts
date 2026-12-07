import { expect, test } from "@playwright/test";

test("Staff Admin ERP login, workspace verification, branches view, and sign-out", async ({
  page,
}) => {
  await page.goto("/admin");
  await page.waitForURL("**/login");

  await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();

  await page.getByLabel("Domain code").fill("PILOT");
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in as Admin / Owner" }).click();

  await page.waitForURL("**/admin");
  await expect(page.getByRole("heading", { name: "Shop Overview" })).toBeVisible();
  await expect(
    page.getByText("Pilot Electronics & Electrical Shop", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("(2 decimals)")).toBeVisible();
  await expect(page.getByText("· Asia/Yangon", { exact: true })).toBeVisible();

  const userMenuTrigger = page.getByTestId("header-user-menu-trigger");
  const userMenuPopover = page.getByTestId("header-user-menu-popover");
  await expect(userMenuTrigger).toBeVisible();
  await userMenuTrigger.click();
  await expect(userMenuPopover).toBeVisible();
  const popoverFullName = (await userMenuPopover.locator("p").first().innerText()).trim();
  const expectedInitials = popoverFullName
    .replace(/\([^)]*\)/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  await expect(page.getByTestId("header-user-initials")).toHaveText(expectedInitials);
  await page.keyboard.press("Escape");
  await expect(userMenuPopover).not.toBeVisible();

  const settingsToggle = page.getByTestId("sidebar-settings-toggle");
  if ((await settingsToggle.getAttribute("aria-expanded")) !== "true") {
    await settingsToggle.click();
  }
  await page.getByRole("link", { name: "Shop Branches", exact: true }).click();
  await page.waitForURL("**/admin/branches");
  await expect(page.getByRole("heading", { name: "Shop Branches & Warehouses" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "MAIN", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Main Electrical Shop", exact: true })).toBeVisible();

  await userMenuTrigger.click();
  await expect(userMenuPopover).toBeVisible();
  await expect(page.getByTestId("popover-user-profile-link")).toBeVisible();
  await page.getByTestId("sign-out-button").click();

  const signOutDialog = page.getByTestId("sign-out-confirm-dialog");
  await expect(signOutDialog).toBeVisible();
  await expect(userMenuPopover).not.toBeVisible();
  await expect(page.getByTestId("sign-out-cancel-button")).toBeFocused();

  await page.getByTestId("sign-out-cancel-button").click();
  await expect(signOutDialog).not.toBeVisible();
  await expect(page).toHaveURL(/\/admin\/branches$/);
  await expect(page.getByRole("heading", { name: "Shop Branches & Warehouses" })).toBeVisible();

  await userMenuTrigger.click();
  await expect(userMenuPopover).toBeVisible();
  await page.getByTestId("sign-out-button").click();
  await expect(signOutDialog).toBeVisible();
  await page.getByTestId("sign-out-confirm-button").click();
  await page.waitForURL("**/login");
});
