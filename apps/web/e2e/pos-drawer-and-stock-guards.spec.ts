import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { loginStaffApi, resolveApiBaseUrl } from "./helpers/pos-drawer-helper";

test("POS Counter E2E guards: blocks 0-stock & stock overflow, alerts on closed drawer, and unlocks sale after opening today's drawer", async ({
  page,
  request: apiRequest,
}) => {
  test.setTimeout(120_000);
  const apiBaseUrl = resolveApiBaseUrl();
  const uniqueSuffix = Date.now().toString().slice(-6);
  const tempEmail = `e2e-pos-guard-${uniqueSuffix}@pilot-electronics.local`;
  const tempPassword = "StaffPassword#2026!";
  const drawerCode = `GRD-${uniqueSuffix}`;
  const zeroSku = `E2E-ZERO-${uniqueSuffix}`;
  const zeroBarcode = `885990${uniqueSuffix}`;
  const scarceSku = `E2E-SCARCE-${uniqueSuffix}`;

  // 1. Seed isolated temp manager, dedicated cash drawer, 0-stock item, and 2-on-hand item on PILOT
  const ownerAuth = await loginStaffApi(apiRequest, {
    domainCode: "PILOT",
    email: "owner@pilot-electronics.local",
  });
  const ownerHeaders = { Authorization: `Bearer ${ownerAuth.accessToken}` };

  const branchesRes = await apiRequest.get(
    `${apiBaseUrl}/api/v1/branches?page=1&limit=100&sortOrder=asc`,
    { headers: ownerHeaders },
  );
  expect(branchesRes.ok()).toBe(true);
  const branches = (
    (await branchesRes.json()) as {
      data: Array<{ id: string; isDefault: boolean; isActive: boolean }>;
    }
  ).data.filter((b) => b.isActive);
  const branchId = (branches.find((b) => b.isDefault) ?? branches[0])!.id;

  const rolesRes = await apiRequest.get(`${apiBaseUrl}/api/v1/roles`, { headers: ownerHeaders });
  expect(rolesRes.ok()).toBe(true);
  const roles = (await rolesRes.json()) as Array<{ id: string; name: string }>;
  const managerRoleId = roles.find((r) => r.name === "Manager")!.id;

  const createUserRes = await apiRequest.post(`${apiBaseUrl}/api/v1/users`, {
    headers: ownerHeaders,
    data: {
      email: tempEmail,
      fullName: `POS Guard Tester ${uniqueSuffix}`,
      password: tempPassword,
      roleAssignments: [{ roleId: managerRoleId, branchId: null }],
    },
  });
  expect(createUserRes.ok(), `Create temp user failed: ${await createUserRes.text()}`).toBe(true);
  const createdUser = (await createUserRes.json()) as { membershipId: string };

  try {
    const createDrawerRes = await apiRequest.post(`${apiBaseUrl}/api/v1/cash/drawers`, {
      headers: ownerHeaders,
      data: {
        branchId,
        code: drawerCode,
        name: `POS Guard Drawer ${uniqueSuffix}`,
        defaultOpeningFloat: "50000",
      },
    });
    expect(createDrawerRes.ok(), `Create drawer failed: ${await createDrawerRes.text()}`).toBe(
      true,
    );

    const unitsRes = await apiRequest.get(`${apiBaseUrl}/api/v1/units`, { headers: ownerHeaders });
    expect(unitsRes.ok()).toBe(true);
    const units = (await unitsRes.json()) as Array<{ id: string; code: string }>;
    const pcsUnitId = (units.find((u) => u.code === "PCS") ?? units[0])!.id;

    const createZeroRes = await apiRequest.post(`${apiBaseUrl}/api/v1/products`, {
      headers: ownerHeaders,
      data: {
        sku: zeroSku,
        barcode: zeroBarcode,
        name: `Zero Stock Switch ${uniqueSuffix}`,
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "3500.00",
        taxRate: "0.00",
      },
    });
    expect(createZeroRes.ok(), `Create 0-stock product failed: ${await createZeroRes.text()}`).toBe(
      true,
    );

    const createScarceRes = await apiRequest.post(`${apiBaseUrl}/api/v1/products`, {
      headers: ownerHeaders,
      data: {
        sku: scarceSku,
        name: `Scarce Breaker ${uniqueSuffix}`,
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "4000.00",
        taxRate: "0.00",
      },
    });
    expect(
      createScarceRes.ok(),
      `Create scarce product failed: ${await createScarceRes.text()}`,
    ).toBe(true);
    const scarceProd = (await createScarceRes.json()) as { id: string };

    const adjustRes = await apiRequest.post(`${apiBaseUrl}/api/v1/stock-adjustments`, {
      headers: { ...ownerHeaders, "Idempotency-Key": randomUUID() },
      data: {
        branchId,
        productId: scarceProd.id,
        reasonCode: "OPENING",
        quantityDelta: "2",
        unitCost: "2500.0000",
      },
    });
    expect(adjustRes.ok(), `Seed scarce stock failed: ${await adjustRes.text()}`).toBe(true);

    // 2. Sign in as the isolated temp manager (guaranteed NO open cash drawer session)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByLabel("Domain code").fill("PILOT");
    await page.getByLabel("Work email").fill(tempEmail);
    await page.getByLabel("Password", { exact: true }).fill(tempPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/admin");

    await page.getByRole("link", { name: "POS Counter", exact: true }).click();
    await page.waitForURL("**/admin/pos");
    await expect(page.getByRole("heading", { name: "POS Counter" })).toBeVisible();

    // 3. Verify Closed Drawer Alert banner & Cart footer reminder appear immediately
    const drawerClosedAlert = page.getByTestId("pos-drawer-closed-alert");
    await expect(drawerClosedAlert).toBeVisible();
    await expect(drawerClosedAlert).toContainText("Cash drawer is closed for today");
    await expect(page.getByTestId("pos-drawer-closed-alert-action")).toContainText(
      "Open Drawer for Today",
    );
    await expect(page.getByTestId("pos-cart-drawer-blocked-banner")).toBeVisible();

    // 4. Verify 0-stock Quick-Pick tile is marked unavailable and blocked from adding to cart
    const searchInput = page.locator("#pos-catalog-search");
    await searchInput.fill(zeroSku);
    const zeroTile = page.locator(`button[data-sku="${zeroSku}"]`).first();
    await expect(zeroTile).toBeVisible();
    await expect(zeroTile).toHaveAttribute("aria-disabled", "true");
    await expect(zeroTile).toContainText("Out");
    await zeroTile.click({ force: true });
    await expect(page.getByText(new RegExp(`Out of stock.*${zeroSku}`)).first()).toBeVisible();

    // Verify Active Cart starts empty (no "Select product" dropdown line) and 0-stock click did not add a line
    await expect(page.getByLabel("Cart item #1", { exact: true })).toHaveCount(0);
    await expect(page.getByTestId("pos-empty-cart-state")).toBeVisible();

    // 5. Verify scanning the 0-stock barcode displays Out of Stock feedback and does NOT add to cart
    await page.getByTestId("pos-scan-barcode-btn").click();
    const scannerModal = page.getByTestId("barcode-scanner-modal");
    await expect(scannerModal).toBeVisible();
    await scannerModal.getByTestId("barcode-scanner-input").fill(zeroBarcode);
    await scannerModal.getByTestId("barcode-scanner-submit-btn").click();
    await expect(scannerModal.getByTestId("barcode-scanner-status-banner")).toContainText(
      `Out of stock: ${zeroSku}`,
    );
    await scannerModal.getByTestId("barcode-scanner-close-btn").click();
    await expect(scannerModal).not.toBeVisible();
    await expect(page.getByTestId("pos-empty-cart-state")).toBeVisible();

    // 6. Add scarce product (2 on hand), overflow qty to 5 -> inline error & Complete Sale disabled
    await searchInput.fill(scarceSku);
    const scarceTile = page.locator(`button[data-sku="${scarceSku}"]`).first();
    await expect(scarceTile).toBeVisible();
    await expect(scarceTile).not.toHaveAttribute("aria-disabled", "true");
    await scarceTile.click();
    await expect(page.getByText("4,000.00 MMK").first()).toBeVisible();

    await page.getByLabel("Qty #1", { exact: true }).fill("5");
    await expect(page.getByTestId("pos-cart-line-stock-error-0")).toBeVisible();
    await expect(page.getByTestId("pos-cart-line-stock-error-0")).toContainText(/Only 2/);
    await expect(page.getByTestId("pos-cart-stock-blocked-banner")).toBeVisible();

    await page.getByTestId("pos-continue-checkout").click();
    await expect(page.getByTestId("pos-checkout-stock-alert")).toBeVisible();
    await expect(page.getByTestId("pos-checkout-drawer-blocked")).toBeVisible();
    await expect(page.getByTestId("pos-complete-checkout-btn")).toBeDisabled();

    // Reduce quantity back to 2 -> stock error clears, but Closed Drawer still disables Complete Sale
    await page.getByTestId("pos-back-to-cart").click();
    await page.getByLabel("Qty #1", { exact: true }).fill("2");
    await expect(page.getByTestId("pos-cart-line-stock-error-0")).toHaveCount(0);
    await expect(page.getByTestId("pos-cart-stock-blocked-banner")).toHaveCount(0);
    await expect(page.getByText("8,000.00 MMK").first()).toBeVisible();

    await page.getByTestId("pos-continue-checkout").click();
    await expect(page.getByTestId("pos-checkout-stock-alert")).toHaveCount(0);
    await expect(page.getByTestId("pos-checkout-drawer-blocked")).toBeVisible();
    await expect(page.getByTestId("pos-complete-checkout-btn")).toBeDisabled();

    // 7. Open today's cash drawer directly from the Checkout footer CTA -> Complete Sale unlocks!
    await page.getByTestId("pos-checkout-open-drawer-btn").click();
    const openDialog = page.getByTestId("cash-session-open-dialog");
    await expect(openDialog).toBeVisible();

    const drawerSelect = openDialog.locator("#open-session-drawer");
    if (await drawerSelect.isVisible().catch(() => false)) {
      const targetDrawerVal = await drawerSelect.evaluate((el, code) => {
        const select = el as HTMLSelectElement;
        return Array.from(select.options).find((o) => o.text.includes(code))?.value ?? "";
      }, drawerCode);
      if (targetDrawerVal) {
        await drawerSelect.selectOption(targetDrawerVal);
      }
    }
    await openDialog.getByTestId("open-float-amount-input").fill("50000");
    const overrideReasonInput = openDialog.getByTestId("open-float-override-reason-input");
    if (await overrideReasonInput.isVisible().catch(() => false)) {
      await overrideReasonInput.fill("E2E opening float confirmation");
    }
    await openDialog.getByTestId("open-session-submit").click();
    await expect(openDialog).not.toBeVisible();

    // Drawer alerts disappear & Complete Sale & Print immediately enables
    await expect(drawerClosedAlert).not.toBeVisible();
    await expect(page.getByTestId("pos-checkout-drawer-blocked")).toHaveCount(0);
    await expect(page.getByTestId("pos-cash-close-trigger")).toBeVisible();
    await expect(page.getByTestId("pos-complete-checkout-btn")).toBeEnabled();

    // 8. Complete the sale cleanly via confirmation dialog and verify printable invoice dialog appears
    await page.getByLabel("Tender amount #1", { exact: true }).fill("8000");
    await page.getByTestId("pos-complete-checkout-btn").click();
    await expect(page.getByTestId("pos-confirm-sale-modal")).toBeVisible();
    await page.getByTestId("pos-confirm-sale-submit-btn").click();

    await expect(page.getByTestId("invoice-print-sheet")).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/Completed sale SAL-/).first()).toBeVisible();
  } finally {
    // Cleanly close the temporary manager's open drawer session so no stray open shift remains
    const tempAuth = await loginStaffApi(apiRequest, {
      domainCode: "PILOT",
      email: tempEmail,
      password: tempPassword,
    }).catch(() => null);
    if (tempAuth) {
      const tempHeaders = { Authorization: `Bearer ${tempAuth.accessToken}` };
      const curRes = await apiRequest.get(
        `${apiBaseUrl}/api/v1/cashier-sessions/current?branchId=${branchId}`,
        { headers: tempHeaders },
      );
      if (curRes.ok()) {
        const cur = (await curRes.json()) as { session: { id: string } | null };
        if (cur.session) {
          const sumRes = await apiRequest.get(
            `${apiBaseUrl}/api/v1/cashier-sessions/${cur.session.id}/summary`,
            { headers: tempHeaders },
          );
          const expectedCash = sumRes.ok()
            ? (((await sumRes.json()) as { expectedCash?: string }).expectedCash ?? "50000")
            : "50000";
          await apiRequest.post(`${apiBaseUrl}/api/v1/cashier-sessions/${cur.session.id}/close`, {
            headers: { ...tempHeaders, "Idempotency-Key": randomUUID() },
            data: {
              closeReason: "END_OF_DAY",
              actualClosingCash: expectedCash,
              closingNote: "Automated E2E cleanup",
            },
          });
        }
      }
    }

    await apiRequest
      .patch(`${apiBaseUrl}/api/v1/users/${createdUser.membershipId}`, {
        headers: ownerHeaders,
        data: { status: "SUSPENDED" },
      })
      .catch(() => undefined);
  }
});
