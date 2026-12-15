import { expect, test } from "@playwright/test";

test("Milestone 2 Staff Admin ERP workflow: Staff, Catalog, Inventory, and Procurement", async ({
  page,
}) => {
  const uniqueSuffix = Date.now().toString().slice(-6);
  const sku = `E2E-WIRE-${uniqueSuffix}`;
  const productName = `E2E Electrical Wire ${uniqueSuffix}`;
  const supplierCode = `SUP-E2E-${uniqueSuffix}`;
  const supplierName = `E2E Wholesale ${uniqueSuffix}`;

  // 1. Authenticate once for all Milestone 2 routes
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
  await page.getByLabel("Domain code").fill("PILOT");
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin");

  // 2. Navigate to Staff Directory (/admin/users)
  const settingsToggle = page.getByTestId("sidebar-settings-toggle");
  if ((await settingsToggle.getAttribute("aria-expanded")) !== "true") {
    await settingsToggle.click();
  }
  await page.getByRole("link", { name: "Staff & Permissions", exact: true }).click();
  await page.waitForURL("**/admin/users");
  await expect(page.getByRole("heading", { name: "Staff Accounts & Permissions" })).toBeVisible();
  await expect(
    page.locator("main").getByText("owner@pilot-electronics.local").first(),
  ).toBeVisible();

  // 3. Navigate to Catalog (/admin/catalog), create a product and configure ROLL conversion
  await page.getByRole("link", { name: "Products & Prices", exact: true }).click();
  await page.waitForURL("**/admin/catalog");
  await expect(page.getByRole("heading", { name: "Products, Units & Prices" })).toBeVisible();

  await page.getByTestId("catalog-new-product-button").click();
  await page.waitForURL("**/admin/catalog/new*");
  const createProductPage = page.getByTestId("product-form-page");
  await expect(createProductPage).toBeVisible();

  // Wait for units to load in the Base Unit select box, pick MTR (Meter)
  const baseUnitSelect = createProductPage.getByLabel("Base Unit", { exact: true });
  await expect(baseUnitSelect).toBeVisible();
  await expect(baseUnitSelect.locator("option", { hasText: "MTR" })).toBeAttached();
  const mtrValue = await baseUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    const mtrOption = Array.from(select.options).find((o) => o.text.startsWith("MTR"));
    return mtrOption?.value ?? select.options[0]?.value ?? "";
  });
  await baseUnitSelect.selectOption(mtrValue);

  await createProductPage.getByLabel("SKU", { exact: true }).fill(sku);
  await createProductPage.getByLabel("Product name", { exact: true }).fill(productName);
  await createProductPage.getByLabel(/Selling price/i).fill("700");
  await createProductPage.getByRole("button", { name: "Create Product", exact: true }).click();

  await page.waitForURL(/\/admin\/catalog(?:\?.*)?$/);
  await expect(page.getByText(`Created product ${sku} — ${productName}.`).first()).toBeVisible();
  await page.getByRole("searchbox", { name: "Search products", exact: true }).fill(sku);
  const productRow = page.locator("tr", { hasText: sku });
  await expect(productRow).toBeVisible();

  // Configure secondary unit conversion (1 ROLL = 90 MTR) on full-page product detail route
  await productRow.click();
  await page.waitForURL(/\/admin\/catalog\/[^/?#]+/);
  const productDetailPage = page.getByTestId("product-detail-page");
  await expect(productDetailPage).toBeVisible();

  const altUnitSelect = productDetailPage.getByLabel("Alternate Unit", { exact: true });
  await expect(altUnitSelect).toBeVisible();
  await expect(altUnitSelect.locator("option", { hasText: "ROLL" })).toBeAttached();
  const rollValue = await altUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    const rollOption = Array.from(select.options).find((o) => o.text.startsWith("ROLL"));
    return rollOption?.value ?? select.options[1]?.value ?? "";
  });
  await altUnitSelect.selectOption(rollValue);
  await productDetailPage.locator("#conv-factor").fill("90");
  await productDetailPage.getByRole("button", { name: "Save Unit Conversion" }).click();
  await expect(page.getByText("Saved product unit conversions.").first()).toBeVisible();

  await productDetailPage.getByTestId("page-header-back-link").click();
  await page.waitForURL(/\/admin\/catalog(?:\?.*)?$/);

  // 4. Navigate to Inventory (/admin/inventory) & submit opening stock for the new SKU
  await page.getByRole("link", { name: "Stock & Inventory", exact: true }).click();
  await page.waitForURL("**/admin/inventory");
  await expect(page.getByRole("heading", { name: "Stock & Inventory Control" })).toBeVisible();

  await page.getByTestId("inventory-adjust-stock-button").click();
  await page.waitForURL("**/admin/inventory/adjustments/new*");
  const adjustPage = page.getByTestId("inventory-adjust-form-page");
  await expect(adjustPage).toBeVisible();

  const adjProductSelect = adjustPage.getByLabel("Product", { exact: true });
  await expect(adjProductSelect.locator("option", { hasText: sku })).toBeAttached();
  const targetProdOptionValue = await adjProductSelect.evaluate((el, targetSku) => {
    const select = el as HTMLSelectElement;
    const found = Array.from(select.options).find((o) => o.text.startsWith(targetSku));
    return found?.value ?? "";
  }, sku);
  expect(targetProdOptionValue).not.toBe("");
  await adjProductSelect.selectOption(targetProdOptionValue);

  await adjustPage.getByLabel("Reason", { exact: true }).selectOption("OPENING");
  await adjustPage.getByLabel("Quantity delta", { exact: true }).fill("90");
  await adjustPage.getByLabel(/Unit cost in selected unit/i).fill("500");
  await adjustPage.getByRole("button", { name: "Submit Adjustment" }).click();
  await page.waitForURL(/\/admin\/inventory(?:\?.*)?$/);
  await expect(page.getByText(/Recorded ADJ-/).first()).toBeVisible();

  // Search balances to verify 90.00 MTR on hand (ADR-0018 default 2dp display) and 500.00 MMK WAC
  await page.getByRole("searchbox", { name: "Search SKU or product", exact: true }).fill(sku);
  await expect(
    page.locator("tr", { hasText: sku }).getByRole("cell", { name: "90.00 MTR" }),
  ).toBeVisible();

  // 5. Navigate to Purchases (/admin/purchases): create supplier, create Draft PO, receive & pay
  await page.getByRole("link", { name: "Suppliers & Purchases", exact: true }).click();
  await page.waitForURL("**/admin/purchases");
  await expect(page.getByRole("heading", { name: "Suppliers & Purchases" })).toBeVisible();

  await page.getByTestId("purchases-tab-suppliers").click();
  await page.getByTestId("purchases-new-supplier-button").click();
  await page.waitForURL("**/admin/purchases/suppliers/new*");
  const supplierCreatePage = page.getByTestId("supplier-create-page");
  await expect(supplierCreatePage).toBeVisible();

  await supplierCreatePage.getByLabel("Supplier code", { exact: true }).fill(supplierCode);
  await supplierCreatePage.getByLabel("Supplier name", { exact: true }).fill(supplierName);
  await supplierCreatePage
    .locator("form")
    .getByRole("button", { name: "Create Supplier", exact: true })
    .click();
  await page.waitForURL(/\/admin\/purchases(?:\?.*)?$/);
  await expect(
    page.getByText(`Created supplier ${supplierCode} — ${supplierName}.`).first(),
  ).toBeVisible();

  await page.getByTestId("purchases-tab-orders").click();
  await page.getByTestId("purchases-new-po-button").click();
  await page.waitForURL("**/admin/purchases/new*");
  const poCreatePage = page.getByTestId("purchase-create-page");
  await expect(poCreatePage).toBeVisible();

  const poSupplierSelect = poCreatePage.getByLabel("Supplier", { exact: true });
  await expect(poSupplierSelect.locator("option", { hasText: supplierCode })).toBeAttached();
  const targetSupVal = await poSupplierSelect.evaluate((el, code) => {
    const select = el as HTMLSelectElement;
    const found = Array.from(select.options).find((o) => o.text.startsWith(code));
    return found?.value ?? "";
  }, supplierCode);
  expect(targetSupVal).not.toBe("");
  await poSupplierSelect.selectOption(targetSupVal);

  const poLineProductSelect = poCreatePage.getByLabel("Product #1", { exact: true });
  await expect(poLineProductSelect.locator("option", { hasText: sku })).toBeAttached();
  await poLineProductSelect.selectOption(targetProdOptionValue);
  await poCreatePage.getByLabel("Ordered qty").fill("90");
  await poCreatePage.getByLabel(/Unit cost/i).fill("600");
  await poCreatePage
    .locator("form")
    .getByRole("button", { name: "Create Draft PO", exact: true })
    .click();

  await expect(page.getByText(/Created draft purchase order PO-/).first()).toBeVisible();

  // Creating a draft PO navigates directly to the full-page PO detail route: receive goods & settle AP payment
  await page.waitForURL(/\/admin\/purchases\/(?!new|suppliers|payments)[^/?#]+/);
  const poDetailPage = page.getByTestId("purchase-detail-page");
  await expect(poDetailPage).toBeVisible();
  await poDetailPage.getByRole("button", { name: "Post Full Receive (Create GRN)" }).click();
  await expect(page.getByText(/status to RECEIVED\./).first()).toBeVisible();

  await poDetailPage.getByLabel(/Payment amount/i).fill("54000");
  await poDetailPage.getByLabel(/Reference no/i).fill(`REF-${uniqueSuffix}`);
  await poDetailPage.getByRole("button", { name: "Record Supplier Payment" }).click();
  await expect(
    page.getByText(/Recorded payment on PO-.*Outstanding: 0\.00 MMK/).first(),
  ).toBeVisible();
});
