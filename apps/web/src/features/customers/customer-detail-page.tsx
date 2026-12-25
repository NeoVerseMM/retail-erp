"use client";

import { compareDecimal, toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@retail-erp/api-client";
import { CreditCard, FileText, Pencil, Smartphone, Wallet } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  MetricStrip,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CustomerItem = components["schemas"]["CustomerItemDto"];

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

export function CustomerDetailPage({ customerId }: { readonly customerId: string }) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("customers.read");
  const canWrite = hasPermission("customers.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const listReturnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/customers");
  const rawReturnTo = listReturnTo === "/admin/customers" ? null : listReturnTo;
  const editHref = appendReturnTo(`/admin/customers/${customerId}/edit`, rawReturnTo);
  const statementHref = appendReturnTo(`/admin/customers/${customerId}/statement`, rawReturnTo);

  const [creditsModalOpen, setCreditsModalOpen] = useState(false);
  const [portalModalOpen, setPortalModalOpen] = useState(false);
  const [portalPhone, setPortalPhone] = useState("");
  const [portalEmail, setPortalEmail] = useState("");
  const [portalPasscode, setPortalPasscode] = useState("");
  const [portalActive, setPortalActive] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [portalError, setPortalError] = useState<string | null>(null);

  const customerQuery = useQuery({
    queryKey: ["customer-detail", customerId],
    enabled: canRead,
    retry: false,
    queryFn: async (): Promise<CustomerItem | null> => {
      const { data, error, response } = await apiClient.GET("/api/v1/customers/{id}", {
        params: { path: { id: customerId } },
      });
      if (response.status === 404) {
        return null;
      }
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadCustomers")));
      }
      return data;
    },
  });

  const creditsQuery = useQuery({
    queryKey: ["customer-credits", customerId],
    enabled: creditsModalOpen && canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers/{id}/credits", {
        params: { path: { id: customerId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("customers.loadCreditsError")));
      }
      return data;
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
      setActionError(null);
      const message = t(
        updated.isActive ? "customers.markedActiveToast" : "customers.markedArchivedToast",
        { code: updated.code },
      );
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customer-detail", updated.id] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : t("customers.updateError"));
    },
  });

  const savePortalMutation = useMutation({
    mutationFn: async (customer: CustomerItem) => {
      if (!customer.portalAccount) {
        const { data, error } = await apiClient.POST("/api/v1/customers/{id}/portal-access", {
          params: { path: { id: customer.id } },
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
        params: { path: { id: customer.id } },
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
    onSuccess: (account, customer) => {
      setPortalModalOpen(false);
      setPortalPasscode("");
      setPortalError(null);
      const message = t("customers.savedPortalToast", {
        code: customer.code,
        phone: account.phone,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customer-detail", customer.id] });
    },
    onError: (err) => {
      setPortalError(err instanceof Error ? err.message : t("customers.portalSaveFailed"));
    },
  });

  function openPortalDialog(customer: CustomerItem): void {
    setPortalPhone(customer.portalAccount?.phone ?? customer.phone ?? "");
    setPortalEmail(customer.portalAccount?.email ?? customer.email ?? "");
    setPortalActive(customer.portalAccount?.isActive ?? true);
    setPortalPasscode("");
    setPortalError(null);
    setPortalModalOpen(true);
  }

  if (!canRead) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("detailNav.customerDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: t("detailNav.customerDetails") },
          ]}
        />
        <PermissionDeniedAlert
          permission="customers.read"
          title={t("detailNav.unauthorizedTitle")}
        />
      </div>
    );
  }

  if (customerQuery.isLoading) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("detailNav.customerDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: t("detailNav.customerDetails") },
          ]}
        />
        <TableSkeleton rows={6} columns={3} label={t("detailNav.loadingRecord")} />
      </div>
    );
  }

  if (customerQuery.isError) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("detailNav.customerDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: t("detailNav.customerDetails") },
          ]}
        />
        <Alert variant="destructive">
          <AlertTitle>{t("customers.actionErrorTitle")}</AlertTitle>
          <AlertDescription>{customerQuery.error.message}</AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => customerQuery.refetch()}>
            {t("actions.retry")}
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const customer = customerQuery.data;
  if (!customer) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("detailNav.notFoundTitle")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: t("detailNav.notFoundTitle") },
          ]}
        />
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm">
              <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const custLabel = formatBilingualName(customer.name, customer.nameSecondary);
  const utilPct = computeCreditUtilization(customer.outstandingArBalance, customer.creditLimit);
  const hasAr = (() => {
    try {
      return compareDecimal(customer.outstandingArBalance, "0") > 0;
    } catch {
      return false;
    }
  })();

  return (
    <div className="space-y-3" data-testid="customer-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.crm")}
        title={custLabel.primary}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              {customer.code}
            </span>
            {custLabel.secondary ? (
              <span className="font-myanmar">{custLabel.secondary}</span>
            ) : null}
            {customer.isWalkIn ? (
              <span className="erp-surface-subtle erp-type-label rounded-[var(--radius-pill)] px-1.5 py-0.5 font-medium">
                {t("common.walkInBadge")}
              </span>
            ) : null}
          </span>
        }
        badge={<StatusBadge size="md" status={customer.isActive ? "ACTIVE" : "ARCHIVED"} />}
        backHref={listReturnTo}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[
          { label: t("nav.customers"), href: listReturnTo },
          { label: custLabel.primary },
        ]}
        actions={
          !customer.isWalkIn ? (
            <>
              {canWrite ? (
                <Button asChild size="sm" data-testid="customer-detail-edit-button">
                  <Link href={editHref} className="gap-1.5">
                    <Pencil className="size-3.5" aria-hidden="true" />
                    <span>{t("actions.edit")}</span>
                  </Link>
                </Button>
              ) : null}
              <Button
                asChild
                size="sm"
                variant="outline"
                data-testid="customer-detail-statement-button"
              >
                <Link href={statementHref} className="gap-1.5">
                  <FileText className="size-3.5" aria-hidden="true" />
                  <span>{t("detailNav.viewStatement")}</span>
                </Link>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="customer-detail-credits-button"
                onClick={() => setCreditsModalOpen(true)}
                className="gap-1.5"
              >
                <Wallet className="size-3.5" aria-hidden="true" />
                <span>{t("customers.creditsAction")}</span>
              </Button>
              {canWrite ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="customer-detail-portal-button"
                  onClick={() => openPortalDialog(customer)}
                  className="gap-1.5"
                >
                  <Smartphone className="size-3.5" aria-hidden="true" />
                  <span>
                    {customer.portalAccount
                      ? t("customers.managePortal")
                      : t("customers.enablePortal")}
                  </span>
                </Button>
              ) : null}
              {canWrite ? (
                <Button
                  type="button"
                  size="sm"
                  variant={customer.isActive ? "destructive" : "outline"}
                  disabled={toggleArchiveMutation.isPending}
                  onClick={() => toggleArchiveMutation.mutate(customer)}
                >
                  {customer.isActive ? t("actions.archive") : t("customers.restoreAction")}
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("customers.actionErrorTitle")}</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={t("customers.metricStripAria")}
        items={[
          {
            id: "cust-detail-open-ar",
            label: t("table.openAr"),
            value: formatMoneyDisplay(customer.outstandingArBalance, currencyScale, currency),
            detail:
              utilPct !== null
                ? t("customers.utilizedPct", { pct: utilPct })
                : customer.creditDays > 0
                  ? t("common.netDays", { days: customer.creditDays })
                  : t("customers.cashImmediate"),
            tone: hasAr ? "warning" : "neutral",
            icon: <CreditCard className="size-4" />,
          },
          {
            id: "cust-detail-store-credit",
            label: t("table.storeCredit"),
            value: formatMoneyDisplay(customer.availableCreditBalance, currencyScale, currency),
            detail: t("customers.metricStoreCreditDetail"),
            tone: "accent",
            icon: <Wallet className="size-4" />,
          },
          {
            id: "cust-detail-credit-limit",
            label: t("customers.colCreditLimit"),
            value: customer.creditLimit
              ? formatMoneyDisplay(customer.creditLimit, currencyScale, currency)
              : t("customers.unrestricted"),
            detail:
              customer.creditDays > 0
                ? t("common.netDays", { days: customer.creditDays })
                : t("customers.cashImmediate"),
            icon: <FileText className="size-4" />,
          },
          {
            id: "cust-detail-portal",
            label: t("customers.colMobilePortal"),
            value: customer.isWalkIn
              ? t("customers.notApplicable")
              : customer.portalAccount
                ? customer.portalAccount.phone
                : t("customers.notEnabled"),
            detail: customer.portalAccount?.email ?? undefined,
            tone: customer.portalAccount?.isActive ? "success" : "neutral",
            icon: <Smartphone className="size-4" />,
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
            <CardTitle>{t("detailNav.overview")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-3">
            <DetailSummaryGrid>
              <DetailField label={t("table.code")} value={customer.code} mono />
              <DetailField
                label={t("table.status")}
                value={<StatusBadge status={customer.isActive ? "ACTIVE" : "ARCHIVED"} />}
              />
              <DetailField label={t("table.name")} value={customer.name} />
              <DetailField
                label={t("common.secondaryNameLabel")}
                value={
                  customer.nameSecondary ? (
                    <span className="font-myanmar">{customer.nameSecondary}</span>
                  ) : (
                    "—"
                  )
                }
              />
              <DetailField label={t("table.phone")} value={customer.phone ?? "—"} mono />
              <DetailField label={t("table.email")} value={customer.email ?? "—"} />
              <DetailField
                label={t("customers.colCreditLimit")}
                value={
                  customer.creditLimit
                    ? formatMoneyDisplay(customer.creditLimit, currencyScale, currency)
                    : t("customers.unrestricted")
                }
              />
              <DetailField
                label={t("table.terms")}
                value={
                  customer.creditDays > 0
                    ? t("common.netDays", { days: customer.creditDays })
                    : t("customers.cashImmediate")
                }
              />
              <DetailField
                label={t("common.addressOptional")}
                value={customer.address ?? "—"}
                fullWidth
              />
            </DetailSummaryGrid>

            {utilPct !== null ? (
              <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] px-3 py-2">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <span className="erp-type-label text-[var(--text-muted)]">
                    {t("customers.colCreditLimit")}
                  </span>
                  <span className="erp-type-caption font-semibold tabular-nums">
                    {t("customers.utilizedPct", { pct: utilPct })}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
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
              </div>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-3 lg:col-span-5">
          <Card>
            <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
              <CardTitle>{t("customers.colMobilePortal")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-3">
              <DetailSummaryGrid>
                <DetailField
                  label={t("table.status")}
                  value={
                    customer.isWalkIn ? (
                      t("customers.notApplicable")
                    ) : customer.portalAccount ? (
                      <StatusBadge
                        status={customer.portalAccount.isActive ? "ACTIVE" : "SUSPENDED"}
                      />
                    ) : (
                      t("customers.notEnabled")
                    )
                  }
                />
                <DetailField
                  label={t("table.phone")}
                  value={customer.portalAccount?.phone ?? "—"}
                  mono
                />
                {customer.portalAccount?.email ? (
                  <DetailField
                    label={t("table.email")}
                    value={customer.portalAccount.email}
                    fullWidth
                  />
                ) : null}
              </DetailSummaryGrid>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
              <CardTitle>{t("detailNav.metadata")}</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <DetailSummaryGrid>
                <DetailField label={t("detailNav.recordId")} value={customer.id} mono fullWidth />
                <DetailField
                  label={t("detailNav.createdAt")}
                  value={formatDisplayDateTime(customer.createdAt, locale)}
                />
                <DetailField
                  label={t("detailNav.updatedAt")}
                  value={formatDisplayDateTime(customer.updatedAt, locale)}
                />
                {customer.archivedAt ? (
                  <DetailField
                    label={t("detailNav.archivedAt")}
                    value={formatDisplayDateTime(customer.archivedAt, locale)}
                    fullWidth
                  />
                ) : null}
              </DetailSummaryGrid>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Store Credits Inspection Modal */}
      <ModalDialog
        open={creditsModalOpen}
        onClose={() => setCreditsModalOpen(false)}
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
                className="erp-surface-subtle erp-type-table-cell flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-2"
              >
                <div className="min-w-0 space-y-1">
                  <StatusBadge status={credit.sourceType} />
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
            onClick={() => setCreditsModalOpen(false)}
          >
            {t("common.close")}
          </Button>
        </div>
      </ModalDialog>

      {/* Mobile Portal Access Modal */}
      <ModalDialog
        open={portalModalOpen}
        onClose={() => setPortalModalOpen(false)}
        testId="customer-portal-modal"
        title={t("customers.portalModalTitleWithCode", { code: customer.code })}
        description={t("customers.portalModalDesc")}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            savePortalMutation.mutate(customer);
          }}
          className="space-y-3"
        >
          {portalError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("customers.portalErrorTitle")}</AlertTitle>
              <AlertDescription>{portalError}</AlertDescription>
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
              {customer.portalAccount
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
              required={!customer.portalAccount}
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

          {customer.portalAccount ? (
            <label className="erp-type-body flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
              <Checkbox
                checked={portalActive}
                onChange={(event) => setPortalActive(event.target.checked)}
              />
              <span>{t("customers.portalActiveLabel")}</span>
            </label>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setPortalModalOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={savePortalMutation.isPending}>
              {savePortalMutation.isPending ? t("actions.saving") : t("customers.savePortalButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
