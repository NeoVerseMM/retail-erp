import { expect, test } from "@playwright/test";

test("Milestone 3 Staff Admin ERP workflow: Customers, POS Checkout, Invoices & Returns, Payments & Receipts", async ({
  page,
}) => {
  const uniqueSuffix = Date.now().toString().slice(-6);
  const custCode = `E2E-CUST-${uniqueSuffix}`;
  const custName = `E2E Contractor ${uniqueSuffix}`;
  const custPhone = `099${uniqueSuffix}12`;
  const sku = `E2E-M3-${uniqueSuffix}`;

  // 1. Authenticate once as Pilot Shop Owner
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Staff Administration Portal" })).toBeVisible();
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in to Admin ERP" }).click();
  await page.waitForURL("**/admin");

  // 2. Seed a fresh product + opening stock quickly via Catalog + Inventory so stock never hits 0 across repeated runs
  await page.getByRole("link", { name: "Item Master", exact: true }).click();
  await page.waitForURL("**/admin/catalog");
  const baseUnitSelect = page.getByLabel("Base Unit", { exact: true });
  await expect(baseUnitSelect.locator("option", { hasText: "PCS" })).toBeAttached();
  const pcsVal = await baseUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith("PCS"))?.value ?? "";
  });
  await baseUnitSelect.selectOption(pcsVal);
  await page.getByLabel("SKU", { exact: true }).fill(sku);
  await page.getByLabel("Product name", { exact: true }).fill(`LED Floodlight ${uniqueSuffix}`);
  await page.getByLabel(/Selling price/i).fill("10000");
  await page.getByRole("button", { name: "Create Product" }).click();
  await expect(page.getByText(`Created product ${sku}`)).toBeVisible();

  await page.getByRole("link", { name: "Inventory Control", exact: true }).click();
  await page.waitForURL("**/admin/inventory");
  const adjProductSelect = page.getByLabel("Product", { exact: true });
  await expect(adjProductSelect.locator("option", { hasText: sku })).toBeAttached();
  const targetProdVal = await adjProductSelect.evaluate((el, targetSku) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith(targetSku))?.value ?? "";
  }, sku);
  await adjProductSelect.selectOption(targetProdVal);
  await page.getByLabel("Reason", { exact: true }).selectOption("OPENING");
  await page.getByLabel("Quantity delta", { exact: true }).fill("20");
  await page.getByLabel(/Unit cost in selected unit/i).fill("6000");
  await page.getByRole("button", { name: "Submit Adjustment" }).click();
  await expect(page.getByText(/Recorded ADJ-/)).toBeVisible();

  // 3. Create Customer & Provision Mobile Customer Portal Credentials (/admin/customers)
  await page.getByRole("link", { name: "Customers", exact: true }).click();
  await page.waitForURL("**/admin/customers");
  await expect(page.getByRole("heading", { name: "Customer Directory & Credit" })).toBeVisible();

  await page.getByLabel("Customer code", { exact: true }).fill(custCode);
  await page.getByLabel("Customer name", { exact: true }).fill(custName);
  await page.getByLabel("Customer phone", { exact: true }).fill(custPhone);
  await page.getByLabel(/Credit limit/i).fill("500000");
  await page.getByRole("button", { name: "Create Customer" }).click();
  await expect(page.getByText(`Created customer ${custCode} — ${custName}.`)).toBeVisible();

  const custRow = page.locator("tr", { hasText: custCode });
  await custRow.getByRole("button", { name: "Enable Portal" }).click();
  await expect(
    page.getByRole("heading", { name: new RegExp(`Mobile Portal Access — ${custCode}`) }),
  ).toBeVisible();
  await page.getByLabel(/passcode/i).fill("246810");
  await page.getByRole("button", { name: "Save Portal Access" }).click();
  await expect(page.getByText(`Saved Mobile Portal access for ${custCode}`)).toBeVisible();

  // 4. POS Counter Checkout (/admin/pos) with flexible unit pricing + partial cash payment -> Printable Receipt dialog
  await page.getByRole("link", { name: "Point of Sale", exact: true }).click();
  await page.waitForURL("**/admin/pos");
  await expect(page.getByRole("heading", { name: "Point of Sale (POS)" })).toBeVisible();

  const posCustSelect = page.getByLabel("Customer", { exact: true });
  await expect(posCustSelect.locator("option", { hasText: custCode })).toBeAttached();
  const targetCustVal = await posCustSelect.evaluate((el, code) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith(code))?.value ?? "";
  }, custCode);
  await posCustSelect.selectOption(targetCustVal);

  const posProdSelect = page.getByLabel("Cart item #1", { exact: true });
  await expect(posProdSelect.locator("option", { hasText: sku })).toBeAttached();
  await posProdSelect.selectOption(targetProdVal);

  await page.getByLabel("Qty #1", { exact: true }).fill("3");
  await page.getByLabel("Actual unit price", { exact: true }).fill("9500");
  await page.getByRole("button", { name: "Calculate Totals" }).click();
  await expect(page.getByText("28500 MMK").first()).toBeVisible();

  await page.getByLabel("Tender amount #1", { exact: true }).fill("10000");
  await page.getByRole("button", { name: "Complete Checkout" }).click();

  // Receipt modal appears automatically for the upfront partial cash payment
  await expect(page.getByRole("heading", { name: /Receipt RCP-/ })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/Completed sale SAL-/)).toBeVisible();

  // 5. Inspect Finalized Invoice & Issue Partial Sales Return (/admin/invoices)
  await page.getByRole("link", { name: "Sales Invoices", exact: true }).click();
  await page.waitForURL("**/admin/invoices");
  await expect(page.getByRole("heading", { name: "Sales Invoices & Returns" })).toBeVisible();

  const invRow = page.locator("tr", { hasText: custName }).first();
  await expect(invRow).toBeVisible();
  await invRow.getByRole("button", { name: "Inspect" }).click();
  await expect(page.getByText(/Open AR: 18500 MMK/)).toBeVisible();

  await page.getByRole("button", { name: "Issue Sales Return" }).click();
  await page.getByLabel(/Return qty/i).fill("1");
  await page.getByLabel("Return reason", { exact: true }).fill("1 floodlight damaged in transit");
  await page.getByRole("button", { name: "Submit Sales Return" }).click();
  await expect(page.getByText(/Issued sales return RET-/)).toBeVisible();
  await expect(page.getByText(/Open AR: 9000 MMK/)).toBeVisible();

  // 6. Settle Remaining Open AR Balance & Inspect Printable Receipt (/admin/payments)
  await page.getByRole("link", { name: "Receipts & AR", exact: true }).click();
  await page.waitForURL("**/admin/payments");
  await expect(page.getByRole("heading", { name: "Customer Receipts & Payments" })).toBeVisible();

  const payCustSelect = page.getByLabel("Payment Customer", { exact: true });
  await expect(payCustSelect.locator("option", { hasText: custCode })).toBeAttached();
  await payCustSelect.selectOption(targetCustVal);

  const allocInput = page.getByLabel(/Allocate to INV-/).first();
  await expect(allocInput).toBeVisible();
  await allocInput.fill("9000");
  await page.getByLabel(/Payment amount/i).fill("9000");
  await page.getByLabel(/Reference no/i).fill(`PAY-E2E-${uniqueSuffix}`);
  await page.getByRole("button", { name: "Record Payment" }).click();

  await expect(page.getByRole("heading", { name: /Receipt RCP-/ })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/Recorded PAY-/)).toBeVisible();
});
