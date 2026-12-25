"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CreditCard, ReceiptText, Send, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { EmptyState, FormCardSkeleton, QueryErrorState, StatusBadge } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { computeQuotaPercent } from "@/features/platform/platform-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { queryKeys } from "@/lib/query-keys";
import { useToast } from "@/providers/toast-provider";

type TenantInvoiceDto = components["schemas"]["TenantBillingInvoiceDto"];
type PaymentMethodChoice = "KBZPAY" | "WAVEPAY" | "MMQR" | "BANK_TRANSFER" | "CASH" | "OTHER";

interface ShopBillingSectionProps {
  readonly tenantId: string | null;
  readonly canWriteSettings: boolean;
}

export function ShopBillingSection({ tenantId, canWriteSettings }: ShopBillingSectionProps) {
  const { t, locale } = useI18n();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [proofInvoice, setProofInvoice] = useState<TenantInvoiceDto | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodChoice>("KBZPAY");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [payerName, setPayerName] = useState("");
  const [payerPhone, setPayerPhone] = useState("");
  const [proofNote, setProofNote] = useState("");

  const billingQuery = useQuery({
    queryKey: queryKeys.tenantBilling(tenantId),
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings/billing");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("settings.billingLoadError")));
      }
      return data;
    },
  });

  const submitProofMutation = useMutation({
    mutationFn: async () => {
      if (!proofInvoice) return null;
      const { data, error } = await apiClient.POST(
        "/api/v1/settings/billing/invoices/{id}/payment-proof",
        {
          params: { path: { id: proofInvoice.id } },
          body: {
            paymentMethod,
            referenceNumber: referenceNumber.trim(),
            ...(payerName.trim() ? { payerName: payerName.trim() } : {}),
            ...(payerPhone.trim() ? { payerPhone: payerPhone.trim() } : {}),
            ...(proofNote.trim() ? { proofNote: proofNote.trim() } : {}),
          },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("settings.billingSubmitProofError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      if (updated) {
        pushToast({
          title: t("settings.billingSubmitProofSuccess", { invoiceNumber: updated.invoiceNumber }),
          variant: "success",
        });
      }
      setProofInvoice(null);
      setReferenceNumber("");
      setPayerName("");
      setPayerPhone("");
      setProofNote("");
      void queryClient.invalidateQueries({ queryKey: queryKeys.tenantBilling(tenantId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.shopProfile(tenantId) });
    },
    onError: (err) => {
      pushToast({
        title: err instanceof Error ? err.message : t("settings.billingSubmitProofError"),
        variant: "error",
      });
    },
  });

  function handleProofSubmit(e: FormEvent): void {
    e.preventDefault();
    submitProofMutation.mutate();
  }

  if (billingQuery.isLoading) {
    return <FormCardSkeleton rows={4} />;
  }

  if (billingQuery.isError || !billingQuery.data) {
    return (
      <Card id="settings-billing">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard
              className="size-4 shrink-0 text-[var(--accent-interactive)]"
              aria-hidden="true"
            />
            <span>{t("settings.billingCardTitle")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <QueryErrorState
            error={billingQuery.error}
            fallbackMessage={t("settings.billingLoadError")}
            onRetry={() => void billingQuery.refetch()}
          />
        </CardContent>
      </Card>
    );
  }

  const data = billingQuery.data;
  const sub = data.subscription;
  const totalSeatsUsed = data.usage.activeUsersCount + data.usage.pendingInvitationsCount;
  const userPct = computeQuotaPercent(totalSeatsUsed, data.usage.maxUsers ?? null);
  const branchPct = computeQuotaPercent(
    data.usage.activeBranchesCount,
    data.usage.maxBranches ?? null,
  );
  const instructions = data.paymentInstructions;
  const hasInstructions = Boolean(
    instructions.kbzPayPhone ||
    instructions.wavePayPhone ||
    instructions.bankAccountNumber ||
    instructions.supportPhone ||
    instructions.note,
  );

  return (
    <Card id="settings-billing" data-testid="settings-billing-section">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CreditCard
            className="size-4 shrink-0 text-[var(--accent-interactive)]"
            aria-hidden="true"
          />
          <span>{t("settings.billingCardTitle")}</span>
        </CardTitle>
        <CardDescription>{t("settings.billingCardDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {sub && (sub.warningLevel === "PAST_DUE" || sub.warningLevel === "EXPIRING_SOON") ? (
          <Alert variant={sub.warningLevel === "PAST_DUE" ? "destructive" : "warning"}>
            <AlertTitle>
              {sub.warningLevel === "PAST_DUE"
                ? t("shell.subscriptionBannerPastDueTitle")
                : t("shell.subscriptionBannerExpiringTitle")}
            </AlertTitle>
            <AlertDescription>
              {sub.warningLevel === "PAST_DUE"
                ? t("shell.subscriptionBannerPastDueBody", {
                    planName: sub.planName,
                    graceDays: String(sub.graceDaysRemaining ?? 0),
                  })
                : t("shell.subscriptionBannerExpiringBody", {
                    planName: sub.planName,
                    days: String(Math.max(0, sub.daysUntilExpiry ?? 0)),
                  })}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Active Plan Summary */}
          <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-3.5">
            <p className="erp-type-caption text-[var(--text-muted)]">
              {t("settings.billingCurrentPlanLabel")}
            </p>
            {sub ? (
              <div className="mt-1.5 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="erp-type-subsection-title font-semibold text-[var(--text-primary)]">
                    {sub.planName}
                  </span>
                  <StatusBadge status={sub.status} size="sm" />
                  <StatusBadge status={sub.billingCycle} size="sm" />
                </div>
                <p className="erp-type-body tabular-nums text-[var(--text-secondary)]">
                  {formatMoneyDisplay(sub.monthlyPrice, 0, "MMK")} / {t("settings.billingPerMonth")}
                </p>
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {sub.endsAt
                    ? t("settings.billingRenewsOn", { date: formatDisplayDate(sub.endsAt, locale) })
                    : t("settings.billingNoExpiryDate")}
                </p>
              </div>
            ) : (
              <p className="erp-type-body mt-1 text-[var(--text-secondary)]">
                {t("settings.billingNoActivePlan")}
              </p>
            )}
          </div>

          {/* Staff Seat Quota */}
          <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-3.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="erp-type-caption flex items-center gap-1.5 text-[var(--text-muted)]">
                <Users className="size-3.5 shrink-0" aria-hidden="true" />
                {t("settings.billingStaffQuotaLabel")}
              </span>
              <span className="erp-type-subsection-title tabular-nums font-semibold">
                {totalSeatsUsed} / {data.usage.maxUsers ?? "∞"}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
              <div
                className={`h-full rounded-full transition-all ${
                  (userPct ?? 0) >= 90
                    ? "bg-[var(--status-danger-fg)]"
                    : "bg-[var(--accent-interactive)]"
                }`}
                style={{ width: `${userPct ?? 0}%` }}
              />
            </div>
            <p className="erp-type-caption mt-2 text-[var(--text-muted)]">
              {t("settings.billingStaffQuotaDetail", {
                active: String(data.usage.activeUsersCount),
                pending: String(data.usage.pendingInvitationsCount),
              })}
            </p>
          </div>

          {/* Branch Quota */}
          <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-3.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="erp-type-caption flex items-center gap-1.5 text-[var(--text-muted)]">
                <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
                {t("settings.billingBranchQuotaLabel")}
              </span>
              <span className="erp-type-subsection-title tabular-nums font-semibold">
                {data.usage.activeBranchesCount} / {data.usage.maxBranches ?? "∞"}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
              <div
                className={`h-full rounded-full transition-all ${
                  (branchPct ?? 0) >= 90
                    ? "bg-[var(--status-danger-fg)]"
                    : "bg-[var(--accent-interactive)]"
                }`}
                style={{ width: `${branchPct ?? 0}%` }}
              />
            </div>
            <p className="erp-type-caption mt-2 text-[var(--text-muted)]">
              {t("settings.billingBranchQuotaDetail")}
            </p>
          </div>
        </div>

        {hasInstructions ? (
          <div className="erp-type-body rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            <p className="font-semibold text-[var(--text-primary)]">
              {t("settings.billingPaymentInstructionsTitle")}
            </p>
            <div className="erp-type-caption mt-1.5 grid grid-cols-1 gap-2 text-[var(--text-secondary)] sm:grid-cols-3">
              {instructions.kbzPayPhone ? (
                <div>
                  <span className="font-medium text-[var(--text-primary)]">KBZPay: </span>
                  <span className="font-mono">{instructions.kbzPayPhone}</span>
                  {instructions.kbzPayName ? ` (${instructions.kbzPayName})` : ""}
                </div>
              ) : null}
              {instructions.wavePayPhone ? (
                <div>
                  <span className="font-medium text-[var(--text-primary)]">WavePay: </span>
                  <span className="font-mono">{instructions.wavePayPhone}</span>
                  {instructions.wavePayName ? ` (${instructions.wavePayName})` : ""}
                </div>
              ) : null}
              {instructions.bankAccountNumber ? (
                <div>
                  <span className="font-medium text-[var(--text-primary)]">
                    {instructions.bankName ?? t("status.BANK_TRANSFER")}:{" "}
                  </span>
                  <span className="font-mono">{instructions.bankAccountNumber}</span>
                  {instructions.bankAccountName ? ` (${instructions.bankAccountName})` : ""}
                </div>
              ) : null}
            </div>
            {instructions.note ? (
              <p className="erp-type-caption mt-1.5 text-[var(--text-muted)]">
                {instructions.note}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-2">
          <h3
            id="shop-billing-invoices-heading"
            className="erp-type-subsection-title font-semibold"
          >
            {t("settings.billingInvoicesTitle")}
          </h3>

          {data.invoices.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="size-5" aria-hidden="true" />}
              title={t("settings.billingNoInvoicesTitle")}
              description={t("settings.billingNoInvoicesDesc")}
            />
          ) : (
            <ResponsiveTableWrapper headingId="shop-billing-invoices-heading" mode="stack" flush>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("settings.billingColInvoice")}</th>
                    <th>{t("settings.billingColPeriod")}</th>
                    <th>{t("settings.billingColDueDate")}</th>
                    <th>{t("settings.billingColAmount")}</th>
                    <th>{t("settings.billingColStatus")}</th>
                    <th className="text-right">{t("settings.billingColAction")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.invoices.map((inv) => {
                    const latestPay = inv.payments[0];
                    const canSubmit =
                      canWriteSettings && (inv.status === "OPEN" || inv.status === "OVERDUE");
                    return (
                      <tr key={inv.id} data-testid={`tenant-billing-invoice-${inv.invoiceNumber}`}>
                        <td data-label={t("settings.billingColInvoice")}>
                          <div className="erp-type-table-cell font-mono font-semibold">
                            {inv.invoiceNumber}
                          </div>
                          <div className="erp-type-caption text-[var(--text-muted)]">
                            {inv.planName} · {t(`status.${inv.billingCycle}` as never)}
                          </div>
                        </td>
                        <td
                          data-label={t("settings.billingColPeriod")}
                          className="erp-type-caption text-[var(--text-secondary)] tabular-nums"
                        >
                          {formatDisplayDate(inv.periodStart, locale)} —{" "}
                          {formatDisplayDate(inv.periodEnd, locale)}
                        </td>
                        <td
                          data-label={t("settings.billingColDueDate")}
                          className="erp-type-caption text-[var(--text-secondary)] tabular-nums"
                        >
                          {formatDisplayDate(inv.dueDate, locale)}
                        </td>
                        <td
                          data-label={t("settings.billingColAmount")}
                          className="tabular-nums font-semibold"
                        >
                          {formatMoneyDisplay(
                            inv.amount,
                            inv.currency === "MMK" ? 0 : 2,
                            inv.currency,
                          )}
                        </td>
                        <td data-label={t("settings.billingColStatus")}>
                          <div className="space-y-1">
                            <StatusBadge status={inv.status} size="sm" />
                            {latestPay?.status === "REJECTED" && latestPay.rejectionReason ? (
                              <p className="erp-type-caption text-[var(--status-danger-fg)]">
                                {t("settings.billingRejectedReasonPrefix", {
                                  reason: latestPay.rejectionReason,
                                })}
                              </p>
                            ) : latestPay?.status === "SUBMITTED" ? (
                              <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                                {latestPay.paymentMethod}: {latestPay.referenceNumber}
                              </p>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={t("settings.billingColAction")} className="text-right">
                          {canSubmit ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setProofInvoice(inv);
                                setReferenceNumber("");
                                setPayerName("");
                                setPayerPhone("");
                                setProofNote("");
                              }}
                              data-testid={`submit-proof-btn-${inv.invoiceNumber}`}
                            >
                              <Send className="size-3.5 shrink-0" aria-hidden="true" />
                              <span>{t("settings.billingSubmitProofBtn")}</span>
                            </Button>
                          ) : (
                            <span className="erp-type-caption text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </div>
      </CardContent>

      <ModalDialog
        open={Boolean(proofInvoice)}
        onClose={() => setProofInvoice(null)}
        title={t("settings.billingProofModalTitle")}
        description={
          proofInvoice
            ? t("settings.billingProofModalDesc", {
                invoiceNumber: proofInvoice.invoiceNumber,
                amount: formatMoneyDisplay(
                  proofInvoice.amount,
                  proofInvoice.currency === "MMK" ? 0 : 2,
                  proofInvoice.currency,
                ),
              })
            : undefined
        }
        testId="tenant-submit-proof-modal"
      >
        <form onSubmit={handleProofSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tenant-proof-method">{t("settings.billingMethodLabel")}</Label>
              <Select
                id="tenant-proof-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodChoice)}
              >
                <option value="KBZPAY">{t("status.KBZPAY")}</option>
                <option value="WAVEPAY">{t("status.WAVEPAY")}</option>
                <option value="MMQR">{t("status.MMQR")}</option>
                <option value="BANK_TRANSFER">{t("status.BANK_TRANSFER")}</option>
                <option value="CASH">{t("status.CASH")}</option>
                <option value="OTHER">{t("status.OTHER")}</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tenant-proof-ref">{t("settings.billingRefLabel")}</Label>
              <Input
                id="tenant-proof-ref"
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder={t("settings.billingRefPlaceholder")}
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tenant-proof-name">{t("settings.billingPayerNameLabel")}</Label>
              <Input
                id="tenant-proof-name"
                type="text"
                maxLength={160}
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tenant-proof-phone">{t("settings.billingPayerPhoneLabel")}</Label>
              <Input
                id="tenant-proof-phone"
                type="text"
                maxLength={32}
                value={payerPhone}
                onChange={(e) => setPayerPhone(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tenant-proof-note">{t("settings.billingProofNoteLabel")}</Label>
            <Input
              id="tenant-proof-note"
              type="text"
              maxLength={500}
              value={proofNote}
              onChange={(e) => setProofNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setProofInvoice(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={submitProofMutation.isPending}
              data-testid="confirm-submit-proof-btn"
            >
              {submitProofMutation.isPending
                ? t("actions.saving")
                : t("settings.billingSubmitProofBtn")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </Card>
  );
}
