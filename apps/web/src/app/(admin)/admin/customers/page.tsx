"use client";

import { compareDecimal, sumMoney, toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@retail-erp/api-client";
import { CreditCard, Smartphone, UserPlus, Users, Wallet } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { CustomerStatementDrawer } from "@/features/customers/customer-statement-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CustomerItem = components["schemas"]["CustomerItemDto"];
type CustomerQuickFilter = "ALL" | "OPEN_AR" | "STORE_CREDIT" | "PORTAL_ACTIVE";

function computeCreditUtilization(
  openAr: string,
  creditLimit: string | null | undefined,
): string | null {
  if (!creditLimit) {
    return null;
  }
  try {
    const arDec = toDecimal(openAr);
    const limitDec = toDecimal(creditLimit);
    if (!limitDec.gt(0)) {
      return null;
    }
    const pct = arDec.div(limitDec).mul(100);
    if (pct.lte(0)) {
      return "0.0";
    }
    if (pct.gte(100)) {
      return "100.0";
    }
    return pct.toDecimalPlaces(1).toFixed(1);
  } catch {
    return null;
  }
}

export default function CustomersPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("customers.read");
  const canWrite = hasPermission("customers.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const [searchTerm, setSearchTerm] = useState("");
  const [quickFilter, setQuickFilter] = useState<CustomerQuickFilter>("ALL");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  // Edit customer form state (inside Detail Drawer)
  const [editName, setEditName] = useState("");
  const [editNameSecondary, setEditNameSecondary] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editCreditLimit, setEditCreditLimit] = useState("");
  const [editCreditDays, setEditCreditDays] = useState("0");

  // Create customer form
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [nameSecondary, setNameSecondary] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [creditDays, setCreditDays] = useState("0");

  // Portal Access modal, Statement & Credits inspection
  const [portalTarget, setPortalTarget] = useState<CustomerItem | null>(null);
  const [portalPhone, setPortalPhone] = useState("");
  const [portalEmail, setPortalEmail] = useState("");
  const [portalPasscode, setPortalPasscode] = useState("");
  const [portalActive, setPortalActive] = useState(true);

  const [creditCustomerId, setCreditCustomerId] = useState<string | null>(null);
  const [statementCustomer, setStatementCustomer] = useState<{
    readonly id: string;
    readonly label: string;
  } | null>(null);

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
        throw new Error(extractApiErrorMessage(error, t("errors.loadCustomers")));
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
        throw new Error(extractApiErrorMessage(error, t("customers.loadCreditsError")));
      }
      return data;
    },
  });

  const createCustomerMutation = useMutation({
    mutationFn: async () => {
      const parsedCreditDays = creditDays.trim() ? Number.parseInt(creditDays.trim(), 10) : 0;
      const { data, error } = await apiClient.POST("/api/v1/customers", {
        body: {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          nameSecondary: nameSecondary.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          address: address.trim() || null,
          creditLimit: creditLimit.trim() ? creditLimit.trim() : null,
          creditDays:
            Number.isFinite(parsedCreditDays) && parsedCreditDays >= 0 ? parsedCreditDays : 0,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("customers.createError")));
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
      setCreditDays("0");
      setCreateDrawerOpen(false);
      setFeedbackError(null);
      const message = t("customers.createdToast", {
        code: created.code,
        name: created.name,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customers-pos"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("customers.createError"));
    },
  });

  const toggleArchiveMutation = useMutation({
    mutationFn: async (customer: CustomerItem) => {
      const { data, error } = await apiClient.PATCH("/api/v1/customers/{id}", {
        params: { path: { id: customer.id } },
        body: { isActive: !customer.isActive },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("customers.updateError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = t(
        updated.isActive ? "customers.markedActiveToast" : "customers.markedArchivedToast",
        { code: updated.code },
      );
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("customers.updateError"));
    },
  });

  const savePortalMutation = useMutation({
    mutationFn: async () => {
      if (!portalTarget) {
        throw new Error(t("customers.noCustomerSelected"));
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
          throw new Error(extractApiErrorMessage(error, t("customers.provisionPortalError")));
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
        throw new Error(extractApiErrorMessage(error, t("customers.updatePortalError")));
      }
      return data;
    },
    onSuccess: (account) => {
      const targetCode = portalTarget?.code ?? t("table.customer");
      setPortalTarget(null);
      setPortalPasscode("");
      setFeedbackError(null);
      const message = t("customers.savedPortalToast", {
        code: targetCode,
        phone: account.phone,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("customers.portalSaveFailed"));
    },
  });

  const updateCustomerMutation = useMutation({
    mutationFn: async (customerId: string) => {
      const parsedCreditDays = editCreditDays.trim()
        ? Number.parseInt(editCreditDays.trim(), 10)
        : 0;
      const { data, error } = await apiClient.PATCH("/api/v1/customers/{id}", {
        params: { path: { id: customerId } },
        body: {
          name: editName.trim(),
          nameSecondary: editNameSecondary.trim() || null,
          phone: editPhone.trim() || null,
          email: editEmail.trim() || null,
          address: editAddress.trim() || null,
          creditLimit: editCreditLimit.trim() ? editCreditLimit.trim() : null,
          creditDays:
            Number.isFinite(parsedCreditDays) && parsedCreditDays >= 0 ? parsedCreditDays : 0,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("customers.updateError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = `${updated.code} — ${updated.name}`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customers-pos"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("customers.updateError"));
    },
  });

  function openCustomerDetail(customer: CustomerItem): void {
    setSelectedCustomerId(customer.id);
    setEditName(customer.name);
    setEditNameSecondary(customer.nameSecondary ?? "");
    setEditPhone(customer.phone ?? "");
    setEditEmail(customer.email ?? "");
    setEditAddress(customer.address ?? "");
    setEditCreditLimit(customer.creditLimit ?? "");
    setEditCreditDays(String(customer.creditDays ?? 0));
    setFeedbackError(null);
  }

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
      setFeedbackError(t("customers.codeNameRequired"));
      return;
    }
    createCustomerMutation.mutate();
  }

  if (!canRead) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("pages.customers.title")}
          subtitle={t("pages.customers.subtitle")}
        />
        <PermissionDeniedAlert permission="customers.read" />
      </div>
    );
  }

  const customers = customersQuery.data?.data ?? [];
  const inspectedCustomer = selectedCustomerId
    ? (customers.find((c) => c.id === selectedCustomerId) ?? null)
    : null;
  const totalOpenAr = sumMoney(
    customers.map((c) => c.outstandingArBalance),
    currencyScale,
  );
  const totalStoreCredit = sumMoney(
    customers.map((c) => c.availableCreditBalance),
    currencyScale,
  );
  const portalEnabledCount = customers.filter((c) => Boolean(c.portalAccount?.isActive)).length;

  const visibleCustomers = customers.filter((c) => {
    if (quickFilter === "OPEN_AR") {
      try {
        return compareDecimal(c.outstandingArBalance, "0") > 0;
      } catch {
        return false;
      }
    }
    if (quickFilter === "STORE_CREDIT") {
      try {
        return compareDecimal(c.availableCreditBalance, "0") > 0;
      } catch {
        return false;
      }
    }
    if (quickFilter === "PORTAL_ACTIVE") {
      return Boolean(c.portalAccount?.isActive);
    }
    return true;
  });

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.crm")}
        title={t("pages.customers.title")}
        subtitle={t("pages.customers.subtitle")}
        actions={
          canWrite ? (
            <Button
              type="button"
              size="sm"
              data-testid="customers-new-button"
              onClick={() => setCreateDrawerOpen(true)}
              className="gap-1.5"
            >
              <UserPlus className="size-3.5" aria-hidden="true" />
              <span>{t("actions.newCustomer")}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("customers.actionErrorTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{t("common.success")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={t("customers.metricStripAria")}
        items={[
          {
            id: "cust-total-count",
            label: t("customers.accountsTitle"),
            value: customersQuery.data?.meta.totalItems ?? customers.length,
            detail: t("customers.metricAccountsDetail"),
            icon: <Users className="size-4" />,
            active: quickFilter === "ALL",
            onClick: () => setQuickFilter("ALL"),
          },
          {
            id: "cust-open-ar",
            label: t("customers.metricOpenArLabel"),
            value: formatMoneyDisplay(totalOpenAr, currencyScale, currency),
            detail: t("customers.metricOpenArDetail"),
            tone: compareDecimal(totalOpenAr, "0") > 0 ? "warning" : "neutral",
            icon: <CreditCard className="size-4" />,
            active: quickFilter === "OPEN_AR",
            onClick: () => setQuickFilter((prev) => (prev === "OPEN_AR" ? "ALL" : "OPEN_AR")),
          },
          {
            id: "cust-store-credit",
            label: t("customers.metricStoreCreditLabel"),
            value: formatMoneyDisplay(totalStoreCredit, currencyScale, currency),
            detail: t("customers.metricStoreCreditDetail"),
            tone: "accent",
            icon: <Wallet className="size-4" />,
            active: quickFilter === "STORE_CREDIT",
            onClick: () =>
              setQuickFilter((prev) => (prev === "STORE_CREDIT" ? "ALL" : "STORE_CREDIT")),
          },
          {
            id: "cust-portal-active",
            label: t("customers.metricPortalActiveLabel"),
            value: portalEnabledCount,
            detail: t("customers.metricPortalActiveDetail"),
            tone: portalEnabledCount > 0 ? "success" : "neutral",
            icon: <Smartphone className="size-4" />,
            active: quickFilter === "PORTAL_ACTIVE",
            onClick: () =>
              setQuickFilter((prev) => (prev === "PORTAL_ACTIVE" ? "ALL" : "PORTAL_ACTIVE")),
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h2 id="customers-table-heading" className="erp-type-section-title">
              {t("customers.accountsTitle")}
            </h2>
            <p className="erp-type-caption hidden text-[var(--text-secondary)] md:inline">
              {t("customers.directorySubheading")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: t("customers.filterAll") },
                { id: "OPEN_AR", label: t("table.openAr") },
                { id: "STORE_CREDIT", label: t("table.storeCredit") },
                { id: "PORTAL_ACTIVE", label: t("customers.filterPortalActive") },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={quickFilter === opt.id}
                onClick={() => setQuickFilter(opt.id)}
                className="erp-chip"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={setSearchTerm}
          searchInputId="cust-search"
          searchLabel={t("customers.searchLabel")}
          searchPlaceholder={t("customers.searchPlaceholder")}
          summaryText={t("customers.summaryCount", {
            visible: visibleCustomers.length,
            total: customers.length,
          })}
          filters={
            <label className="erp-surface-subtle erp-type-label flex cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] px-3 py-1">
              <Checkbox
                checked={includeArchived}
                onChange={(event) => setIncludeArchived(event.target.checked)}
              />
              <span>{t("filters.includeArchived")}</span>
            </label>
          }
        />

        <CardContent className="p-0">
          {customersQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={8} label={t("actions.loading")} />
            </div>
          ) : visibleCustomers.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t("emptyStates.noRecords")}
                description={t("emptyStates.tryDifferentFilter")}
                actionLabel={canWrite ? t("actions.newCustomer") : undefined}
                onAction={canWrite ? () => setCreateDrawerOpen(true) : undefined}
              />
            </div>
          ) : (
            <ResponsiveTableWrapper
              headingId="customers-table-heading"
              mode="stack"
              flush
              stickyHeader
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("table.code")}</th>
                    <th className="min-w-[150px]">{t("table.name")}</th>
                    <th>{t("table.phone")}</th>
                    <th>{t("customers.colCreditLimit")}</th>
                    <th className="text-end">{t("table.openAr")}</th>
                    <th className="text-end">{t("table.storeCredit")}</th>
                    <th>{t("customers.colMobilePortal")}</th>
                    <th className="w-8" aria-label={t("actions.viewDetails")} />
                  </tr>
                </thead>
                <tbody>
                  {visibleCustomers.map((customer) => {
                    const custLabel = formatBilingualName(customer.name, customer.nameSecondary);
                    const utilPct = computeCreditUtilization(
                      customer.outstandingArBalance,
                      customer.creditLimit,
                    );
                    const hasAr = (() => {
                      try {
                        return compareDecimal(customer.outstandingArBalance, "0") > 0;
                      } catch {
                        return false;
                      }
                    })();
                    return (
                      <tr
                        key={customer.id}
                        className="erp-row-clickable"
                        data-selected={selectedCustomerId === customer.id ? "true" : undefined}
                        onClick={(event) => {
                          if (!isInteractiveRowTarget(event.target)) {
                            openCustomerDetail(customer);
                          }
                        }}
                      >
                        <td
                          data-label={t("table.code")}
                          className="font-mono font-semibold whitespace-nowrap"
                        >
                          <div className="flex flex-wrap items-center justify-end gap-1 sm:justify-start">
                            <span>{customer.code}</span>
                            {customer.isWalkIn ? (
                              <span className="erp-surface-subtle erp-type-label rounded-[var(--radius-pill)] px-1.5 py-0.5 font-medium">
                                {t("common.walkInBadge")}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td
                          data-label={t("table.name")}
                          data-stack-primary
                          className="min-w-[150px] font-medium text-[var(--text-primary)] sm:max-w-[260px]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center justify-start gap-1.5">
                              <span className="erp-cell-clamp" title={custLabel.primary}>
                                {custLabel.primary}
                              </span>
                              {!customer.isActive ? (
                                <StatusBadge status="ARCHIVED" label={t("common.archived")} />
                              ) : null}
                            </div>
                            {custLabel.secondary ? (
                              <div
                                className="erp-type-caption font-myanmar erp-cell-clamp"
                                title={custLabel.secondary}
                              >
                                {custLabel.secondary}
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td
                          data-label={t("table.phone")}
                          className="font-mono whitespace-nowrap tabular-nums"
                        >
                          {customer.phone ?? "—"}
                        </td>
                        <td
                          data-label={t("customers.colCreditLimit")}
                          className="whitespace-nowrap"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1 font-sans whitespace-nowrap tabular-nums">
                              <span>
                                {customer.creditLimit
                                  ? formatMoneyDisplay(
                                      customer.creditLimit,
                                      currencyScale,
                                      currency,
                                    )
                                  : t("customers.unrestricted")}
                              </span>
                              {customer.creditDays > 0 ? (
                                <span className="erp-surface-subtle erp-type-label rounded-[var(--radius-pill)] px-1.5 py-0.5 font-medium">
                                  {t("common.netDays", { days: customer.creditDays })}
                                </span>
                              ) : null}
                            </div>
                            {utilPct !== null ? (
                              <div className="mt-0.5 space-y-0.5">
                                <div className="h-1 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                  <div
                                    style={{ width: `${utilPct}%` }}
                                    className={`h-full rounded-[var(--radius-pill)] ${
                                      toDecimal(utilPct).gte(95)
                                        ? "bg-[var(--status-danger-fg)]"
                                        : toDecimal(utilPct).gte(75)
                                          ? "bg-[var(--status-warning-fg)]"
                                          : "bg-[var(--accent-teal)]"
                                    }`}
                                  />
                                </div>
                                <p className="erp-type-caption tabular-nums">
                                  {t("customers.utilizedPct", { pct: utilPct })}
                                </p>
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td
                          data-label={t("table.openAr")}
                          className={`text-end font-sans font-semibold whitespace-nowrap tabular-nums ${
                            hasAr ? "text-[var(--status-warning-fg)]" : "text-[var(--text-muted)]"
                          }`}
                        >
                          {formatMoneyDisplay(
                            customer.outstandingArBalance,
                            currencyScale,
                            currency,
                          )}
                        </td>
                        <td
                          data-label={t("table.storeCredit")}
                          className="text-end font-sans whitespace-nowrap tabular-nums"
                        >
                          {formatMoneyDisplay(
                            customer.availableCreditBalance,
                            currencyScale,
                            currency,
                          )}
                        </td>
                        <td
                          data-label={t("customers.colMobilePortal")}
                          className="whitespace-nowrap"
                        >
                          {customer.isWalkIn ? (
                            <span className="text-[var(--text-muted)]">
                              {t("customers.notApplicable")}
                            </span>
                          ) : customer.portalAccount ? (
                            <div className="flex flex-col items-end gap-0.5 sm:items-start">
                              <StatusBadge
                                status={customer.portalAccount.isActive ? "ACTIVE" : "SUSPENDED"}
                                label={localizeStatus(
                                  customer.portalAccount.isActive ? "ACTIVE" : "SUSPENDED",
                                )}
                              />
                              <span className="erp-type-caption font-mono tabular-nums">
                                {customer.portalAccount.phone}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)]">
                              {t("customers.notEnabled")}
                            </span>
                          )}
                        </td>
                        <RowChevronCell
                          label={`${t("actions.viewDetails")}: ${customer.code}`}
                          onOpen={() => openCustomerDetail(customer)}
                          dataLabel={t("actions.viewDetails")}
                        />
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
        title={t("actions.createCustomer")}
        description={t("customers.createDrawerDesc")}
        testId="customers-create-drawer"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreateDrawerOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              form="customers-create-form"
              disabled={createCustomerMutation.isPending}
            >
              {createCustomerMutation.isPending
                ? t("actions.creating")
                : t("actions.createCustomer")}
            </Button>
          </div>
        }
      >
        <form
          id="customers-create-form"
          onSubmit={handleCreateSubmit}
          className="grid gap-3 sm:grid-cols-2"
        >
          {feedbackError ? (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertTitle>{t("customers.formErrorTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="cust-code">{t("customers.codeLabel")}</Label>
            <Input
              id="cust-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder={t("customers.codePlaceholder")}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-name">{t("customers.nameLabel")}</Label>
            <Input
              id="cust-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("customers.namePlaceholder")}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-name-secondary">{t("common.secondaryNameLabel")}</Label>
            <Input
              id="cust-name-secondary"
              value={nameSecondary}
              onChange={(event) => setNameSecondary(event.target.value)}
              placeholder={t("common.secondaryNamePlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-phone">{t("customers.phoneLabel")}</Label>
            <Input
              id="cust-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder={t("customers.phonePlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-email">{t("common.emailOptional")}</Label>
            <Input
              id="cust-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t("customers.emailPlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-limit">{t("customers.creditLimitLabel", { currency })}</Label>
            <Input
              id="cust-limit"
              value={creditLimit}
              onChange={(event) => setCreditLimit(event.target.value)}
              placeholder={t("customers.creditLimitPlaceholder")}
              className="font-sans tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-credit-days">{t("customers.creditDaysLabel")}</Label>
            <Input
              id="cust-credit-days"
              type="number"
              inputMode="numeric"
              min={0}
              max={3650}
              value={creditDays}
              onChange={(event) => setCreditDays(event.target.value)}
              placeholder={t("customers.creditDaysPlaceholder")}
              className="font-sans tabular-nums"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="cust-address">{t("common.addressOptional")}</Label>
            <Input
              id="cust-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder={t("customers.addressPlaceholder")}
            />
          </div>
        </form>
      </SlideOverDrawer>

      <CustomerStatementDrawer
        customerId={statementCustomer?.id ?? null}
        customerLabel={statementCustomer?.label}
        onClose={() => setStatementCustomer(null)}
        currency={currency}
        currencyScale={currencyScale}
      />

      {/* Customer Detail & Edit Drawer (placed before child modals for logical DOM & top-layer stacking order) */}
      <SlideOverDrawer
        open={Boolean(inspectedCustomer)}
        onClose={() => setSelectedCustomerId(null)}
        title={inspectedCustomer ? inspectedCustomer.code : t("common.recordDetails")}
        description={
          inspectedCustomer
            ? formatBilingualName(inspectedCustomer.name, inspectedCustomer.nameSecondary).primary
            : undefined
        }
        testId="customer-detail-drawer"
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedCustomerId(null)}
            >
              {t("common.close")}
            </Button>
            {inspectedCustomer && !inspectedCustomer.isWalkIn && canWrite ? (
              <Button
                type="submit"
                size="sm"
                form="customer-detail-edit-form"
                disabled={updateCustomerMutation.isPending}
              >
                {updateCustomerMutation.isPending ? t("actions.loading") : t("actions.save")}
              </Button>
            ) : null}
          </div>
        }
      >
        {inspectedCustomer ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField label={t("table.code")} value={inspectedCustomer.code} mono />
              <DetailField
                label={t("table.status")}
                value={
                  <StatusBadge
                    status={inspectedCustomer.isActive ? "ACTIVE" : "ARCHIVED"}
                    label={
                      inspectedCustomer.isActive ? localizeStatus("ACTIVE") : t("common.archived")
                    }
                  />
                }
              />
              <DetailField
                label={t("table.openAr")}
                value={formatMoneyDisplay(
                  inspectedCustomer.outstandingArBalance,
                  currencyScale,
                  currency,
                )}
              />
              <DetailField
                label={t("table.storeCredit")}
                value={formatMoneyDisplay(
                  inspectedCustomer.availableCreditBalance,
                  currencyScale,
                  currency,
                )}
              />
              <DetailField
                label={t("customers.colCreditLimit")}
                value={
                  inspectedCustomer.creditLimit
                    ? formatMoneyDisplay(inspectedCustomer.creditLimit, currencyScale, currency)
                    : t("customers.unrestricted")
                }
              />
              <DetailField
                label={t("customers.colMobilePortal")}
                value={
                  inspectedCustomer.isWalkIn ? (
                    t("customers.notApplicable")
                  ) : inspectedCustomer.portalAccount ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge
                        status={inspectedCustomer.portalAccount.isActive ? "ACTIVE" : "SUSPENDED"}
                        label={localizeStatus(
                          inspectedCustomer.portalAccount.isActive ? "ACTIVE" : "SUSPENDED",
                        )}
                      />
                      <span className="erp-type-caption font-mono tabular-nums">
                        {inspectedCustomer.portalAccount.phone}
                      </span>
                    </div>
                  ) : (
                    t("customers.notEnabled")
                  )
                }
              />
              {inspectedCustomer.address ? (
                <DetailField
                  label={t("common.addressOptional")}
                  value={inspectedCustomer.address}
                  fullWidth
                />
              ) : null}
            </DetailSummaryGrid>

            {!inspectedCustomer.isWalkIn ? (
              <DetailActionSection title={t("table.actions")}>
                {canWrite ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="customer-detail-portal-button"
                    onClick={() => openPortalDialog(inspectedCustomer)}
                  >
                    {inspectedCustomer.portalAccount
                      ? t("customers.managePortal")
                      : t("customers.enablePortal")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = inspectedCustomer;
                    setSelectedCustomerId(null);
                    setStatementCustomer({
                      id: target.id,
                      label: `${target.code} — ${target.name}`,
                    });
                  }}
                >
                  {t("common.statement")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="customer-detail-credits-button"
                  onClick={() => setCreditCustomerId(inspectedCustomer.id)}
                >
                  {t("customers.creditsAction")}
                </Button>
                {canWrite ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={inspectedCustomer.isActive ? "destructive" : "outline"}
                    disabled={toggleArchiveMutation.isPending}
                    onClick={() => toggleArchiveMutation.mutate(inspectedCustomer)}
                  >
                    {inspectedCustomer.isActive
                      ? t("actions.archive")
                      : t("customers.restoreAction")}
                  </Button>
                ) : null}
              </DetailActionSection>
            ) : null}

            {!inspectedCustomer.isWalkIn && canWrite ? (
              <form
                id="customer-detail-edit-form"
                className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  updateCustomerMutation.mutate(inspectedCustomer.id);
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="edit-cust-name">{t("customers.nameLabel")}</Label>
                  <Input
                    id="edit-cust-name"
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-cust-name-secondary">{t("common.secondaryNameLabel")}</Label>
                  <Input
                    id="edit-cust-name-secondary"
                    value={editNameSecondary}
                    onChange={(event) => setEditNameSecondary(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-cust-phone">{t("customers.phoneLabel")}</Label>
                  <Input
                    id="edit-cust-phone"
                    value={editPhone}
                    onChange={(event) => setEditPhone(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-cust-email">{t("common.emailOptional")}</Label>
                  <Input
                    id="edit-cust-email"
                    type="email"
                    value={editEmail}
                    onChange={(event) => setEditEmail(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-cust-limit">
                    {t("customers.creditLimitLabel", { currency })}
                  </Label>
                  <Input
                    id="edit-cust-limit"
                    value={editCreditLimit}
                    onChange={(event) => setEditCreditLimit(event.target.value)}
                    className="font-sans tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-cust-days">{t("customers.creditDaysLabel")}</Label>
                  <Input
                    id="edit-cust-days"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={3650}
                    value={editCreditDays}
                    onChange={(event) => setEditCreditDays(event.target.value)}
                    className="font-sans tabular-nums"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="edit-cust-address">{t("common.addressOptional")}</Label>
                  <Input
                    id="edit-cust-address"
                    value={editAddress}
                    onChange={(event) => setEditAddress(event.target.value)}
                  />
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Mobile Portal Access Modal */}
      <ModalDialog
        open={Boolean(portalTarget)}
        onClose={() => setPortalTarget(null)}
        testId="customer-portal-modal"
        title={
          portalTarget
            ? t("customers.portalModalTitleWithCode", { code: portalTarget.code })
            : t("customers.portalModalTitle")
        }
        description={t("customers.portalModalDesc")}
      >
        {portalTarget ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              savePortalMutation.mutate();
            }}
            className="space-y-3"
          >
            {feedbackError ? (
              <Alert variant="destructive">
                <AlertTitle>{t("customers.portalErrorTitle")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="portal-phone">{t("customers.portalPhoneLabel")}</Label>
              <Input
                id="portal-phone"
                autoFocus
                placeholder={t("customers.portalPhonePlaceholder")}
                value={portalPhone}
                onChange={(event) => setPortalPhone(event.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="portal-passcode">
                {portalTarget.portalAccount
                  ? t("customers.portalPasscodeEditLabel")
                  : t("customers.portalPasscodeNewLabel")}
              </Label>
              <Input
                id="portal-passcode"
                type="password"
                inputMode="numeric"
                placeholder={t("customers.portalPasscodePlaceholder")}
                value={portalPasscode}
                onChange={(event) => setPortalPasscode(event.target.value)}
                required={!portalTarget.portalAccount}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="portal-email">{t("customers.portalEmailLabel")}</Label>
              <Input
                id="portal-email"
                type="email"
                value={portalEmail}
                onChange={(event) => setPortalEmail(event.target.value)}
              />
            </div>

            {portalTarget.portalAccount ? (
              <label className="erp-type-body flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
                <Checkbox
                  checked={portalActive}
                  onChange={(event) => setPortalActive(event.target.checked)}
                />
                <span>{t("customers.portalActiveLabel")}</span>
              </label>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setPortalTarget(null)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={savePortalMutation.isPending}>
                {savePortalMutation.isPending
                  ? t("actions.saving")
                  : t("customers.savePortalButton")}
              </Button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      {/* Store Credits Inspection Modal */}
      <ModalDialog
        open={Boolean(creditCustomerId)}
        onClose={() => setCreditCustomerId(null)}
        testId="customer-credits-modal"
        title={t("customers.creditsModalTitle")}
        description={t("customers.creditsModalDesc")}
      >
        {creditsQuery.isLoading ? (
          <p className="erp-type-body text-[var(--text-secondary)]">
            {t("customers.loadingCredits")}
          </p>
        ) : creditsQuery.isError ? (
          <p className="erp-type-body text-[var(--status-danger-fg)]">
            {creditsQuery.error.message}
          </p>
        ) : (creditsQuery.data?.length ?? 0) === 0 ? (
          <EmptyState title={t("customers.noActiveCredits")} />
        ) : (
          <div className="space-y-2.5">
            {creditsQuery.data!.map((credit) => (
              <div
                key={credit.id}
                className="erp-surface-subtle erp-type-table-cell flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2"
              >
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    {localizeStatus(credit.sourceType)}
                  </p>
                  <p className="erp-type-caption">
                    {t("customers.creditIssuedDate", {
                      date: formatDisplayDate(credit.createdAt, locale),
                    })}
                  </p>
                </div>
                <div className="text-end font-sans tabular-nums">
                  <p className="font-semibold text-[var(--text-primary)]">
                    {t("customers.creditRemaining", {
                      amount: formatMoneyDisplay(credit.remainingAmount, currencyScale, currency),
                    })}
                  </p>
                  <p className="erp-type-caption">
                    {t("customers.creditOriginal", {
                      amount: formatMoneyDisplay(credit.originalAmount, currencyScale, currency),
                    })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex justify-end pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCreditCustomerId(null)}
          >
            {t("common.close")}
          </Button>
        </div>
      </ModalDialog>
    </div>
  );
}
