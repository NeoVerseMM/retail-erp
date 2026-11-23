import { expect, test } from "@playwright/test";

test("Staff Admin ERP login, workspace verification, branches view, and sign-out", async ({
  page,
}) => {
  await page.goto("/admin");
  await page.waitForURL("**/login");

  await expect(page.getByRole("heading", { name: "Duwun Star Shop ERP" })).toBeVisible();

  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in as Admin / Owner" }).click();

  await page.waitForURL("**/admin");
  await expect(page.getByRole("heading", { name: "Shop Overview" })).toBeVisible();
  await expect(
    page.getByText("Pilot Electronics & Electrical Shop", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("(0 decimals)")).toBeVisible();
  await expect(page.getByText("· Asia/Yangon")).toBeVisible();

  await page.getByRole("link", { name: "Shop Branches", exact: true }).click();
  await page.waitForURL("**/admin/branches");
  await expect(page.getByRole("heading", { name: "Shop Branches & Warehouses" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "MAIN", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Main Electrical Shop", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
});
