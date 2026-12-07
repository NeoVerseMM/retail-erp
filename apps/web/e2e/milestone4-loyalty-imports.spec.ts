import { expect, test } from "@playwright/test";

test("Milestone 4 Staff Admin ERP workflow: Loyalty Rules, CSV Import & Historical Paper Migration", async ({
  page,
}) => {
  const uniqueSuffix = Date.now().toString().slice(-6);
  const importedCustomerCode = `M4-CSV-${uniqueSuffix}`;
  const paperInvoiceNo = `PAPER-M4-${uniqueSuffix}`;

  // Minimal 1x1 valid PNG magic-byte payload for scanned paper receipt attachment verification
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

  // 2. Navigate to /admin/imports -> Import CSV Customers (preview + idempotent commit)
  const settingsToggle = page.getByTestId("sidebar-settings-toggle");
  if ((await settingsToggle.getAttribute("aria-expanded")) !== "true") {
    await settingsToggle.click();
  }
  await page.getByRole("link", { name: "Excel / CSV Import", exact: true }).click();
  await page.waitForURL("**/admin/imports");
  await expect(page.getByRole("heading", { name: "Excel / CSV Data Import" })).toBeVisible();

  await page.getByLabel("Import dataset", { exact: true }).selectOption("CUSTOMERS");
  const csvContent = `code,name,phone,email,credit_limit\n${importedCustomerCode},M4 Imported Co ${uniqueSuffix},0988${uniqueSuffix}1,m4-${uniqueSuffix}@example.com,250000\n`;
  await page.locator("#import-file").setInputFiles({
    name: `customers-${uniqueSuffix}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from(csvContent, "utf8"),
  });

  await page.getByRole("button", { name: "Preview Import" }).click();
  await expect(page.getByText(/Valid rows: 1 \/ 1/)).toBeVisible();

  await page.getByRole("button", { name: "Commit Import Batch" }).click();
  await expect(page.getByText(/Committed batch .* 1 record\(s\) imported/).first()).toBeVisible();
  await expect(page.locator("tr", { hasText: `customers-${uniqueSuffix}.csv` })).toContainText(
    "Committed",
  );

  // 3. Switch to Historical Paper Invoice Migration tab & upload verified receipt attachment
  await page.getByRole("tab", { name: "Historical Paper Invoice Migration" }).click();
  await expect(
    page.getByRole("heading", { name: /Historical Paper Invoice Entry/i }),
  ).toBeVisible();

  const histCustomerSelect = page.locator("#hist-customer");
  await expect(
    histCustomerSelect.locator("option", { hasText: importedCustomerCode }),
  ).toBeAttached();
  const targetCustomerVal = await histCustomerSelect.evaluate((el, code) => {
    const select = el as HTMLSelectElement;
    return Array.from(select.options).find((o) => o.text.startsWith(code))?.value ?? "";
  }, importedCustomerCode);
  await histCustomerSelect.selectOption(targetCustomerVal);

  await page.locator("#hist-receipt").setInputFiles({
    name: `receipt-${uniqueSuffix}.png`,
    mimeType: "image/png",
    buffer: minimalPngBuffer,
  });
  await page.getByRole("button", { name: "Upload & Verify Receipt" }).click();
  await expect(page.getByText(/Attached & verified/).first()).toBeVisible();

  await page.getByLabel("Original Paper Invoice #").fill(paperInvoiceNo);
  await page.getByLabel("Pre-Go-Live Paid", { exact: false }).fill("3000");
  await page.getByLabel("Item Description").fill("Legacy Heavy Switchgear");
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Unit Price", { exact: false }).fill("5000");

  await page.getByRole("button", { name: "Migrate Historical Invoice" }).click();
  await expect(
    page
      .getByText(
        new RegExp(`Migrated paper invoice ${paperInvoiceNo}.*status: Historical Migrated`),
      )
      .first(),
  ).toBeVisible();

  // 4. Configure Loyalty Program, Rules & Manual Point Adjustment on /admin/loyalty
  await page.getByRole("link", { name: "Customer Points", exact: true }).click();
  await page.waitForURL("**/admin/loyalty");
  await expect(page.getByRole("heading", { name: "Customer Points & Rewards" })).toBeVisible();

  await page.getByLabel("Program name").fill("Pilot Electrical Loyalty");
  await page.getByLabel(/Point currency value/i).fill("100");
  await page.getByRole("button", { name: "Save Program Settings" }).click();
  await expect(
    page.getByText(/Saved loyalty program "Pilot Electrical Loyalty"/).first(),
  ).toBeVisible();

  await page.getByRole("button", { name: "Create Rule" }).click();
  await expect(page.getByText(/Created Earn on Paid rule/).first()).toBeVisible();

  const loyaltyCustSelect = page.locator("#loyalty-customer");
  await expect(
    loyaltyCustSelect.locator("option", { hasText: importedCustomerCode }),
  ).toBeAttached();
  await loyaltyCustSelect.selectOption(targetCustomerVal);

  await page.getByLabel("Points delta", { exact: false }).fill("50");
  await page.getByLabel("Adjustment reason").fill("Opening loyalty bonus");
  await page.getByRole("button", { name: "Apply Points Adjustment" }).click();
  await expect(page.getByText(/Adjusted loyalty balance by 50\.0000 points/).first()).toBeVisible();
});
