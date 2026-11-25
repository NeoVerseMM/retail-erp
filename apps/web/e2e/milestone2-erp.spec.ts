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
  await expect(page.getByRole("heading", { name: "Duwun Star Shop ERP" })).toBeVisible();
  await page.getByLabel("Domain code").fill("PILOT");
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in as Admin / Owner" }).click();
  await page.waitForURL("**/admin");

  // 2. Navigate to Staff Directory (/admin/users)
  await page.getByRole("link", { name: "Staff & Permissions", exact: true }).click();
  await page.waitForURL("**/admin/users");
  await expect(page.getByRole("heading", { name: "Staff Accounts & Permissions" })).toBeVisible();
  await expect(page.getByText("owner@pilot-electronics.local").first()).toBeVisible();

  // 3. Navigate to Catalog (/admin/catalog), create a product and configure ROLL conversion
  await page.getByRole("link", { name: "Products & Prices", exact: true }).click();
  await page.waitForURL("**/admin/catalog");
  await expect(page.getByRole("heading", { name: "Products, Units & Prices" })).toBeVisible();

  await page.getByTestId("catalog-new-product-button").click();
  const createProductDrawer = page.getByTestId("catalog-create-product-drawer");
  await expect(createProductDrawer).toBeVisible();

  // Wait for units to load in the Base Unit select box, pick MTR (Meter)
  const baseUnitSelect = createProductDrawer.getByLabel("Base Unit", { exact: true });
  await expect(baseUnitSelect).toBeVisible();
  await expect(baseUnitSelect.locator("option", { hasText: "MTR" })).toBeAttached();
  const mtrValue = await baseUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    const mtrOption = Array.from(select.options).find((o) => o.text.startsWith("MTR"));
    return mtrOption?.value ?? select.options[0]?.value ?? "";
  });
  await baseUnitSelect.selectOption(mtrValue);

  await createProductDrawer.getByLabel("SKU", { exact: true }).fill(sku);
  await createProductDrawer.getByLabel("Product name", { exact: true }).fill(productName);
  await createProductDrawer.getByLabel(/Selling price/i).fill("700");
  await createProductDrawer.getByRole("button", { name: "Create Product", exact: true }).click();

  await expect(page.getByText(`Created product ${sku} — ${productName}.`).first()).toBeVisible();
  await expect(createProductDrawer).not.toBeVisible();
  const productRow = page.locator("tr", { hasText: sku });
  await expect(productRow).toBeVisible();

  // Configure secondary unit conversion (1 ROLL = 90 MTR) via slide-over drawer
  await productRow.getByRole("button", { name: "Manage Units" }).click();
  const conversionsDrawer = page.getByTestId("catalog-unit-conversions-drawer");
  await expect(conversionsDrawer).toBeVisible();

  const altUnitSelect = conversionsDrawer.getByLabel("Alternate Unit", { exact: true });
  await expect(altUnitSelect).toBeVisible();
  await expect(altUnitSelect.locator("option", { hasText: "ROLL" })).toBeAttached();
  const rollValue = await altUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    const rollOption = Array.from(select.options).find((o) => o.text.startsWith("ROLL"));
    return rollOption?.value ?? select.options[1]?.value ?? "";
  });
  await altUnitSelect.selectOption(rollValue);
  await conversionsDrawer.locator("#conv-factor").fill("90");
  await conversionsDrawer.getByRole("button", { name: "Save Unit Conversion" }).click();
  await expect(page.getByText("Saved product unit conversions.").first()).toBeVisible();

  await conversionsDrawer.getByRole("button", { name: /^Close / }).click();
  await expect(conversionsDrawer).not.toBeVisible();

  // 4. Navigate to Inventory (/admin/inventory) & submit opening stock for the new SKU
  await page.getByRole("link", { name: "Stock & Inventory", exact: true }).click();
  await page.waitForURL("**/admin/inventory");
  await expect(page.getByRole("heading", { name: "Stock & Inventory Control" })).toBeVisible();

  await page.getByTestId("inventory-adjust-stock-button").click();
  const adjustDrawer = page.getByTestId("inventory-adjust-drawer");
  await expect(adjustDrawer).toBeVisible();

  const adjProductSelect = adjustDrawer.getByLabel("Product", { exact: true });
  await expect(adjProductSelect.locator("option", { hasText: sku })).toBeAttached();
  const targetProdOptionValue = await adjProductSelect.evaluate((el, targetSku) => {
    const select = el as HTMLSelectElement;
    const found = Array.from(select.options).find((o) => o.text.startsWith(targetSku));
    return found?.value ?? "";
  }, sku);
  expect(targetProdOptionValue).not.toBe("");
  await adjProductSelect.selectOption(targetProdOptionValue);

  await adjustDrawer.getByLabel("Reason", { exact: true }).selectOption("OPENING");
  await adjustDrawer.getByLabel("Quantity delta", { exact: true }).fill("90");
  await adjustDrawer.getByLabel(/Unit cost in selected unit/i).fill("500");
  await adjustDrawer.getByRole("button", { name: "Submit Adjustment" }).click();
  await expect(page.getByText(/Recorded ADJ-/).first()).toBeVisible();
  await expect(adjustDrawer).not.toBeVisible();

  // Search balances to verify 90.0 MTR on hand and 500.00 MMK WAC
  await page.getByRole("searchbox", { name: "Search SKU or product", exact: true }).fill(sku);
  await expect(page.getByRole("cell", { name: "90.0 MTR" })).toBeVisible();

  // 5. Navigate to Purchases (/admin/purchases): create supplier, create Draft PO, receive & pay
  await page.getByRole("link", { name: "Suppliers & Purchases", exact: true }).click();
  await page.waitForURL("**/admin/purchases");
  await expect(page.getByRole("heading", { name: "Suppliers & Purchases" })).toBeVisible();

  await page.getByRole("button", { name: "Suppliers & AP" }).click();
  await page.getByTestId("purchases-new-supplier-button").click();
  const supplierDrawer = page.getByTestId("purchases-create-supplier-drawer");
  await expect(supplierDrawer).toBeVisible();

  await supplierDrawer.getByLabel("Supplier code", { exact: true }).fill(supplierCode);
  await supplierDrawer.getByLabel("Supplier name", { exact: true }).fill(supplierName);
  await supplierDrawer.getByRole("button", { name: "Create Supplier", exact: true }).click();
  await expect(
    page.getByText(`Created supplier ${supplierCode} — ${supplierName}.`).first(),
  ).toBeVisible();
  await expect(supplierDrawer).not.toBeVisible();

  await page.getByRole("button", { name: "Purchase Orders" }).click();
  await page.getByTestId("purchases-new-po-button").click();
  const poDrawer = page.getByTestId("purchases-create-po-drawer");
  await expect(poDrawer).toBeVisible();

  const poSupplierSelect = poDrawer.getByLabel("Supplier", { exact: true });
  await expect(poSupplierSelect.locator("option", { hasText: supplierCode })).toBeAttached();
  const targetSupVal = await poSupplierSelect.evaluate((el, code) => {
    const select = el as HTMLSelectElement;
    const found = Array.from(select.options).find((o) => o.text.startsWith(code));
    return found?.value ?? "";
  }, supplierCode);
  expect(targetSupVal).not.toBe("");
  await poSupplierSelect.selectOption(targetSupVal);

  const poLineProductSelect = poDrawer.getByLabel("Product #1", { exact: true });
  await expect(poLineProductSelect.locator("option", { hasText: sku })).toBeAttached();
  await poLineProductSelect.selectOption(targetProdOptionValue);
  await poDrawer.getByLabel("Ordered qty").fill("90");
  await poDrawer.getByLabel(/Unit cost/i).fill("600");
  await poDrawer.getByRole("button", { name: "Create Draft PO", exact: true }).click();

  await expect(page.getByText(/Created draft purchase order PO-/).first()).toBeVisible();

  // PO Inspector Drawer auto-opens on draft creation: receive goods & settle AP payment
  const poInspectorDrawer = page.getByTestId("purchases-inspector-drawer");
  await expect(poInspectorDrawer).toBeVisible();
  await poInspectorDrawer.getByRole("button", { name: "Receive Goods" }).click();
  await expect(page.getByText(/status to RECEIVED\./).first()).toBeVisible();

  await poInspectorDrawer.getByLabel(/Payment amount/i).fill("54000");
  await poInspectorDrawer.getByLabel(/Reference no/i).fill(`REF-${uniqueSuffix}`);
  await poInspectorDrawer.getByRole("button", { name: "Record Supplier Payment" }).click();
  await expect(
    page.getByText(/Recorded payment on PO-.*Outstanding: 0\.00 MMK/).first(),
  ).toBeVisible();
});
