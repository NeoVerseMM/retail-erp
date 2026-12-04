import { expect, test } from "@playwright/test";

test("Phase 4 (ADR-0015) Staff Admin ERP workflow: Product Attachments, M:N Suppliers, GRN, Supplier Invoices & Purchase Returns", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const uniqueSuffix = Date.now().toString().slice(-6);
  const sku = `E2E-P4-${uniqueSuffix}`;
  const productName = `E2E Phase4 Cable ${uniqueSuffix}`;
  const attachmentName = `datasheet-${uniqueSuffix}.png`;

  const minimalPngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ]);

  // 1. Authenticate as Pilot Shop Owner
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
  await page.getByLabel("Domain code").fill("PILOT");
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in as Admin / Owner" }).click();
  await page.waitForURL("**/admin");

  // 2. Catalog: Create product with PRODUCT attachment, inspect & link SUP-0001 (M:N)
  await page.getByRole("link", { name: "Products & Prices", exact: true }).click();
  await page.waitForURL("**/admin/catalog");
  await page.getByTestId("catalog-new-product-button").click();

  const createProdDrawer = page.getByTestId("catalog-create-product-drawer");
  await expect(createProdDrawer).toBeVisible();

  const baseUnitSelect = createProdDrawer.getByLabel("Base Unit", { exact: true });
  await expect(baseUnitSelect.locator("option", { hasText: "MTR" })).toBeAttached();
  const mtrValue = await baseUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith("MTR"))?.value ?? "";
  });
  await baseUnitSelect.selectOption(mtrValue);

  await createProdDrawer.getByLabel("SKU", { exact: true }).fill(sku);
  await createProdDrawer.getByLabel("Product name", { exact: true }).fill(productName);
  await createProdDrawer.getByLabel(/Selling price/i).fill("1200");
  await createProdDrawer.locator("#prod-attachment").setInputFiles({
    name: attachmentName,
    mimeType: "image/png",
    buffer: minimalPngBuffer,
  });
  await expect(createProdDrawer.getByText(`Uploaded: ${attachmentName}`)).toBeVisible();

  await createProdDrawer.getByRole("button", { name: "Create Product", exact: true }).click();
  await expect(page.getByText(`Created product ${sku} — ${productName}.`).first()).toBeVisible();

  const prodRow = page.locator("tr", { hasText: sku });
  await prodRow.click();

  const inspectorDrawer = page.getByTestId("catalog-unit-conversions-drawer");
  await expect(inspectorDrawer).toBeVisible();
  await expect(inspectorDrawer.getByText(attachmentName)).toBeVisible();

  const linkSupSelect = inspectorDrawer.locator("#link-sup-id");
  await expect(linkSupSelect.locator("option", { hasText: "SUP-0001" })).toBeAttached();
  const supVal = await linkSupSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith("SUP-0001"))?.value ?? "";
  });
  await linkSupSelect.selectOption(supVal);
  await inspectorDrawer.locator("#link-sup-sku").fill(`VEND-${uniqueSuffix}`);
  await inspectorDrawer.locator("#link-sup-price").fill("550.0000");
  await inspectorDrawer.locator("#link-sup-lead").fill("3");
  await inspectorDrawer.locator("#link-sup-preferred").check();
  await inspectorDrawer.getByRole("button", { name: "Link Supplier", exact: true }).click();
  await expect(page.getByText(`Linked supplier SUP-0001 to ${sku}.`).first()).toBeVisible();

  await inspectorDrawer.getByRole("button", { name: /^Close/i }).click();
  await expect(inspectorDrawer).not.toBeVisible();

  // 3. Purchases: Verify M:N Supplier Catalog drawer, then PO -> partial GRN -> Supplier Invoice -> Payment -> Purchase Return
  await page.getByRole("link", { name: "Suppliers & Purchases", exact: true }).click();
  await page.waitForURL("**/admin/purchases");

  await page.getByRole("button", { name: "Suppliers & AP" }).click();
  const supRow = page.locator("tr", { hasText: "SUP-0001" }).first();
  await supRow.click();
  const supplierDetailDrawer = page.getByTestId("supplier-detail-drawer");
  await expect(supplierDetailDrawer).toBeVisible();
  await supplierDetailDrawer.getByRole("button", { name: "Products", exact: true }).click();
  const supProdDrawer = page.getByTestId("purchases-supplier-products-drawer");
  await expect(supProdDrawer).toBeVisible();
  await expect(supProdDrawer.getByText(sku).first()).toBeVisible();
  await supProdDrawer.getByRole("button", { name: /^Close/i }).click();
  await expect(supProdDrawer).not.toBeVisible();

  await page.getByRole("button", { name: "Purchase Orders" }).click();
  await page.getByTestId("purchases-new-po-button").click();
  const poDrawer = page.getByTestId("purchases-create-po-drawer");
  await expect(poDrawer).toBeVisible();

  await poDrawer.getByLabel("Supplier", { exact: true }).selectOption(supVal);
  const poProdSelect = poDrawer.getByLabel("Product #1", { exact: true });
  await expect(poProdSelect.locator("option", { hasText: sku })).toBeAttached();
  const prodVal = await poProdSelect.evaluate((el, targetSku) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith(targetSku))?.value ?? "";
  }, sku);
  await poProdSelect.selectOption(prodVal);
  await poDrawer.getByLabel("Ordered qty").fill("10");
  await poDrawer.getByLabel(/Unit cost/i).fill("500");
  await poDrawer.getByRole("button", { name: "Create Draft PO", exact: true }).click();

  const poInspector = page.getByTestId("purchases-inspector-drawer");
  await expect(poInspector).toBeVisible();

  await poInspector.locator("#po-grn-notes").fill("Delivered Box 1");
  await poInspector.getByLabel(`Receive quantity for ${sku}`).fill("6");
  await poInspector
    .getByRole("button", { name: "Post Partial Receive (Create GRN)", exact: true })
    .click();
  await expect(page.getByText(/status to PARTIALLY_RECEIVED\./).first()).toBeVisible();
  await expect(poInspector.getByText(/GRN-/).first()).toBeVisible();
  await expect(poInspector.getByText(/Delivered Box 1/).first()).toBeVisible();

  // Record Supplier Invoice matched against GRN
  const sinvGrnSelect = poInspector.locator("#sinv-grn");
  const grnOptionVal = await sinvGrnSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith("GRN-"))?.value ?? "";
  });
  await sinvGrnSelect.selectOption(grnOptionVal);
  await poInspector.locator("#sinv-ref").fill(`BILL-${uniqueSuffix}`);
  await poInspector.locator("#sinv-subtotal").fill("3000.00");
  await poInspector.getByRole("button", { name: "Record Supplier Invoice", exact: true }).click();
  await expect(page.getByText(/Recorded supplier invoice SINV-/).first()).toBeVisible();

  // Record partial AP payment against the Supplier Invoice
  const paySinvSelect = poInspector.locator("#pay-sinv");
  const sinvOptionVal = await paySinvSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith("SINV-"))?.value ?? "";
  });
  await paySinvSelect.selectOption(sinvOptionVal);
  await poInspector.locator("#pay-amount").fill("1000.00");
  await poInspector.locator("#pay-ref").fill(`PAY-${uniqueSuffix}`);
  await poInspector.getByRole("button", { name: "Record Supplier Payment", exact: true }).click();
  await expect(page.getByText(/Recorded payment on PO-/).first()).toBeVisible();

  // Record Purchase Return linked to the Supplier Invoice
  await poInspector.locator("#pret-reason").fill(`Damaged wire ends ${uniqueSuffix}`);
  await poInspector.locator("#pret-sinv").selectOption(sinvOptionVal);
  await poInspector.getByLabel(`Return quantity for ${sku}`).fill("2");
  await poInspector.getByRole("button", { name: "Record Purchase Return", exact: true }).click();
  await expect(page.getByText(/Recorded purchase return PRET-/).first()).toBeVisible();
  await expect(poInspector.getByText(/PRET-/).first()).toBeVisible();

  await poInspector.getByRole("button", { name: /^Close / }).click();
  await expect(poInspector).not.toBeVisible();

  // 4. Inventory: Verify PURCHASE_RETURN movement ledger filter shows the returned SKU
  await page.getByRole("link", { name: "Stock & Inventory", exact: true }).click();
  await page.waitForURL("**/admin/inventory");
  await page.getByRole("tab", { name: /Movement Ledger/i }).click();
  await page.getByRole("button", { name: "Purchase Return", exact: true }).click();
  await expect(page.getByText(sku).first()).toBeVisible();
});
