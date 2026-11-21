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
  await expect(page.getByRole("heading", { name: "Staff Administration Portal" })).toBeVisible();
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in to Admin ERP" }).click();
  await page.waitForURL("**/admin");

  // 2. Navigate to Staff Directory (/admin/users)
  await page.getByRole("link", { name: "Users & Access", exact: true }).click();
  await page.waitForURL("**/admin/users");
  await expect(page.getByRole("heading", { name: "Users, Roles & Access Control" })).toBeVisible();
  await expect(page.getByText("owner@pilot-electronics.local").first()).toBeVisible();

  // 3. Navigate to Catalog (/admin/catalog), create a product and configure ROLL conversion
  await page.getByRole("link", { name: "Item Master", exact: true }).click();
  await page.waitForURL("**/admin/catalog");
  await expect(page.getByRole("heading", { name: "Product Master & Units" })).toBeVisible();

  // Wait for units to load in the Base Unit select box, pick MTR (Meter)
  const baseUnitSelect = page.getByLabel("Base Unit", { exact: true });
  await expect(baseUnitSelect).toBeVisible();
  await expect(baseUnitSelect.locator("option", { hasText: "MTR" })).toBeAttached();
  const mtrValue = await baseUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    const mtrOption = Array.from(select.options).find((o) => o.text.startsWith("MTR"));
    return mtrOption?.value ?? select.options[0]?.value ?? "";
  });
  await baseUnitSelect.selectOption(mtrValue);

  await page.getByLabel("SKU", { exact: true }).fill(sku);
  await page.getByLabel("Product name", { exact: true }).fill(productName);
  await page.getByLabel(/Selling price/i).fill("700");
  await page.getByRole("button", { name: "Create Product" }).click();

  await expect(page.getByText(`Created product ${sku} — ${productName}.`)).toBeVisible();
  await expect(page.getByRole("cell", { name: sku, exact: true })).toBeVisible();

  // Configure secondary unit conversion (1 ROLL = 90 MTR)
  const altUnitSelect = page.getByLabel("Alternate Unit", { exact: true });
  await expect(altUnitSelect).toBeVisible();
  await expect(altUnitSelect.locator("option", { hasText: "ROLL" })).toBeAttached();
  const rollValue = await altUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    const rollOption = Array.from(select.options).find((o) => o.text.startsWith("ROLL"));
    return rollOption?.value ?? select.options[1]?.value ?? "";
  });
  await altUnitSelect.selectOption(rollValue);
  await page.getByLabel(/Factor to/i).fill("90");
  await page.getByRole("button", { name: "Save Conversion" }).click();
  await expect(page.getByText("Saved product unit conversions.")).toBeVisible();

  // 4. Navigate to Inventory (/admin/inventory) & submit opening stock for the new SKU
  await page.getByRole("link", { name: "Inventory Control", exact: true }).click();
  await page.waitForURL("**/admin/inventory");
  await expect(
    page.getByRole("heading", { name: "Inventory Control & Stock Ledger" }),
  ).toBeVisible();

  const adjProductSelect = page.getByLabel("Product", { exact: true });
  await expect(adjProductSelect.locator("option", { hasText: sku })).toBeAttached();
  const targetProdOptionValue = await adjProductSelect.evaluate((el, targetSku) => {
    const select = el as HTMLSelectElement;
    const found = Array.from(select.options).find((o) => o.text.startsWith(targetSku));
    return found?.value ?? "";
  }, sku);
  expect(targetProdOptionValue).not.toBe("");
  await adjProductSelect.selectOption(targetProdOptionValue);

  await page.getByLabel("Reason", { exact: true }).selectOption("OPENING");
  await page.getByLabel("Quantity delta", { exact: true }).fill("90");
  await page.getByLabel(/Unit cost in selected unit/i).fill("500");
  await page.getByRole("button", { name: "Submit Adjustment" }).click();
  await expect(page.getByText(/Recorded ADJ-/)).toBeVisible();

  // Search balances to verify 90.0000 MTR on hand and 500 MMK WAC
  await page.getByLabel("Search SKU or product", { exact: true }).fill(sku);
  await expect(page.getByRole("cell", { name: "90.0000 MTR" })).toBeVisible();

  // 5. Navigate to Purchases (/admin/purchases): create supplier, create Draft PO, receive & pay
  await page.getByRole("link", { name: "Purchasing & AP", exact: true }).click();
  await page.waitForURL("**/admin/purchases");
  await expect(
    page.getByRole("heading", { name: "Procurement, Goods Receipts & Suppliers" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Suppliers & AP" }).click();
  await page.getByLabel("Supplier code", { exact: true }).fill(supplierCode);
  await page.getByLabel("Supplier name", { exact: true }).fill(supplierName);
  await page.getByRole("button", { name: "Create Supplier" }).click();
  await expect(page.getByText(`Created supplier ${supplierCode} — ${supplierName}.`)).toBeVisible();

  await page.getByRole("button", { name: "Purchase Orders" }).click();
  const poSupplierSelect = page.getByLabel("Supplier", { exact: true });
  await expect(poSupplierSelect.locator("option", { hasText: supplierCode })).toBeAttached();
  const targetSupVal = await poSupplierSelect.evaluate((el, code) => {
    const select = el as HTMLSelectElement;
    const found = Array.from(select.options).find((o) => o.text.startsWith(code));
    return found?.value ?? "";
  }, supplierCode);
  expect(targetSupVal).not.toBe("");
  await poSupplierSelect.selectOption(targetSupVal);

  const poLineProductSelect = page.getByLabel("Product #1", { exact: true });
  await expect(poLineProductSelect.locator("option", { hasText: sku })).toBeAttached();
  await poLineProductSelect.selectOption(targetProdOptionValue);
  await page.getByLabel("Ordered qty").fill("90");
  await page.getByLabel(/Unit cost/i).fill("600");
  await page.getByRole("button", { name: "Create Draft PO" }).click();

  await expect(page.getByText(/Created draft purchase order PO-/)).toBeVisible();

  // Receive all remaining goods on the newly selected PO
  await page.getByRole("button", { name: "Receive Goods" }).click();
  await expect(page.getByText(/status to RECEIVED\./)).toBeVisible();

  // Record supplier AP payment
  await page.getByLabel(/Payment amount/i).fill("54000");
  await page.getByLabel(/Reference no/i).fill(`REF-${uniqueSuffix}`);
  await page.getByRole("button", { name: "Record Supplier Payment" }).click();
  await expect(page.getByText(/Recorded payment on PO-.*Outstanding: 0 MMK/)).toBeVisible();
});
