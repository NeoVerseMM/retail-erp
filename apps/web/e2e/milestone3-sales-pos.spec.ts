import { expect, test } from "@playwright/test";
import { ensureOpenCashDrawerForTodayApi } from "./helpers/pos-drawer-helper";

test("Milestone 3 Staff Admin ERP workflow: Customers, POS Checkout, Invoices & Returns, Payments & Receipts", async ({
  page,
  request: apiRequest,
}) => {
  test.setTimeout(90_000);
  const uniqueSuffix = Date.now().toString().slice(-6);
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
  await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
  await page.getByLabel("Domain code").fill("PILOT");
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin");

  // 2. Seed a fresh product + opening stock quickly via Catalog + Inventory so stock never hits 0 across repeated runs
  await page.getByRole("link", { name: "Products & Prices", exact: true }).click();
  await page.waitForURL("**/admin/catalog");
  await page.getByTestId("catalog-new-product-button").click();
  await page.waitForURL("**/admin/catalog/new*");
  const createProdPage = page.getByTestId("product-form-page");
  await expect(createProdPage).toBeVisible();

  const baseUnitSelect = createProdPage.getByLabel("Base Unit", { exact: true });
  await expect(baseUnitSelect.locator("option", { hasText: "PCS" })).toBeAttached();
  const pcsVal = await baseUnitSelect.evaluate((el) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith("PCS"))?.value ?? "";
  });
  await baseUnitSelect.selectOption(pcsVal);
  await createProdPage.getByLabel("SKU", { exact: true }).fill(sku);
  await createProdPage
    .getByLabel("Product name", { exact: true })
    .fill(`LED Floodlight ${uniqueSuffix}`);
  await createProdPage.getByLabel(/Selling price/i).fill("10000");
  await createProdPage.getByRole("button", { name: "Create Product", exact: true }).click();
  await page.waitForURL(/\/admin\/catalog(?:\?.*)?$/);
  await expect(page.getByText(`Created product ${sku}`).first()).toBeVisible();

  await page.getByRole("link", { name: "Stock & Inventory", exact: true }).click();
  await page.waitForURL("**/admin/inventory");
  await page.getByTestId("inventory-adjust-stock-button").click();
  await page.waitForURL("**/admin/inventory/adjustments/new*");
  const adjustPage = page.getByTestId("inventory-adjust-form-page");
  await expect(adjustPage).toBeVisible();

  const adjProductSelect = adjustPage.getByLabel("Product", { exact: true });
  await expect(adjProductSelect.locator("option", { hasText: sku })).toBeAttached();
  const targetProdVal = await adjProductSelect.evaluate((el, targetSku) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith(targetSku))?.value ?? "";
  }, sku);
  await adjProductSelect.selectOption(targetProdVal);
  await adjustPage.getByLabel("Reason", { exact: true }).selectOption("OPENING");
  await adjustPage.getByLabel("Quantity delta", { exact: true }).fill("20");
  await adjustPage.getByLabel(/Unit cost in selected unit/i).fill("6000");
  await adjustPage.getByRole("button", { name: "Submit Adjustment", exact: true }).click();
  await page.waitForURL(/\/admin\/inventory(?:\?.*)?$/);
  await expect(page.getByText(/Recorded ADJ-/).first()).toBeVisible();

  // 3. Create Customer & Provision Mobile Customer Portal Credentials (/admin/customers)
  await page.getByRole("link", { name: "Customers & Credit", exact: true }).click();
  await page.waitForURL("**/admin/customers");
  await expect(page.getByRole("heading", { name: "Customers & Credit Balances" })).toBeVisible();

  await page.getByTestId("customers-new-button").click();
  await page.waitForURL("**/admin/customers/new*");
  const createCustPage = page.getByTestId("customer-create-form-page");
  await expect(createCustPage).toBeVisible();

  const custCodeInput = createCustPage.getByTestId("customer-code-input");
  await expect(custCodeInput).toBeDisabled();
  await createCustPage.getByLabel("Customer name", { exact: true }).fill(custName);
  await createCustPage.getByLabel("Customer phone", { exact: true }).fill(custPhone);
  await createCustPage.getByLabel(/Credit limit/i).fill("500000");
  await createCustPage.getByRole("button", { name: "Create Customer", exact: true }).click();
  await page.waitForURL(/\/admin\/customers(?:\?.*)?$/);
  await expect(
    page.getByText(new RegExp(`Created customer CUST-\\d+ — ${custName}\\.`)).first(),
  ).toBeVisible();

  const custRow = page.locator("tr", { hasText: custName }).first();
  await expect(custRow).toBeVisible();
  const custCode = (await custRow.locator("td").first().innerText()).trim();
  expect(custCode).toMatch(/^CUST-\d{5,}$/);
  await custRow.click();
  await page.waitForURL(/\/admin\/customers\/(?!new)[^/?#]+/);
  const custDetailPage = page.getByTestId("customer-detail-page");
  await expect(custDetailPage).toBeVisible();
  await custDetailPage.getByRole("button", { name: "Enable Portal" }).click();
  await expect(
    page.getByRole("heading", { name: new RegExp(`Mobile Portal Access — ${custCode}`) }),
  ).toBeVisible();
  await page.getByLabel(/passcode/i).fill("246810");
  await page.getByRole("button", { name: "Save Portal Access" }).click();
  await expect(page.getByText(`Saved Mobile Portal access for ${custCode}`).first()).toBeVisible();
  await custDetailPage.getByTestId("page-header-back-link").click();
  await page.waitForURL(/\/admin\/customers(?:\?.*)?$/);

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

  // Active Cart starts empty without any "Select product..." placeholder dropdown
  await expect(page.getByTestId("pos-empty-cart-state")).toBeVisible();
  await expect(page.getByLabel("Cart item #1", { exact: true })).toHaveCount(0);

  const posSearch = page.locator("#pos-catalog-search");
  await posSearch.fill(sku);
  const prodTile = page.locator(`button[data-sku="${sku}"]`).first();
  await expect(prodTile).toBeVisible();
  await prodTile.click();
  await posSearch.fill("");

  await page.getByLabel("Qty #1", { exact: true }).fill("3");
  await page.getByTestId("pos-line-edit-0").click();
  await page.getByLabel("Selling price #1", { exact: true }).fill("9500");
  await page.getByTestId("pos-line-edit-done-0").click();
  await expect(page.getByText("28,500.00 MMK").first()).toBeVisible();

  // Verify screen-change persistence (navigate to Products & Prices and return to POS Counter)
  await page.getByRole("link", { name: "Products & Prices", exact: true }).click();
  await page.waitForURL("**/admin/catalog");
  await page.getByRole("link", { name: "POS Counter", exact: true }).click();
  await page.waitForURL("**/admin/pos");
  await expect(page.getByLabel("Qty #1", { exact: true })).toHaveValue("3");
  await expect(page.getByText("28,500.00 MMK").first()).toBeVisible();

  // Verify explicit Hold Cart & Held Carts -> Resume workflow
  await page.getByTestId("pos-hold-cart-button").click();
  await expect(page.getByTestId("pos-empty-cart-state")).toBeVisible();
  await page.getByTestId("pos-held-carts-button").click();
  await expect(page.getByTestId("pos-held-carts-dialog")).toBeVisible();
  await page.getByTestId("pos-held-cart-resume-0").click();
  await expect(page.getByLabel("Qty #1", { exact: true })).toHaveValue("3");
  await expect(page.getByText("28,500.00 MMK").first()).toBeVisible();

  await page.getByTestId("pos-continue-checkout").click();
  await page.getByLabel("Tender amount #1", { exact: true }).fill("10000");
  await page.getByTestId("pos-complete-checkout-btn").click();
  await expect(page.getByTestId("pos-confirm-sale-modal")).toBeVisible();
  await page.getByTestId("pos-confirm-sale-submit-btn").click();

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
  await page.waitForURL(/\/admin\/invoices\/(?!new)[^/?#]+/);

  const invoiceDetailPage = page.getByTestId("invoice-detail-page");
  await expect(invoiceDetailPage).toBeVisible();
  await expect(invoiceDetailPage.getByText(/Open AR: 18,500\.00 MMK/)).toBeVisible();

  await invoiceDetailPage.getByRole("button", { name: "Issue Sales Return" }).click();
  // Verify <= 2-decimal friendly error message with item name (no .0000 or raw UUID)
  await page.getByLabel(/Return qty/i).fill("9");
  await page.getByLabel("Return reason", { exact: true }).fill("1 floodlight damaged in transit");
  await page.getByRole("button", { name: "Submit Sales Return" }).click();
  await expect(
    page
      .getByText(
        new RegExp(
          `Return quantity \\(9\\) exceeds remaining returnable quantity \\(3\\) for item "LED Floodlight ${uniqueSuffix}"\\.`,
        ),
      )
      .first(),
  ).toBeVisible();

  await page.getByLabel(/Return qty/i).fill("1");
  await page.getByRole("button", { name: "Submit Sales Return" }).click();
  await expect(page.getByText(/Issued sales return SR-/).first()).toBeVisible();
  await expect(invoiceDetailPage.getByText(/Open AR: 9,000\.00 MMK/)).toBeVisible();

  // Click SR-2026-XXXXX under Sales Returns to open Sales Return Detail Inspector
  const returnLink = invoiceDetailPage
    .locator('[data-testid^="invoice-sales-return-link-SR-"]')
    .first();
  await expect(returnLink).toBeVisible();
  await returnLink.click();
  await page.waitForURL(/\/admin\/invoices\/returns\/[^/?#]+/);
  const srDetailPage = page.getByTestId("sales-return-detail-page");
  await expect(srDetailPage).toBeVisible();
  await expect(srDetailPage.getByText(`LED Floodlight ${uniqueSuffix}`).first()).toBeVisible();
  await expect(srDetailPage.getByText(/\+1(?:\.0+)?\s+PCS/).first()).toBeVisible();
  await expect(srDetailPage.getByText(/18(?:\.0+)?\s+PCS/).first()).toBeVisible();
  await srDetailPage.getByTestId("page-header-back-link").click();
  await page.waitForURL(/\/admin\/invoices\/(?!new|returns)[^/?#]+/);

  await invoiceDetailPage.getByTestId("page-header-back-link").click();
  await page.waitForURL(/\/admin\/invoices(?:\?.*)?$/);

  // 6. Settle Remaining Open AR Balance & Inspect Printable Receipt (/admin/payments)
  await page.getByRole("link", { name: "Customer Receipts", exact: true }).click();
  await page.waitForURL("**/admin/payments");
  await expect(
    page.getByRole("heading", { name: "Customer Receipts & Collections" }),
  ).toBeVisible();

  await page.getByTestId("payments-record-payment-button").click();
  const paymentModal = page.getByTestId("record-payment-modal");
  await expect(paymentModal).toBeVisible();

  const payCustSelect = paymentModal.getByLabel("Payment Customer", { exact: true });
  await expect(payCustSelect.locator("option", { hasText: custCode })).toBeAttached();
  const targetCustVal = await payCustSelect.evaluate((el, code) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.includes(code))?.value ?? "";
  }, custCode);
  await payCustSelect.selectOption(targetCustVal);

  const allocInput = paymentModal.getByLabel(/Allocate to INV-/).first();
  await expect(allocInput).toBeVisible();
  await allocInput.fill("9000");
  await paymentModal.getByLabel(/Payment amount/i).fill("9000");
  await paymentModal.getByLabel(/Reference no/i).fill(`PAY-E2E-${uniqueSuffix}`);
  await paymentModal.getByTestId("payments-modal-submit-button").click();

  await expect(page.getByRole("heading", { name: /Receipt RCP-/ })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/Recorded PAY-/).first()).toBeVisible();
});
