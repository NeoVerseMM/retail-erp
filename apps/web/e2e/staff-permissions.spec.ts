import { expect, test } from "@playwright/test";

const API_BASE_URL = (
  process.env["NEXT_PUBLIC_API_BASE_URL"] ??
  process.env["NEXT_PUBLIC_API_URL"] ??
  "http://localhost:4000"
)
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api\/v1$/, "");

test("Staff & Role Permissions customization across /admin/users and /admin/settings", async ({
  page,
  request: apiRequest,
}) => {
  const uniqueSuffix = Date.now().toString().slice(-6);
  const customRoleName = `Shift Auditor ${uniqueSuffix}`;
  const testStaffEmail = "perm-tester@pilot-electronics.local";
  const testStaffName = "Permission Tester";
  const ownerPassword = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

  await page.setViewportSize({ width: 1280, height: 800 });

  try {
    // 1. Authenticate as Pilot Shop Owner
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Duwun Star Shop ERP" })).toBeVisible();
    await page.getByLabel("Domain code").fill("PILOT");
    await page.getByLabel("Work email").fill("owner@pilot-electronics.local");
    await page.getByLabel("Password", { exact: true }).fill(ownerPassword);
    await page.getByRole("button", { name: "Sign in as Admin / Owner" }).click();
    await page.waitForURL("**/admin");

    // 2. Navigate to /admin/users via sidebar
    await page
      .getByRole("navigation", { name: "Primary ERP Navigation" })
      .getByRole("link", { name: "Staff & Permissions", exact: true })
      .click();
    await page.waitForURL("**/admin/users");
    await expect(page.getByRole("heading", { name: "Staff Accounts & Permissions" })).toBeVisible();

    const staffPanel = page.getByRole("tabpanel", { name: /Staff Members/i });
    const rolesPanel = page.getByRole("tabpanel", { name: /Roles & Permissions/i });

    await expect(staffPanel.getByText("owner@pilot-electronics.local").first()).toBeVisible();

    // Ensure a non-owner staff member exists for access assignment verification
    if ((await staffPanel.locator("tr", { hasText: testStaffEmail }).count()) === 0) {
      await page.getByTestId("users-add-button").click();
      const addDrawer = page.getByTestId("users-add-drawer");
      await expect(addDrawer).toBeVisible();
      await addDrawer.getByLabel("Work email").fill(testStaffEmail);
      await addDrawer.getByLabel("Full name").fill(testStaffName);
      await addDrawer.getByLabel("Initial password").fill("StaffPassword#2026!");

      const roleSelect = addDrawer.getByLabel("Role", { exact: true });
      await expect(roleSelect.locator("option", { hasText: "Cashier" })).toBeAttached();
      const cashierVal = await roleSelect.evaluate((el) => {
        const select = el as HTMLSelectElement;
        return Array.from(select.options).find((o) => o.text.startsWith("Cashier"))?.value ?? "";
      });
      expect(cashierVal).not.toBe("");
      await roleSelect.selectOption(cashierVal);

      await addDrawer.getByRole("button", { name: "Add Staff Member", exact: true }).click();
      await expect(addDrawer).not.toBeVisible();
    }

    const staffRow = staffPanel.locator("tr", { hasText: testStaffEmail }).first();
    await expect(staffRow).toBeVisible();

    // Verify zero horizontal overflow on Staff Members tab at 1280x800
    const desktopStaffOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(desktopStaffOverflow.scrollWidth).toBeLessThanOrEqual(
      desktopStaffOverflow.innerWidth + 1,
    );

    // 3. Verify accessible tabs & keyboard navigation (ArrowRight -> Roles & Permissions)
    const staffTab = page.getByTestId("tab-staff-members");
    const rolesTab = page.getByTestId("tab-roles-permissions");
    await expect(staffTab).toHaveAttribute("aria-selected", "true");
    await staffTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(rolesTab).toBeFocused();
    await expect(rolesTab).toHaveAttribute("aria-selected", "true");

    // 4. Verify Owner role is protected / read-only
    const ownerRoleRow = rolesPanel.locator("tr", { hasText: "Owner" }).first();
    await expect(ownerRoleRow).toContainText("Protected");
    await ownerRoleRow.getByRole("button", { name: /View Permissions for Owner/i }).click();

    const roleDrawer = page.getByTestId("role-editor-drawer");
    await expect(roleDrawer).toBeVisible();
    await expect(roleDrawer.getByTestId("role-editor-owner-notice")).toBeVisible();
    await expect(roleDrawer.locator("#role-editor-max-discount")).toBeDisabled();
    await expect(roleDrawer.getByTestId("role-editor-submit")).toHaveCount(0);
    await roleDrawer
      .getByRole("button", { name: /^Close/i })
      .first()
      .click();
    await expect(roleDrawer).not.toBeVisible();

    // 5. Create custom role with group toggle & discount limit
    await page.getByTestId("roles-create-button").click();
    await expect(roleDrawer).toBeVisible();
    await roleDrawer.locator("#role-editor-name").fill(customRoleName);
    await roleDrawer.locator("#role-editor-max-discount").fill("12.50");
    await roleDrawer.locator("#role-editor-description").fill("E2E shift auditor role");
    await roleDrawer.locator("#perm-group-finance").check();
    await roleDrawer.locator("#perm-invoices\\.read").check();
    await roleDrawer.getByTestId("role-editor-submit").click();
    await expect(roleDrawer).not.toBeVisible();

    const customRoleRow = rolesPanel.locator("tr", { hasText: customRoleName });
    await expect(customRoleRow).toBeVisible();
    await expect(customRoleRow).toContainText("12.50%");

    // 6. Edit custom role & verify persistence after reload
    await customRoleRow
      .getByRole("button", { name: new RegExp(`Edit Permissions for ${customRoleName}`, "i") })
      .click();
    await expect(roleDrawer).toBeVisible();
    await roleDrawer.locator("#role-editor-max-discount").fill("15.00");
    await roleDrawer.locator("#perm-branches\\.read").check();
    await roleDrawer.getByTestId("role-editor-submit").click();
    await expect(roleDrawer).not.toBeVisible();
    await expect(customRoleRow).toContainText("15.00%");

    await page.goto("/admin/users?tab=roles");
    await expect(page.getByTestId("tab-roles-permissions")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(rolesPanel.locator("tr", { hasText: customRoleName })).toContainText("15.00%");

    // Verify zero horizontal overflow on Roles & Permissions tab at 1280x800 and 390x844
    const desktopRolesOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(desktopRolesOverflow.scrollWidth).toBeLessThanOrEqual(
      desktopRolesOverflow.innerWidth + 1,
    );

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileRolesOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileRolesOverflow.scrollWidth).toBeLessThanOrEqual(mobileRolesOverflow.innerWidth + 1);

    await page.getByTestId("tab-staff-members").click();
    const mobileStaffOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileStaffOverflow.scrollWidth).toBeLessThanOrEqual(mobileStaffOverflow.innerWidth + 1);

    await page.setViewportSize({ width: 1280, height: 800 });

    // 7. Assign custom role to non-owner staff member & verify live Effective Access Preview
    await staffPanel
      .locator("tr", { hasText: testStaffEmail })
      .first()
      .getByRole("button", { name: new RegExp(`Edit Access for ${testStaffName}`, "i") })
      .click();

    const accessDrawer = page.getByTestId("staff-access-drawer");
    await expect(accessDrawer).toBeVisible();

    const accessRoleSelect = accessDrawer.locator("#staff-access-role-0");
    await expect(accessRoleSelect.locator("option", { hasText: customRoleName })).toBeAttached();
    const customRoleVal = await accessRoleSelect.evaluate((el, targetName) => {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).find((o) => o.text.startsWith(targetName))?.value ?? "";
    }, customRoleName);
    expect(customRoleVal).not.toBe("");
    await accessRoleSelect.selectOption(customRoleVal);

    await expect(accessDrawer.getByTestId("staff-effective-access-preview")).toContainText(
      "Max 15.00%",
    );
    await expect(accessDrawer.getByTestId("staff-effective-access-preview")).toContainText(
      "reports.read",
    );

    await accessDrawer.getByTestId("staff-access-submit").click();
    await expect(accessDrawer).not.toBeVisible();
    await expect(staffPanel.locator("tr", { hasText: testStaffEmail }).first()).toContainText(
      customRoleName,
    );

    // 8. Attempting to delete an assigned role is blocked (ROLE_IN_USE)
    await page.getByTestId("tab-roles-permissions").click();
    await rolesPanel.locator("tr", { hasText: customRoleName }).click();
    await expect(roleDrawer).toBeVisible();
    await roleDrawer
      .getByRole("button", { name: new RegExp(`Delete ${customRoleName}`, "i") })
      .click();

    const deleteDialog = page.getByTestId("role-delete-dialog");
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByTestId("role-delete-confirm").click();
    await expect(deleteDialog.getByRole("alert")).toContainText(/assigned/i);
    await deleteDialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(deleteDialog).not.toBeVisible();

    // 9. Reassign staff member back to Cashier, then delete the custom role cleanly
    await page.getByTestId("tab-staff-members").click();
    await staffPanel
      .locator("tr", { hasText: testStaffEmail })
      .first()
      .getByRole("button", { name: new RegExp(`Edit Access for ${testStaffName}`, "i") })
      .click();
    await expect(accessDrawer).toBeVisible();

    const cashierSelect = accessDrawer.locator("#staff-access-role-0");
    await expect(cashierSelect.locator("option", { hasText: "Cashier" })).toBeAttached();
    const cashierRoleVal = await cashierSelect.evaluate((el) => {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).find((o) => o.text.startsWith("Cashier"))?.value ?? "";
    });
    await accessDrawer.locator("#staff-access-role-0").selectOption(cashierRoleVal);
    await accessDrawer.getByTestId("staff-access-submit").click();
    await expect(accessDrawer).not.toBeVisible();

    await page.getByTestId("tab-roles-permissions").click();
    await rolesPanel.locator("tr", { hasText: customRoleName }).click();
    await expect(roleDrawer).toBeVisible();
    await roleDrawer
      .getByRole("button", { name: new RegExp(`Delete ${customRoleName}`, "i") })
      .click();
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByTestId("role-delete-confirm").click();
    await expect(deleteDialog).not.toBeVisible();
    await expect(rolesPanel.locator("tr", { hasText: customRoleName })).toHaveCount(0);

    // 10. Verify /admin/settings#settings-roles exposes Edit Permissions & Manage link
    await page.goto("/admin/settings");
    const rolesCard = page.locator("#settings-roles");
    await expect(rolesCard).toBeVisible();
    await expect(
      rolesCard.getByRole("link", { name: "Manage in Staff & Permissions" }),
    ).toBeVisible();
    await expect(rolesCard.getByTestId("settings-create-role-button")).toBeVisible();
    await rolesCard.getByRole("button", { name: /Edit Permissions for Cashier/i }).click();
    await expect(page.getByTestId("role-editor-drawer")).toBeVisible();
  } finally {
    // Idempotent cleanup if an assertion aborted before step 9
    try {
      const loginRes = await apiRequest.post(`${API_BASE_URL}/api/v1/auth/staff/login`, {
        data: {
          domainCode: "PILOT",
          email: "owner@pilot-electronics.local",
          password: ownerPassword,
          surface: "staff",
        },
      });
      if (loginRes.ok()) {
        const { accessToken } = (await loginRes.json()) as { accessToken: string };
        const headers = { Authorization: `Bearer ${accessToken}` };
        const [rolesRes, usersRes] = await Promise.all([
          apiRequest.get(`${API_BASE_URL}/api/v1/roles`, { headers }),
          apiRequest.get(`${API_BASE_URL}/api/v1/users?limit=100`, { headers }),
        ]);
        if (rolesRes.ok()) {
          const roles = (await rolesRes.json()) as Array<{ id: string; name: string }>;
          const customRole = roles.find((r) => r.name === customRoleName);
          const cashierRole = roles.find((r) => r.name === "Cashier");
          if (customRole) {
            if (usersRes.ok() && cashierRole) {
              const usersBody = (await usersRes.json()) as {
                data: Array<{
                  membershipId: string;
                  email: string;
                  roleAssignments: Array<{ roleId: string }>;
                }>;
              };
              for (const user of usersBody.data) {
                if (user.roleAssignments.some((ra) => ra.roleId === customRole.id)) {
                  await apiRequest.patch(`${API_BASE_URL}/api/v1/users/${user.membershipId}`, {
                    headers,
                    data: { roleAssignments: [{ roleId: cashierRole.id, branchId: null }] },
                  });
                }
              }
            }
            await apiRequest.delete(`${API_BASE_URL}/api/v1/roles/${customRole.id}`, { headers });
          }
        }
      }
    } catch {
      // Best-effort cleanup only
    }
  }
});
