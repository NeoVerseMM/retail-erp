import { expect, test } from "@playwright/test";
import { loginStaffApi, resolveApiBaseUrl } from "./helpers/pos-drawer-helper";

test("catalog taxonomy: edit, archive, show archived and restore a category", async ({
  page,
  request,
}) => {
  const suffix = Date.now().toString().slice(-7);
  const originalName = `E2E Category ${suffix}`;
  const renamed = `E2E Category Renamed ${suffix}`;

  const { accessToken } = await loginStaffApi(request, {
    domainCode: "PILOT",
    email: "owner@pilot-electronics.local",
  });
  const createRes = await request.post(`${resolveApiBaseUrl()}/api/v1/categories`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { name: originalName },
  });
  expect(createRes.ok(), await createRes.text()).toBe(true);
  const created = (await createRes.json()) as { id: string };

  await page.goto("/login");
  await page.getByLabel("Domain code").fill("PILOT");
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin");

  await page.goto("/admin/catalog?tab=taxonomy");
  const editButton = page.getByTestId(`catalog-category-edit-${created.id}`);
  await expect(editButton).toBeVisible({ timeout: 20_000 });

  await editButton.click();
  const dialog = page.getByTestId("catalog-taxonomy-edit-dialog");
  await expect(dialog).toBeVisible();
  await page.getByTestId("taxonomy-edit-name").fill(renamed);
  await page.getByTestId("taxonomy-edit-save").click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText(renamed, { exact: true }).first()).toBeVisible();

  await page.getByTestId(`catalog-category-edit-${created.id}`).click();
  await page.getByTestId("taxonomy-archive-toggle").click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByTestId(`catalog-category-edit-${created.id}`)).toHaveCount(0);

  await page.getByTestId("catalog-taxonomy-show-archived").check();
  const archivedEdit = page.getByTestId(`catalog-category-edit-${created.id}`);
  await expect(archivedEdit).toBeVisible({ timeout: 15_000 });

  await archivedEdit.click();
  await page.getByTestId("taxonomy-archive-toggle").click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await page.getByTestId("catalog-taxonomy-show-archived").uncheck();
  await expect(page.getByTestId(`catalog-category-edit-${created.id}`)).toBeVisible({
    timeout: 15_000,
  });
});
