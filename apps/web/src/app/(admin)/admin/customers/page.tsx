"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type CustomerItem = components["schemas"]["CustomerItemDto"];

export default function AdminCustomersPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const canRead = hasPermission("customers.read");
  const canWrite = hasPermission("customers.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [searchTerm, setSearchTerm] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);

  // Create customer form
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [nameSecondary, setNameSecondary] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [creditLimit, setCreditLimit] = useState("");

  // Selected customer for Portal Access modal & Credits inspection
  const [portalTarget, setPortalTarget] = useState<CustomerItem | null>(null);
  const [portalPhone, setPortalPhone] = useState("");
  const [portalEmail, setPortalEmail] = useState("");
  const [portalPasscode, setPortalPasscode] = useState("");
  const [portalActive, setPortalActive] = useState(true);

  const [creditCustomerId, setCreditCustomerId] = useState<string | null>(null);

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const customersQuery = useQuery({
    queryKey: ["customers", searchTerm, includeArchived],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: {
          query: {
            page: 1,
            limit: 100,
            sortOrder: "asc",
            includeArchived,
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customers."));
      }
      return data;
    },
  });

  const creditsQuery = useQuery({
    queryKey: ["customer-credits", creditCustomerId],
    enabled: canRead && Boolean(creditCustomerId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers/{id}/credits", {
        params: { path: { id: creditCustomerId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customer credits."));
      }
      return data;
    },
  });

  const createCustomerMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/customers", {
        body: {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          nameSecondary: nameSecondary.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          address: address.trim() || null,
          creditLimit: creditLimit.trim() ? creditLimit.trim() : null,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to create customer."));
      }
      return data;
    },
    onSuccess: (created) => {
      setCode("");
      setName("");
      setNameSecondary("");
      setPhone("");
      setEmail("");
      setAddress("");
      setCreditLimit("");
      setFeedbackError(null);
      setFeedbackSuccess(`Created customer ${created.code} — ${created.name}.`);
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create customer.");
    },
  });

  const toggleArchiveMutation = useMutation({
    mutationFn: async (customer: CustomerItem) => {
      const { data, error } = await apiClient.PATCH("/api/v1/customers/{id}", {
        params: { path: { id: customer.id } },
        body: { isActive: !customer.isActive },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to update customer."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setFeedbackSuccess(`${updated.code} marked ${updated.isActive ? "active" : "archived"}.`);
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to update customer.");
    },
  });

  const savePortalMutation = useMutation({
    mutationFn: async () => {
      if (!portalTarget) {
        throw new Error("No customer selected.");
      }
      if (!portalTarget.portalAccount) {
        const { data, error } = await apiClient.POST("/api/v1/customers/{id}/portal-access", {
          params: { path: { id: portalTarget.id } },
          body: {
            phone: portalPhone.trim(),
            passcode: portalPasscode.trim(),
            email: portalEmail.trim() || null,
          },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, "Unable to provision portal access."));
        }
        return data;
      }

      const { data, error } = await apiClient.PATCH("/api/v1/customers/{id}/portal-access", {
        params: { path: { id: portalTarget.id } },
        body: {
          phone: portalPhone.trim(),
          email: portalEmail.trim() || null,
          isActive: portalActive,
          ...(portalPasscode.trim() ? { passcode: portalPasscode.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to update portal access."));
      }
      return data;
    },
    onSuccess: (account) => {
      const targetCode = portalTarget?.code ?? "Customer";
      setPortalTarget(null);
      setPortalPasscode("");
      setFeedbackError(null);
      setFeedbackSuccess(`Saved Mobile Portal access for ${targetCode} (Phone: ${account.phone}).`);
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to update portal access.");
    },
  });

  const revokePortalMutation = useMutation({
    mutationFn: async (customerId: string) => {
      const { error } = await apiClient.DELETE("/api/v1/customers/{id}/portal-access", {
        params: { path: { id: customerId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, "Unable to revoke portal access."));
      }
    },
    onSuccess: () => {
      setPortalTarget(null);
      setFeedbackError(null);
      setFeedbackSuccess("Revoked customer Mobile Portal credentials.");
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to revoke portal access.");
    },
  });

  function openPortalModal(customer: CustomerItem): void {
    setPortalTarget(customer);
    setPortalPhone(customer.portalAccount?.phone ?? customer.phone ?? "");
    setPortalEmail(customer.portalAccount?.email ?? customer.email ?? "");
    setPortalActive(customer.portalAccount?.isActive ?? true);
    setPortalPasscode("");
  }

  function handleCreateSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!code.trim() || !name.trim()) {
      setFeedbackError("Customer code and name are required.");
      return;
    }
    createCustomerMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="customers.read" />;
  }

  const customers = customersQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          {t.pages.customers.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {t.pages.customers.subtitle}
        </p>
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedbackError ? (
          <Alert variant="destructive">
            <AlertTitle>Customer operation failed</AlertTitle>
            <AlertDescription>{feedbackError}</AlertDescription>
          </Alert>
        ) : null}
        {feedbackSuccess ? (
          <Alert>
            <AlertTitle>Saved</AlertTitle>
            <AlertDescription>{feedbackSuccess}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add Customer</CardTitle>
            <CardDescription>
              Create named contractors or retail buyers with optional credit limits.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateSubmit} className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="cust-code">Customer code</Label>
                <Input
                  id="cust-code"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="CUST-0002"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-name">Customer name</Label>
                <Input
                  id="cust-name"
                  placeholder="Aung Electrical Contractor"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-name-secondary">{t.common.secondaryNameLabel}</Label>
                <Input
                  id="cust-name-secondary"
                  className="font-myanmar"
                  placeholder={t.common.secondaryNamePlaceholder}
                  value={nameSecondary}
                  onChange={(e) => setNameSecondary(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-phone">Customer phone</Label>
                <Input
                  id="cust-phone"
                  placeholder="09250000002"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-email">Email (optional)</Label>
                <Input
                  id="cust-email"
                  type="email"
                  placeholder="contractor@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-credit-limit">Credit limit ({currency}, optional)</Label>
                <Input
                  id="cust-credit-limit"
                  inputMode="decimal"
                  placeholder="500000"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-address">Address (optional)</Label>
                <Input
                  id="cust-address"
                  placeholder="Sanchaung Township, Yangon"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
              <div className="md:col-span-3">
                <Button type="submit" disabled={createCustomerMutation.isPending}>
                  {createCustomerMutation.isPending ? "Saving..." : "Create Customer"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-4 sm:flex-row">
          <div>
            <CardTitle id="customers-table-heading" className="text-base">
              Customer Directory
            </CardTitle>
            <CardDescription>Live open AR balances and available store credits</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="cust-search" className="sr-only">
              Search customers
            </Label>
            <Input
              id="cust-search"
              placeholder="Search code, name, or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-56"
            />
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              Show archived
            </label>
          </div>
        </CardHeader>
        <CardContent>
          {customersQuery.isLoading ? (
            <p className="text-sm text-slate-600">Loading customers...</p>
          ) : customersQuery.isError ? (
            <p className="text-sm text-red-700">{customersQuery.error.message}</p>
          ) : customers.length === 0 ? (
            <p className="text-sm text-slate-600">No customers matched your search.</p>
          ) : (
            <ResponsiveTableWrapper headingId="customers-table-heading">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Code</th>
                    <th scope="col">Name</th>
                    <th scope="col">Phone</th>
                    <th scope="col">Credit Limit</th>
                    <th scope="col">Open AR</th>
                    <th scope="col">Store Credit</th>
                    <th scope="col">Mobile Portal</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => {
                    const custLabel = formatBilingualName(customer.name, customer.nameSecondary);
                    return (
                      <tr key={customer.id}>
                        <td data-label="Code" className="font-mono text-xs font-semibold">
                          {customer.code}
                          {customer.isWalkIn ? (
                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              Walk-In
                            </span>
                          ) : null}
                        </td>
                        <td
                          data-label="Name"
                          className="font-medium text-slate-900 dark:text-slate-100"
                        >
                          <div>
                            {custLabel.primary}
                            {!customer.isActive ? (
                              <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                                Archived
                              </span>
                            ) : null}
                          </div>
                          {custLabel.secondary ? (
                            <div className="font-myanmar text-xs font-normal text-slate-500 dark:text-slate-400">
                              {custLabel.secondary}
                            </div>
                          ) : null}
                        </td>
                        <td
                          data-label="Phone"
                          className="text-xs text-slate-700 dark:text-slate-300"
                        >
                          {customer.phone ?? "—"}
                        </td>
                        <td data-label="Credit Limit" className="tabular-nums font-mono text-xs">
                          {customer.creditLimit
                            ? formatMoneyDisplay(customer.creditLimit, currencyScale, currency)
                            : "Unrestricted"}
                        </td>
                        <td
                          data-label="Open AR"
                          className="tabular-nums font-mono text-xs font-medium"
                        >
                          {formatMoneyDisplay(
                            customer.outstandingArBalance,
                            currencyScale,
                            currency,
                          )}
                        </td>
                        <td data-label="Store Credit" className="tabular-nums font-mono text-xs">
                          {formatMoneyDisplay(
                            customer.availableCreditBalance,
                            currencyScale,
                            currency,
                          )}
                        </td>
                        <td data-label="Mobile Portal" className="text-xs">
                          {customer.isWalkIn ? (
                            <span className="text-slate-400">N/A</span>
                          ) : customer.portalAccount ? (
                            <span
                              className={
                                customer.portalAccount.isActive
                                  ? "font-medium text-emerald-700"
                                  : "text-amber-700"
                              }
                            >
                              {customer.portalAccount.phone} (
                              {customer.portalAccount.isActive ? "Active" : "Disabled"})
                            </span>
                          ) : (
                            <span className="text-slate-500">Not enrolled</span>
                          )}
                        </td>
                        <td data-label="Actions" className="space-x-1.5 whitespace-nowrap">
                          {!customer.isWalkIn && canWrite ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openPortalModal(customer)}
                            >
                              {customer.portalAccount ? "Manage Portal" : "Enable Portal"}
                            </Button>
                          ) : null}
                          {!customer.isWalkIn ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setCreditCustomerId(customer.id)}
                            >
                              Credits
                            </Button>
                          ) : null}
                          {!customer.isWalkIn && canWrite ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={toggleArchiveMutation.isPending}
                              onClick={() => toggleArchiveMutation.mutate(customer)}
                            >
                              {customer.isActive ? "Archive" : "Restore"}
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>

      <ModalDialog
        open={Boolean(portalTarget)}
        onClose={() => {
          setPortalTarget(null);
          setPortalPasscode("");
        }}
        title={
          portalTarget ? `Mobile Portal Access — ${portalTarget.code}` : "Mobile Portal Access"
        }
        description="Configure Phone + Passcode login for the Flutter Mobile Customer Portal (OBD-05)."
      >
        {portalTarget ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              savePortalMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="portal-phone">Portal phone number</Label>
              <Input
                id="portal-phone"
                autoFocus
                placeholder="09250000002"
                value={portalPhone}
                onChange={(e) => setPortalPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="portal-passcode">
                {portalTarget.portalAccount
                  ? "New 6-12 digit passcode (leave blank to keep current)"
                  : "Strong 6-12 digit passcode (no repeated/sequential digits)"}
              </Label>
              <Input
                id="portal-passcode"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                placeholder="246810"
                value={portalPasscode}
                onChange={(e) => setPortalPasscode(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="portal-email">Portal email (optional)</Label>
              <Input
                id="portal-email"
                type="email"
                value={portalEmail}
                onChange={(e) => setPortalEmail(e.target.value)}
              />
            </div>
            {portalTarget.portalAccount ? (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={portalActive}
                  onChange={(e) => setPortalActive(e.target.checked)}
                />
                Portal login active
              </label>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {portalTarget.portalAccount ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={revokePortalMutation.isPending}
                  onClick={() => revokePortalMutation.mutate(portalTarget.id)}
                >
                  Revoke Access
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setPortalTarget(null);
                    setPortalPasscode("");
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={savePortalMutation.isPending}>
                  {savePortalMutation.isPending ? "Saving..." : "Save Portal Access"}
                </Button>
              </div>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={Boolean(creditCustomerId)}
        onClose={() => setCreditCustomerId(null)}
        title="Customer Store Credits & Overpayments"
        description="Available credit notes usable as CREDIT_NOTE tenders."
      >
        {creditsQuery.isLoading ? (
          <p className="text-sm text-slate-600">Loading credit ledger...</p>
        ) : creditsQuery.isError ? (
          <p className="text-sm text-red-700">{creditsQuery.error.message}</p>
        ) : (creditsQuery.data?.length ?? 0) === 0 ? (
          <p className="text-sm text-slate-600">No store credits or overpayments recorded.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {creditsQuery.data!.map((credit) => (
              <li
                key={credit.id}
                className="flex items-center justify-between rounded-md border border-slate-200 p-3"
              >
                <div>
                  <p className="font-medium text-slate-900">{credit.sourceType}</p>
                  <p className="text-xs text-slate-500">
                    Issued {new Date(credit.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="text-right font-mono text-xs">
                  <p className="font-semibold text-slate-900">
                    Remaining: {formatMoneyDisplay(credit.remainingAmount, currencyScale, currency)}
                  </p>
                  <p className="text-slate-500">
                    Original: {formatMoneyDisplay(credit.originalAmount, currencyScale, currency)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </ModalDialog>
    </div>
  );
}
