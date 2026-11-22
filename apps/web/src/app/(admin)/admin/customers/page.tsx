"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@retail-erp/api-client";
import { UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CustomerItem = components["schemas"]["CustomerItemDto"];

export default function CustomersPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("customers.read");
  const canWrite = hasPermission("customers.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [searchTerm, setSearchTerm] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);

  // Create customer form
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [nameSecondary, setNameSecondary] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [creditLimit, setCreditLimit] = useState("");

  // Portal Access modal & Credits inspection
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
    enabled: Boolean(creditCustomerId) && canRead,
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
      setCreateDrawerOpen(false);
      setFeedbackError(null);
      const message = `Created customer ${created.code} — ${created.name}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customers-pos"] });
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
      const message = `${updated.code} marked ${updated.isActive ? "active" : "archived"}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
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
      const message = `Saved Mobile Portal access for ${targetCode} (${account.phone}).`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : "Portal access save failed.");
    },
  });

  function openPortalDialog(customer: CustomerItem): void {
    setPortalTarget(customer);
    setPortalPhone(customer.portalAccount?.phone ?? customer.phone ?? "");
    setPortalEmail(customer.portalAccount?.email ?? customer.email ?? "");
    setPortalActive(customer.portalAccount?.isActive ?? true);
    setPortalPasscode("");
  }

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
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
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.domains.crm}
        title={t.pages.customers.title}
        subtitle={t.pages.customers.subtitle}
        actions={
          canWrite ? (
            <Button
              type="button"
              size="sm"
              data-testid="customers-new-button"
              onClick={() => setCreateDrawerOpen(true)}
              className="gap-1.5"
            >
              <UserPlus className="size-4" aria-hidden="true" />
              <span>{t.actions.newCustomer}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Customer action error</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <FilterToolbar
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchInputId="cust-search"
        searchLabel="Search customers"
        searchPlaceholder="Filter by customer code, name, or phone..."
        summaryText={`${customers.length} customers`}
        filters={
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(event) => setIncludeArchived(event.target.checked)}
            />
            <span>Include archived</span>
          </label>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle id="customers-table-heading" className="text-base">
            Customer Accounts
          </CardTitle>
          <CardDescription>
            Monitor credit ceilings, outstanding AR balances, store credit balances, and Mobile
            Customer Portal credentials.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {customersQuery.isLoading ? (
            <TableSkeleton rows={6} columns={8} label={t.actions.loading} />
          ) : customers.length === 0 ? (
            <EmptyState
              title={t.emptyStates.noRecords}
              description={t.emptyStates.tryDifferentFilter}
              actionLabel={canWrite ? t.actions.newCustomer : undefined}
              onAction={canWrite ? () => setCreateDrawerOpen(true) : undefined}
            />
          ) : (
            <ResponsiveTableWrapper headingId="customers-table-heading" mode="scroll">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t.table.code}</th>
                    <th>{t.table.name}</th>
                    <th>{t.table.phone}</th>
                    <th>Credit Limit</th>
                    <th>Open AR</th>
                    <th>Store Credit</th>
                    <th>Mobile Portal</th>
                    <th>{t.table.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => {
                    const custLabel = formatBilingualName(customer.name, customer.nameSecondary);
                    return (
                      <tr key={customer.id}>
                        <td
                          data-label={t.table.code}
                          className="font-mono text-xs font-semibold whitespace-nowrap"
                        >
                          <span>{customer.code}</span>
                          {customer.isWalkIn ? (
                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              Walk-In
                            </span>
                          ) : null}
                        </td>
                        <td
                          data-label={t.table.name}
                          className="font-medium text-slate-900 dark:text-slate-100"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{custLabel.primary}</span>
                            {!customer.isActive ? (
                              <StatusBadge status="ARCHIVED" label="Archived" />
                            ) : null}
                          </div>
                          {custLabel.secondary ? (
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {custLabel.secondary}
                            </div>
                          ) : null}
                        </td>
                        <td
                          data-label={t.table.phone}
                          className="font-mono text-xs whitespace-nowrap tabular-nums"
                        >
                          {customer.phone ?? "—"}
                        </td>
                        <td
                          data-label="Credit Limit"
                          className="font-mono text-xs whitespace-nowrap tabular-nums"
                        >
                          {customer.creditLimit
                            ? formatMoneyDisplay(customer.creditLimit, currencyScale, currency)
                            : "Unrestricted"}
                        </td>
                        <td
                          data-label="Open AR"
                          className="font-mono text-xs font-semibold whitespace-nowrap tabular-nums"
                        >
                          {formatMoneyDisplay(
                            customer.outstandingArBalance,
                            currencyScale,
                            currency,
                          )}
                        </td>
                        <td
                          data-label="Store Credit"
                          className="font-mono text-xs whitespace-nowrap tabular-nums"
                        >
                          {formatMoneyDisplay(
                            customer.availableCreditBalance,
                            currencyScale,
                            currency,
                          )}
                        </td>
                        <td data-label="Mobile Portal" className="text-xs">
                          {customer.isWalkIn ? (
                            <span className="text-slate-400 dark:text-slate-500">N/A</span>
                          ) : customer.portalAccount ? (
                            <div className="flex flex-col gap-1">
                              <StatusBadge
                                status={customer.portalAccount.isActive ? "ACTIVE" : "SUSPENDED"}
                                label={customer.portalAccount.isActive ? "Active" : "Suspended"}
                              />
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {customer.portalAccount.phone}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">Not enabled</span>
                          )}
                        </td>
                        <td data-label={t.table.actions}>
                          <div className="flex flex-wrap gap-1.5">
                            {!customer.isWalkIn && canWrite ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openPortalDialog(customer)}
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
                          </div>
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

      {/* Create Customer Slide-Over Drawer */}
      <SlideOverDrawer
        open={createDrawerOpen}
        onClose={() => setCreateDrawerOpen(false)}
        title="Create Customer"
        description="Register a contractor, retail account, or credit customer with optional AR limit."
        testId="customers-create-drawer"
        size="lg"
      >
        <form onSubmit={handleCreateSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cust-code">Customer code</Label>
            <Input
              id="cust-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="CUST-300"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-name">Customer name</Label>
            <Input
              id="cust-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Golden Star Builders"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-name-secondary">{t.common.secondaryNameLabel}</Label>
            <Input
              id="cust-name-secondary"
              value={nameSecondary}
              onChange={(event) => setNameSecondary(event.target.value)}
              placeholder={t.common.secondaryNamePlaceholder}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-phone">Customer phone</Label>
            <Input
              id="cust-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="09400000010"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-email">Email (optional)</Label>
            <Input
              id="cust-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="accounts@contractor.mm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-limit">Credit limit ({currency})</Label>
            <Input
              id="cust-limit"
              value={creditLimit}
              onChange={(event) => setCreditLimit(event.target.value)}
              placeholder="Leave empty for unrestricted"
              className="font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="cust-address">Address (optional)</Label>
            <Input
              id="cust-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="No. 45, Kabar Aye Pagoda Rd, Yangon"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setCreateDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={createCustomerMutation.isPending}>
              {createCustomerMutation.isPending ? "Creating..." : "Create Customer"}
            </Button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Mobile Portal Access Modal */}
      <ModalDialog
        open={Boolean(portalTarget)}
        onClose={() => setPortalTarget(null)}
        title={
          portalTarget ? `Mobile Portal Access — ${portalTarget.code}` : "Mobile Portal Access"
        }
        description="Provision or update Customer Portal Phone + Passcode login for the mobile app."
      >
        {portalTarget ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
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
                onChange={(event) => setPortalPhone(event.target.value)}
                required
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
                placeholder="e.g., 246810"
                value={portalPasscode}
                onChange={(event) => setPortalPasscode(event.target.value)}
                required={!portalTarget.portalAccount}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="portal-email">Portal email (optional)</Label>
              <Input
                id="portal-email"
                type="email"
                value={portalEmail}
                onChange={(event) => setPortalEmail(event.target.value)}
              />
            </div>

            {portalTarget.portalAccount ? (
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={portalActive}
                  onChange={(event) => setPortalActive(event.target.checked)}
                />
                <span>Portal login active</span>
              </label>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setPortalTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={savePortalMutation.isPending}>
                {savePortalMutation.isPending ? "Saving..." : "Save Portal Access"}
              </Button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      {/* Store Credits Inspection Modal */}
      <ModalDialog
        open={Boolean(creditCustomerId)}
        onClose={() => setCreditCustomerId(null)}
        title="Customer Store Credits & Overpayments"
        description="Available credit notes usable as CREDIT_NOTE tenders."
      >
        {creditsQuery.isLoading ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">Loading credit ledger...</p>
        ) : creditsQuery.isError ? (
          <p className="text-sm text-rose-700 dark:text-rose-400">{creditsQuery.error.message}</p>
        ) : (creditsQuery.data?.length ?? 0) === 0 ? (
          <EmptyState title="No active store credits for this customer." />
        ) : (
          <div className="space-y-2.5">
            {creditsQuery.data!.map((credit) => (
              <div
                key={credit.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {credit.sourceType}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Issued {new Date(credit.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Remaining: {formatMoneyDisplay(credit.remainingAmount, currencyScale, currency)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Original: {formatMoneyDisplay(credit.originalAmount, currencyScale, currency)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
