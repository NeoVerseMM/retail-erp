import { expect, test } from "@playwright/test";

test("Milestone 5 Staff Admin ERP workflow: Expenses, Reports, Settings/Sequences & Audit Logs", async ({
  page,
}) => {
  const uniqueSuffix = Date.now().toString().slice(-6);
  const categoryName = `M5 Courier ${uniqueSuffix}`;

  const minimalPngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ]);

  await page.setViewportSize({ width: 1440, height: 900 });
  // 1. Authenticate as Pilot Shop Owner
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Retail ERP" })).toBeVisible();
  await page.getByLabel("Domain code").fill("PILOT");
  await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
  await page.getByLabel("Password", { exact: true }).fill("DevAdmin#2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin");

  // 2. /admin/expenses -> Create Category, Record Expense with EXPENSE attachment, Void duplicate expense
  await page
    .getByRole("navigation", { name: "Primary ERP Navigation" })
    .getByRole("link", { name: "Shop Expenses", exact: true })
    .click();
  await page.waitForURL("**/admin/expenses");
  await expect(page.getByRole("heading", { name: "Shop Operating Expenses" })).toBeVisible();

  await page.getByRole("tab", { name: "Expense Categories" }).click();
  await page.getByLabel("Category Name").fill(categoryName);
  await page.getByRole("button", { name: "Add Category" }).click();
  await expect(page.getByText(`Created expense category "${categoryName}".`).first()).toBeVisible();

  await page.getByRole("tab", { name: "Operating Expenses" }).click();
  await page.getByTestId("expenses-record-button").click();
  await page.waitForURL("**/admin/expenses/new*");
  const recordExpensePage = page.getByTestId("expenses-record-page");
  await expect(recordExpensePage).toBeVisible();

  const catSelect = recordExpensePage.locator("#exp-category");
  await expect(catSelect.locator("option", { hasText: categoryName })).toBeAttached();
  const targetCatVal = await catSelect.evaluate((el, name) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text === name)?.value ?? "";
  }, categoryName);
  await catSelect.selectOption(targetCatVal);

  await recordExpensePage.locator("#exp-receipt-file").setInputFiles({
    name: `bill-${uniqueSuffix}.png`,
    mimeType: "image/png",
    buffer: minimalPngBuffer,
  });
  await recordExpensePage.getByRole("button", { name: "Upload & Verify Receipt" }).click();
  await expect(recordExpensePage.getByText(/Verified receipt attached: bill-/)).toBeVisible();

  await recordExpensePage.getByLabel(/Amount \(/).fill("45000");
  await recordExpensePage.getByLabel(/Description/).fill(`Van delivery ${uniqueSuffix}`);
  await recordExpensePage.getByRole("button", { name: "Record Expense", exact: true }).click();
  await page.waitForURL(/\/admin\/expenses(?:\?.*)?$/);
  await expect(page.getByText(/Recorded expense EXP-.*\(45,000\.00 MMK\)/).first()).toBeVisible();

  const postedRow = page.locator("tr", { hasText: `Van delivery ${uniqueSuffix}` });
  await expect(postedRow).toContainText(/Posted/i);
  await postedRow.click();
  await page.waitForURL(/\/admin\/expenses\/(?!new)[^/?#]+/);
  const expenseDetailPage = page.getByTestId("expense-detail-page");
  await expect(expenseDetailPage).toBeVisible();
  await expect(expenseDetailPage).toContainText(`bill-${uniqueSuffix}.png`);
  await expenseDetailPage.getByTestId("page-header-back-link").click();
  await page.waitForURL(/\/admin\/expenses(?:\?.*)?$/);

  // Record second expense via dedicated full-page form and void it auditably
  await page.getByTestId("expenses-record-button").click();
  await page.waitForURL("**/admin/expenses/new*");
  await expect(recordExpensePage).toBeVisible();
  await recordExpensePage.locator("#exp-category").selectOption(targetCatVal);
  await recordExpensePage.getByLabel(/Amount \(/).fill("12000");
  await recordExpensePage.getByLabel(/Description/).fill(`Voidable charge ${uniqueSuffix}`);
  await recordExpensePage.getByRole("button", { name: "Record Expense", exact: true }).click();
  await page.waitForURL(/\/admin\/expenses(?:\?.*)?$/);
  await expect(page.getByText(/Recorded expense EXP-.*\(12,000\.00 MMK\)/).first()).toBeVisible();

  const dismissToastButtons = page.locator(
    '[data-testid="erp-toast-region"] button:not([disabled])',
  );
  while ((await dismissToastButtons.count()) > 0) {
    await dismissToastButtons
      .first()
      .click({ timeout: 1_500 })
      .catch(() => undefined);
  }

  const voidableRow = page.locator("tr", { hasText: `Voidable charge ${uniqueSuffix}` });
  await voidableRow.click();
  await page.waitForURL(/\/admin\/expenses\/(?!new)[^/?#]+/);
  await expect(expenseDetailPage).toBeVisible();
  await expenseDetailPage.getByTestId("expense-detail-void-button").click();
  await page.getByLabel(/Void Reason/).fill(`Duplicate entry test ${uniqueSuffix}`);
  await page.getByRole("button", { name: "Confirm Void" }).click();
  await expect(page.getByText(/Voided expense EXP-/).first()).toBeVisible();
  await expenseDetailPage.getByTestId("page-header-back-link").click();
  await page.waitForURL(/\/admin\/expenses(?:\?.*)?$/);
  await expect(voidableRow).toContainText(/Voided/i);

  // 3. /admin/reports -> Verify all 10 report tabs render, Export CSV is enabled & Expenses report reflects posted spend
  await page
    .getByRole("navigation", { name: "Primary ERP Navigation" })
    .getByRole("link", { name: "Sales & Profit Reports", exact: true })
    .click();
  await page.waitForURL("**/admin/reports");
  await expect(page.getByRole("heading", { name: "Sales & Profit Reports" })).toBeVisible();
  await expect(page.getByText("Net Sales Total")).toBeVisible();
  const exportCsvButton = page.getByRole("button", { name: "Export CSV" });
  await expect(exportCsvButton).toBeVisible();
  await expect(exportCsvButton).toBeEnabled();

  await page.getByRole("tab", { name: "Profit & Loss" }).click();
  await expect(page.getByText("Income Statement (Ex-Tax)")).toBeVisible();
  await expect(exportCsvButton).toBeEnabled();

  await page.getByRole("tab", { name: "Purchases & Dues" }).click();
  await expect(page.getByText("Upcoming Supplier Dues (Next 30 Days)")).toBeVisible();
  await expect(exportCsvButton).toBeEnabled();

  await page.getByRole("tab", { name: "Cash Flow & Shifts" }).click();
  await expect(page.getByText("Cashier Drawer Sessions")).toBeVisible();
  await expect(exportCsvButton).toBeEnabled();

  await page.getByRole("tab", { name: "Inventory Valuation" }).click();
  await expect(page.getByText("Total WAC Stock Value")).toBeVisible();

  await page.getByRole("tab", { name: "Stock Movements" }).click();
  await expect(page.getByText("Movements by Type")).toBeVisible();
  await expect(exportCsvButton).toBeEnabled();

  await page.getByRole("tab", { name: "AR Aging" }).click();
  await expect(page.getByText("Customer Receivable Aging")).toBeVisible();

  await page.getByRole("tab", { name: "AP Aging" }).click();
  await expect(page.getByText("Supplier Payable Aging")).toBeVisible();

  await page.getByRole("tab", { name: "Expenses" }).click();
  await expect(page.locator("tr", { hasText: categoryName })).toContainText("45,000.00 MMK");

  await page.getByRole("tab", { name: "Loyalty" }).click();
  await expect(page.getByText("Estimated Point Liability")).toBeVisible();

  // 4. /admin/settings -> Update Tenant Setting, Configure Number Sequence (OBD-10), Filter Roles
  const settingsToggle = page.getByTestId("sidebar-settings-toggle");
  if ((await settingsToggle.getAttribute("aria-expanded")) !== "true") {
    await settingsToggle.click();
  }
  await page
    .getByRole("navigation", { name: "Primary ERP Navigation" })
    .getByRole("link", { name: "Shop Settings", exact: true })
    .click();
  await page.waitForURL("**/admin/settings");
  await expect(page.getByRole("heading", { name: "Shop Profile & System Settings" })).toBeVisible();

  const fiscalCard = page.locator("#settings-fiscal");
  const quantityScaleInput = fiscalCard.getByLabel("Quantity Decimal Scale (0–4)");
  await expect(quantityScaleInput).toHaveValue("1");
  await quantityScaleInput.fill("3");
  await fiscalCard.getByLabel(/Receipt Footer Note/).fill(`Pilot Footer ${uniqueSuffix}`);
  await fiscalCard.getByRole("button", { name: "Save Settings" }).click();
  await expect(page.getByText("Saved tenant configuration settings.").first()).toBeVisible();
  await expect(quantityScaleInput).toHaveValue("3");
  await quantityScaleInput.fill("1");
  await fiscalCard.getByRole("button", { name: "Save Settings" }).click();
  await expect(page.getByText("Saved tenant configuration settings.").first()).toBeVisible();
  await expect(quantityScaleInput).toHaveValue("1");

  const expenseSeqRow = page
    .getByRole("region", { name: /Document Number Sequences/i })
    .locator("tr", { hasText: "EXPENSE" });
  await expenseSeqRow.click();
  await page.getByLabel("Reset Policy").selectOption("YEARLY");
  await page.getByRole("button", { name: "Update Sequence" }).click();
  await expect(page.getByText(/Updated EXPENSE sequence/).first()).toBeVisible();

  await page.getByLabel("Filter roles or permission codes").fill("Owner");
  await expect(
    page
      .getByRole("region", { name: /Staff Roles & Discount Limits/i })
      .locator("tr", { hasText: "Owner" })
      .first(),
  ).toContainText("100.00%");

  // 5. /admin/audit-logs -> Filter by EXPENSE_VOIDED & inspect plain JSON diff
  await page
    .getByRole("navigation", { name: "Primary ERP Navigation" })
    .getByRole("link", { name: "Activity Log", exact: true })
    .click();
  await page.waitForURL("**/admin/audit-logs");
  await expect(page.getByRole("heading", { name: "Security Activity Log" })).toBeVisible();

  await page.getByLabel("Action", { exact: true }).fill("EXPENSE_VOIDED");
  await page.getByRole("button", { name: "Apply Filters" }).click();
  const auditRow = page.locator("tr", { hasText: "EXPENSE_VOIDED" }).first();
  await expect(auditRow).toBeVisible();
  await auditRow.click();
  await expect(page.getByText(/Duplicate entry test/)).toBeVisible();
});
