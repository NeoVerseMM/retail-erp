import { expect, test } from "@playwright/test";

test("Staff Admin ERP login, workspace verification, branches view, and sign-out", async ({
  page,
}) => {
  await page.goto("/admin");
  await page.waitForURL("**/login");

  await expect(page.getByRole("heading", { name: "Staff Administration Portal" })).toBeVisible();

  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in to Admin ERP" }).click();

  await page.waitForURL("**/admin");
  await expect(page.getByRole("heading", { name: "Executive Dashboard" })).toBeVisible();
  await expect(
    page.getByText("Pilot Electronics & Electrical Shop", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("(0 decimals)")).toBeVisible();
  await expect(page.getByText("· Asia/Yangon")).toBeVisible();

  await page.getByRole("link", { name: "Branches & Locations", exact: true }).click();
  await page.waitForURL("**/admin/branches");
  await expect(page.getByRole("heading", { name: "Branches & Warehouses" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "MAIN", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Main Electrical Shop", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
});
