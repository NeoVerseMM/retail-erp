"use client";

import type { components } from "@retail-erp/api-client";
import {
  compareDecimal,
  subtractMoney,
  sumMoney,
} from "@retail-erp/shared-utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { EmptyState, StatusBadge } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { formatMoneyDisplay } from "@/lib/money";
import { previewOldestFirstAllocations } from "./credit-helpers";

type SupplierItemDto = components["schemas"]["SupplierItemDto"];
type BranchItemDto = components["schemas"]["BranchItemDto"];
type SupplierPaymentDto = components["schemas"]["SupplierPaymentDto"];
type SupplierPaymentMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "OTHER";

interface SupplierPaymentDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly suppliers: readonly SupplierItemDto[];
  readonly branches: readonly BranchItemDto[];
  readonly defaultSupplierId?: string | null;
  readonly defaultBranchId?: string | null;
  readonly currency: string;
  readonly currencyScale: number;
  readonly onRecorded: (payment: SupplierPaymentDto) => void;
  readonly onOpenSupplierPurchases?: (supplierCode: string) => void;
}

export function SupplierPaymentDrawer({
  open,
  onClose,
  suppliers,
  branches,
  defaultSupplierId,
  defaultBranchId,
  currency,
  currencyScale,
  onRecorded,
  onOpenSupplierPurchases,
}: SupplierPaymentDrawerProps) {
  const { t, locale, localizeStatus } = useI18n();
  const m = t.modules.purchases;

  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<SupplierPaymentMethod>("CASH");
  const [totalAmount, setTotalAmount] = useState("");
  const [paidAt, setPaidAt] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [autoAllocate, setAutoAllocate] = useState(true);
  const [allocByInvoice, setAllocByInvoice] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  function handleCloseDrawer(): void {
    setSupplierId("");
    setBranchId("");
    setAllocByInvoice({});
    setFormError(null);
    onClose();
  }

  const effectiveSupplierId = supplierId || defaultSupplierId || suppliers[0]?.id || "";
  const effectiveBranchId = branchId || defaultBranchId || branches[0]?.id || "";
  const selectedSupplier = useMemo(
    () => suppliers.find((sup) => sup.id === effectiveSupplierId) ?? null,
    [suppliers, effectiveSupplierId],
  );
  const selectedSupplierHasUnbilledPoBalance = Boolean(
    selectedSupplier &&
    (() => {
      try {
        return compareDecimal(selectedSupplier.outstandingApBalance, "0") > 0;
      } catch {
        return false;
      }
    })(),
  );

  const openInvoicesQuery = useQuery({
    queryKey: ["supplier-open-invoices", effectiveSupplierId, effectiveBranchId],
    enabled: open && Boolean(effectiveSupplierId),
    queryFn: async () => {
      const [openRes, partialRes] = await Promise.all([
        apiClient.GET("/api/v1/supplier-invoices", {
          params: {
            query: {
              supplierId: effectiveSupplierId,
              ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
              status: "OPEN",
              page: 1,
              limit: 100,
              sortOrder: "asc",
            },
          },
        }),
        apiClient.GET("/api/v1/supplier-invoices", {
          params: {
            query: {
              supplierId: effectiveSupplierId,
              ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
              status: "PARTIALLY_PAID",
              page: 1,
              limit: 100,
              sortOrder: "asc",
            },
          },
        }),
      ]);

      if (openRes.error || partialRes.error) {
        throw new Error(
          extractApiErrorMessage(openRes.error ?? partialRes.error, m.errors.loadOpenInvoices),
        );
      }

      return [...(openRes.data?.data ?? []), ...(partialRes.data?.data ?? [])].sort((a, b) => {
        const aDue = a.dueDate ?? "9999-12-31";
        const bDue = b.dueDate ?? "9999-12-31";
        const dueCmp = aDue.localeCompare(bDue);
        return dueCmp !== 0 ? dueCmp : a.invoiceDate.localeCompare(b.invoiceDate);
      });
    },
  });

  const openInvoices = useMemo(() => openInvoicesQuery.data ?? [], [openInvoicesQuery.data]);

  const autoPreview = useMemo(() => {
    if (!autoAllocate) {
      return { allocations: [], unallocatedAmount: "0.00" };
    }
    return previewOldestFirstAllocations(
      totalAmount,
      openInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        dueDate: inv.dueDate ?? null,
        issuedAt: inv.invoiceDate,
        outstandingAmount: inv.outstandingAmount,
      })),
      currencyScale,
    );
  }, [autoAllocate, totalAmount, openInvoices, currencyScale]);

  const autoPreviewByInvoice = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of autoPreview.allocations) {
      map[item.id] = item.amount;
    }
    return map;
  }, [autoPreview]);

  const manualRemaining = useMemo(() => {
    const trimmed = totalAmount.trim();
    if (!trimmed || autoAllocate) {
      return null;
    }
    try {
      const allocated = sumMoney(
        Object.values(allocByInvoice).filter((val) => val.trim().length > 0),
        currencyScale,
      );
      return subtractMoney(trimmed, allocated, currencyScale);
    } catch {
      return null;
    }
  }, [totalAmount, autoAllocate, allocByInvoice, currencyScale]);

  const totalOpenOutstanding = useMemo(
    () =>
      sumMoney(
        openInvoices.map((inv) => inv.outstandingAmount),
        currencyScale,
      ),
    [openInvoices, currencyScale],
  );

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveSupplierId || !totalAmount.trim()) {
        throw new Error(m.errors.paymentRequiredFields);
      }

      const explicitAllocations = Object.entries(allocByInvoice)
        .filter(([, value]) => {
          const trimmed = value.trim();
          if (!trimmed) {
            return false;
          }
          try {
            return compareDecimal(trimmed, "0") > 0;
          } catch {
            return false;
          }
        })
        .map(([supplierInvoiceId, amount]) => ({
          supplierInvoiceId,
          amount: amount.trim(),
        }));

      if (!autoAllocate && explicitAllocations.length === 0) {
        throw new Error(m.errors.paymentAllocationRequired);
      }

      const body = {
        branchId: effectiveBranchId,
        supplierId: effectiveSupplierId,
        paymentMethod,
        totalAmount: totalAmount.trim(),
        ...(paidAt ? { paidAt: new Date(`${paidAt}T12:00:00.000Z`).toISOString() } : {}),
        referenceNo: referenceNo.trim() || null,
        notes: notes.trim() || null,
        autoAllocate,
        ...(!autoAllocate ? { allocations: explicitAllocations } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/supplier-payments", {
        params: {
          header: { "Idempotency-Key": idempotency.getKey("supplier-payment", body) },
        },
        body,
      });

      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, m.errors.recordSupplierPayment));
      }
      return data;
    },
    onSuccess: (recorded) => {
      idempotency.clear("supplier-payment");
      setFormError(null);
      setTotalAmount("");
      setPaidAt("");
      setReferenceNo("");
      setNotes("");
      setAllocByInvoice({});
      onRecorded(recorded);
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : m.errors.recordSupplierPayment);
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    submitMutation.mutate();
  }

  return (
    <SlideOverDrawer
      open={open}
      onClose={handleCloseDrawer}
      title={m.paymentDrawerTitle}
      description={m.paymentDrawerDesc}
      testId="supplier-payment-drawer"
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={handleCloseDrawer}>
            {t.common.cancel}
          </Button>
          <Button
            type="submit"
            form="supplier-payment-form"
            disabled={submitMutation.isPending || openInvoices.length === 0}
          >
            {submitMutation.isPending ? m.recordingButton : m.recordSupplierPaymentButton}
          </Button>
        </div>
      }
    >
      <form id="supplier-payment-form" onSubmit={handleSubmit} className="space-y-4">
        {formError ? (
          <Alert variant="destructive">
            <AlertTitle>{m.paymentValidationErrorTitle}</AlertTitle>
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="spay-branch">{m.paymentBranchLabel}</Label>
            <Select
              id="spay-branch"
              value={effectiveBranchId}
              onChange={(event) => {
                setBranchId(event.target.value);
                setAllocByInvoice({});
              }}
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} — {branch.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="spay-supplier">{t.table.supplier}</Label>
            <Select
              id="spay-supplier"
              value={effectiveSupplierId}
              onChange={(event) => {
                setSupplierId(event.target.value);
                setAllocByInvoice({});
              }}
            >
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {formatMessage(m.supplierOptionWithBalance, {
                    code: sup.code,
                    name: sup.name,
                    balance: formatMoneyDisplay(sup.outstandingApBalance, currencyScale, currency),
                    days: sup.paymentTermsDays,
                  })}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="spay-method">{m.paymentMethodLabel}</Label>
            <Select
              id="spay-method"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as SupplierPaymentMethod)}
            >
              <option value="CASH">{localizeStatus("CASH")}</option>
              <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
              <option value="KPAY">{localizeStatus("KPAY")}</option>
              <option value="MMQR">{localizeStatus("MMQR")}</option>
              <option value="CARD">{localizeStatus("CARD")}</option>
              <option value="OTHER">{localizeStatus("OTHER")}</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="spay-amount">
                {formatMessage(m.totalPaymentLabel, { currency })}
              </Label>
              {compareDecimal(totalOpenOutstanding, "0") > 0 ? (
                <button
                  type="button"
                  onClick={() => setTotalAmount(totalOpenOutstanding)}
                  className="text-[11px] font-semibold text-[var(--accent-interactive)] hover:underline"
                >
                  {formatMessage(m.fillAllOpenButton, {
                    amount: formatMoneyDisplay(totalOpenOutstanding, currencyScale, currency),
                  })}
                </button>
              ) : null}
            </div>
            <Input
              id="spay-amount"
              inputMode="decimal"
              placeholder="100000"
              value={totalAmount}
              onChange={(event) => setTotalAmount(event.target.value)}
              className="font-mono tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="spay-date">{m.paidDateOptionalLabel}</Label>
            <Input
              id="spay-date"
              type="date"
              value={paidAt}
              onChange={(event) => setPaidAt(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="spay-ref">{m.referenceSlipOptionalLabel}</Label>
            <Input
              id="spay-ref"
              placeholder="KBZ-TX-99412"
              value={referenceNo}
              onChange={(event) => setReferenceNo(event.target.value)}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="spay-notes">{m.notesOptionalLabel}</Label>
            <Input
              id="spay-notes"
              placeholder={m.notesPlaceholder}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </div>

        <div className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <Checkbox
                checked={autoAllocate}
                onChange={(event) => setAutoAllocate(event.target.checked)}
              />
              <span>{m.autoAllocateLabel}</span>
            </label>
            {autoAllocate &&
            totalAmount.trim() &&
            compareDecimal(autoPreview.unallocatedAmount, "0") > 0 ? (
              <span className="font-mono text-[11px] font-semibold text-[var(--status-warning-fg)] tabular-nums">
                {formatMessage(m.excessOverOpenBills, {
                  amount: formatMoneyDisplay(
                    autoPreview.unallocatedAmount,
                    currencyScale,
                    currency,
                  ),
                })}
              </span>
            ) : null}
            {!autoAllocate && manualRemaining !== null ? (
              <span className="font-mono text-[11px] text-[var(--accent-interactive)] tabular-nums">
                {formatMessage(m.remainingToAllocate, {
                  amount: formatMoneyDisplay(manualRemaining, currencyScale, currency),
                })}
              </span>
            ) : null}
          </div>

          {openInvoicesQuery.isLoading ? (
            <p className="text-xs text-[var(--text-secondary)]">{m.loadingOpenInvoices}</p>
          ) : openInvoicesQuery.isError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{m.unableToLoadOpenInvoicesTitle}</AlertTitle>
              <AlertDescription>{openInvoicesQuery.error.message}</AlertDescription>
            </Alert>
          ) : openInvoices.length === 0 ? (
            selectedSupplier && selectedSupplierHasUnbilledPoBalance ? (
              <Alert>
                <AlertTitle>
                  {formatMessage(m.unbilledPoBalanceTitle, {
                    amount: formatMoneyDisplay(
                      selectedSupplier.outstandingApBalance,
                      currencyScale,
                      currency,
                    ),
                  })}
                </AlertTitle>
                <AlertDescription className="space-y-2.5">
                  <p>{m.unbilledPoBalanceDesc}</p>
                  {onOpenSupplierPurchases ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const code = selectedSupplier.code;
                        handleCloseDrawer();
                        onOpenSupplierPurchases(code);
                      }}
                      data-testid="spay-open-supplier-pos-btn"
                    >
                      {formatMessage(m.openSupplierPosAction, { code: selectedSupplier.code })}
                    </Button>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : (
              <EmptyState title={m.noOpenInvoicesTitle} description={m.noOpenInvoicesDesc} />
            )
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pe-0.5">
              {openInvoices.map((inv) => {
                const previewAmt = autoPreviewByInvoice[inv.id];
                return (
                  <div
                    key={inv.id}
                    className="grid items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs sm:grid-cols-12"
                  >
                    <div className="min-w-0 sm:col-span-7">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {inv.invoiceNumber}
                        </span>
                        {inv.supplierReferenceNo ? (
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            ({inv.supplierReferenceNo})
                          </span>
                        ) : null}
                        <StatusBadge status={inv.status} label={localizeStatus(inv.status)} />
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                        {formatMessage(m.invoiceRowMeta, {
                          purchaseNumber: inv.purchaseNumber,
                          dueDate: inv.dueDate ? formatDisplayDate(inv.dueDate, locale) : "—",
                          amount: formatMoneyDisplay(
                            inv.outstandingAmount,
                            currencyScale,
                            currency,
                          ),
                        })}
                      </p>
                    </div>
                    <div className="sm:col-span-5">
                      {autoAllocate ? (
                        <div className="text-end font-mono text-xs font-semibold tabular-nums">
                          {previewAmt ? (
                            <span className="text-[var(--status-success-fg)]">
                              {formatMessage(m.willAllocateAmount, {
                                amount: formatMoneyDisplay(previewAmt, currencyScale, currency),
                              })}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Input
                            aria-label={formatMessage(m.allocateToInvoiceAriaLabel, {
                              invoiceNumber: inv.invoiceNumber,
                            })}
                            inputMode="decimal"
                            placeholder="0"
                            value={allocByInvoice[inv.id] ?? ""}
                            onChange={(event) =>
                              setAllocByInvoice((prev) => ({
                                ...prev,
                                [inv.id]: event.target.value,
                              }))
                            }
                            className="h-8 font-mono tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setAllocByInvoice((prev) => ({
                                ...prev,
                                [inv.id]: inv.outstandingAmount,
                              }));
                              if (!totalAmount.trim()) {
                                setTotalAmount(inv.outstandingAmount);
                              }
                            }}
                            className="shrink-0 text-[11px] font-semibold text-[var(--accent-interactive)] hover:underline"
                          >
                            {m.fillInvoiceButton}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </form>
    </SlideOverDrawer>
  );
}
