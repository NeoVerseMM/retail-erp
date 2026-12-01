import { expect, test } from "@playwright/test";
import { ensureOpenCashDrawerForTodayApi } from "./helpers/pos-drawer-helper";

test("Milestone 3 Staff Admin ERP workflow: Customers, POS Checkout, Invoices & Returns, Payments & Receipts", async ({
  page,
  request: apiRequest,
}) => {
  test.setTimeout(90_000);
  const uniqueSuffix = Date.now().toString().slice(-6);
  const custCode = `E2E-CUST-${uniqueSuffix}`;
  const custName = `E2E Contractor ${uniqueSuffix}`;
  const custPhone = `099${uniqueSuffix}12`;
  const sku = `E2E-M3-${uniqueSuffix}`;

  // Ensure PILOT owner has an active cash drawer session open for today before POS checkout
  await ensureOpenCashDrawerForTodayApi(apiRequest, {
    domainCode: "PILOT",
    email: "owner@pilot-electronics.local",
  });

  // 1. Authenticate once as Pilot Shop Owner
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Duwun Star Shop ERP" })).toBeVisible();
  await page.getByLabel("Domain code").fill("PILOT");
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in as Admin / Owner" }).click();
  await page.waitForURL("**/admin");

  // 2. Seed a fresh product + opening stock quickly via Catalog + Inventory so stock never hits 0 across repeated runs
  await page.getByRole("link", { name: "Products & Prices", exact: true }).click();
  await page.waitForURL("**/admin/catalog");
  await page.getByTestId("catalog-new-product-button").click();
  const createProdDrawer = page.getByTestId("catalog-create-product-drawer");
  await expect(createProdDrawer).toBeVisible();

  const baseUnitSelect = createProdDrawer.getByLabel("Base Unit", { exact: true });
  await expect(baseUnitSelect.locator("option", { hasText: "PCS" })).toBeAttached();
  const pcsVal = await baseUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith("PCS"))?.value ?? "";
  });
  await baseUnitSelect.selectOption(pcsVal);
  await createProdDrawer.getByLabel("SKU", { exact: true }).fill(sku);
  await createProdDrawer
    .getByLabel("Product name", { exact: true })
    .fill(`LED Floodlight ${uniqueSuffix}`);
  await createProdDrawer.getByLabel(/Selling price/i).fill("10000");
  await createProdDrawer.getByRole("button", { name: "Create Product", exact: true }).click();
  await expect(page.getByText(`Created product ${sku}`).first()).toBeVisible();
  await expect(createProdDrawer).not.toBeVisible();

  await page.getByRole("link", { name: "Stock & Inventory", exact: true }).click();
  await page.waitForURL("**/admin/inventory");
  await page.getByTestId("inventory-adjust-stock-button").click();
  const adjustDrawer = page.getByTestId("inventory-adjust-drawer");
  await expect(adjustDrawer).toBeVisible();

  const adjProductSelect = adjustDrawer.getByLabel("Product", { exact: true });
  await expect(adjProductSelect.locator("option", { hasText: sku })).toBeAttached();
  const targetProdVal = await adjProductSelect.evaluate((el, targetSku) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith(targetSku))?.value ?? "";
  }, sku);
  await adjProductSelect.selectOption(targetProdVal);
  await adjustDrawer.getByLabel("Reason", { exact: true }).selectOption("OPENING");
  await adjustDrawer.getByLabel("Quantity delta", { exact: true }).fill("20");
  await adjustDrawer.getByLabel(/Unit cost in selected unit/i).fill("6000");
  await adjustDrawer.getByRole("button", { name: "Submit Adjustment", exact: true }).click();
  await expect(page.getByText(/Recorded ADJ-/).first()).toBeVisible();
  await expect(adjustDrawer).not.toBeVisible();

  // 3. Create Customer & Provision Mobile Customer Portal Credentials (/admin/customers)
  await page.getByRole("link", { name: "Customers & Credit", exact: true }).click();
  await page.waitForURL("**/admin/customers");
  await expect(page.getByRole("heading", { name: "Customers & Credit Balances" })).toBeVisible();

  await page.getByTestId("customers-new-button").click();
  const createCustDrawer = page.getByTestId("customers-create-drawer");
  await expect(createCustDrawer).toBeVisible();

  await createCustDrawer.getByLabel("Customer code", { exact: true }).fill(custCode);
  await createCustDrawer.getByLabel("Customer name", { exact: true }).fill(custName);
  await createCustDrawer.getByLabel("Customer phone", { exact: true }).fill(custPhone);
  await createCustDrawer.getByLabel(/Credit limit/i).fill("500000");
  await createCustDrawer.getByRole("button", { name: "Create Customer", exact: true }).click();
  await expect(page.getByText(`Created customer ${custCode} — ${custName}.`).first()).toBeVisible();
  await expect(createCustDrawer).not.toBeVisible();

  const custRow = page.locator("tr", { hasText: custCode });
  await custRow.click();
  const custDetailDrawer = page.getByTestId("customer-detail-drawer");
  await expect(custDetailDrawer).toBeVisible();
  await custDetailDrawer.getByRole("button", { name: "Enable Portal" }).click();
  await expect(
    page.getByRole("heading", { name: new RegExp(`Mobile Portal Access — ${custCode}`) }),
  ).toBeVisible();
  await page.getByLabel(/passcode/i).fill("246810");
  await page.getByRole("button", { name: "Save Portal Access" }).click();
  await expect(page.getByText(`Saved Mobile Portal access for ${custCode}`).first()).toBeVisible();
  await custDetailDrawer.getByRole("button", { name: /^Close/i }).click();
  await expect(custDetailDrawer).not.toBeVisible();

  // 4. POS Counter Checkout (/admin/pos) with flexible unit pricing + partial cash payment -> Printable Receipt dialog
  await page.getByRole("link", { name: "POS Counter", exact: true }).click();
  await page.waitForURL("**/admin/pos");
  await expect(page.getByRole("heading", { name: "POS Counter" })).toBeVisible();

  await page.getByTestId("pos-customer-picker-trigger").click();
  const custModal = page.getByTestId("pos-customer-picker-modal");
  await expect(custModal).toBeVisible();
  await custModal.locator("#pos-customer-search-input").fill(custCode);
  await custModal
    .locator('[data-testid^="pos-customer-option-"]', { hasText: custCode })
    .first()
    .click();

  const posProdSelect = page.getByLabel("Cart item #1", { exact: true });
  await expect(posProdSelect.locator("option", { hasText: sku })).toBeAttached();
  await posProdSelect.selectOption(targetProdVal);

  await page.getByLabel("Qty #1", { exact: true }).fill("3");
  await page.getByLabel("Selling price #1", { exact: true }).fill("9500");
  await expect(page.getByText("28,500.00 MMK").first()).toBeVisible();

  await page.getByTestId("pos-continue-checkout").click();
  await page.getByLabel("Tender amount #1", { exact: true }).fill("10000");
  await page.getByTestId("pos-complete-checkout-btn").click();

  // Printable thermal invoice dialog opens automatically after POS checkout
  await expect(page.getByTestId("invoice-print-sheet")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/Completed sale SAL-/).first()).toBeVisible();

  // 5. Inspect Finalized Invoice & Issue Partial Sales Return (/admin/invoices)
  await page.getByRole("link", { name: "Sales Invoices", exact: true }).click();
  await page.waitForURL("**/admin/invoices");
  await expect(page.getByRole("heading", { name: "Sales Invoices & Returns" })).toBeVisible();

  const invRow = page.locator("tr", { hasText: custName }).first();
  await expect(invRow).toBeVisible();
  await invRow.click();

  const inspectorDrawer = page.getByTestId("invoices-inspector-drawer");
  await expect(inspectorDrawer).toBeVisible();
  await expect(inspectorDrawer.getByText(/Open AR: 18,500\.00 MMK/)).toBeVisible();

  await inspectorDrawer.getByRole("button", { name: "Issue Sales Return" }).click();
  await page.getByLabel(/Return qty/i).fill("1");
  await page.getByLabel("Return reason", { exact: true }).fill("1 floodlight damaged in transit");
  await page.getByRole("button", { name: "Submit Sales Return" }).click();
  await expect(page.getByText(/Issued sales return RET-/).first()).toBeVisible();
  await expect(inspectorDrawer.getByText(/Open AR: 9,000\.00 MMK/)).toBeVisible();

  await inspectorDrawer.getByRole("button", { name: /^Close/i }).click();
  await expect(inspectorDrawer).not.toBeVisible();

  // 6. Settle Remaining Open AR Balance & Inspect Printable Receipt (/admin/payments)
  await page.getByRole("link", { name: "Customer Receipts", exact: true }).click();
  await page.waitForURL("**/admin/payments");
  await expect(
    page.getByRole("heading", { name: "Customer Receipts & Collections" }),
  ).toBeVisible();

  const payCustSelect = page.getByLabel("Payment Customer", { exact: true });
  await expect(payCustSelect.locator("option", { hasText: custCode })).toBeAttached();
  const targetCustVal = await payCustSelect.evaluate((el, code) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.includes(code))?.value ?? "";
  }, custCode);
  await payCustSelect.selectOption(targetCustVal);

  const allocInput = page.getByLabel(/Allocate to INV-/).first();
  await expect(allocInput).toBeVisible();
  await allocInput.fill("9000");
  await page.getByLabel(/Payment amount/i).fill("9000");
  await page.getByLabel(/Reference no/i).fill(`PAY-E2E-${uniqueSuffix}`);
  await page.getByRole("button", { name: "Record Payment" }).click();

  await expect(page.getByRole("heading", { name: /Receipt RCP-/ })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/Recorded PAY-/).first()).toBeVisible();
});
