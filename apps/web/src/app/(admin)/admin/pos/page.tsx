"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { ReceiptPrintDialog } from "@/components/receipt-print-dialog";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type CalculatePreview = components["schemas"]["CalculateSalesCartResponseDto"];
type PayMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "CREDIT_NOTE" | "LOYALTY" | "OTHER";

interface PosCartRow {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly actualUnitPrice: string;
}

interface TenderRow {
  readonly key: string;
  readonly paymentMethod: PayMethod;
  readonly amount: string;
  readonly referenceNo: string;
}

export default function AdminPosPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const canCreateSale = hasPermission("sales.create");
  const canWritePayment = hasPermission("payments.write");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [activeSaleId, setActiveSaleId] = useState<string | null>(null);
  const [cartLines, setCartLines] = useState<PosCartRow[]>([
    { key: "pos-line-1", productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
  ]);
  const [discountType, setDiscountType] = useState<"" | "FIXED" | "PERCENTAGE">("");
  const [discountValue, setDiscountValue] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [saleNotes, setSaleNotes] = useState("");
  const [tenders, setTenders] = useState<TenderRow[]>([
    { key: "tender-1", paymentMethod: "CASH", amount: "", referenceNo: "" },
  ]);

  const [preview, setPreview] = useState<CalculatePreview | null>(null);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [approverEmail, setApproverEmail] = useState("");
  const [approverPassword, setApproverPassword] = useState("");
  const [overrideToken, setOverrideToken] = useState<string | null>(null);
  const [overrideHash, setOverrideHash] = useState<string | null>(null);
  const [overrideApprovedBy, setOverrideApprovedBy] = useState<string | null>(null);

  const [printReceiptId, setPrintReceiptId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const nextRowKeyRef = useRef(2);

  function createNextKey(prefix: string): string {
    nextRowKeyRef.current += 1;
    return `${prefix}-${nextRowKeyRef.current}`;
  }

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canCreateSale && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
      }
      return data.data;
    },
  });

  const customersQuery = useQuery({
    queryKey: ["customers-pos-options"],
    enabled: canCreateSale && canReadCustomers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: {
          query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customers."));
      }
      return data.data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["products-pos-options"],
    enabled: canCreateSale && canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load products."));
      }
      return data.data;
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units"],
    enabled: canCreateSale && canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load units."));
      }
      return data;
    },
  });

  const parkedSalesQuery = useQuery({
    queryKey: ["parked-sales"],
    enabled: canCreateSale,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/sales", {
        params: { query: { page: 1, limit: 20, sortOrder: "desc", status: "DRAFT" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load parked sales."));
      }
      return data.data;
    },
  });

  const branches = branchesQuery.data ?? [];
  const customers = customersQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const units = unitsQuery.data ?? [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const unitMap = new Map(units.map((u) => [u.id, u]));

  const defaultBranchId =
    session?.branchId ?? branches.find((b) => b.isDefault)?.id ?? branches[0]?.id ?? "";
  const effectiveBranchId = branchId || defaultBranchId;

  const walkInCustomer = customers.find((c) => c.isWalkIn);
  const effectiveCustomerId = customerId || walkInCustomer?.id || customers[0]?.id || "";
  const selectedCustomer = customers.find((c) => c.id === effectiveCustomerId);

  const posLoyaltyQuery = useQuery({
    queryKey: ["loyalty-account", effectiveCustomerId],
    enabled:
      canCreateSale &&
      canReadCustomers &&
      Boolean(effectiveCustomerId) &&
      !selectedCustomer?.isWalkIn,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/loyalty/accounts/{customerId}", {
        params: { path: { customerId: effectiveCustomerId }, query: { page: 1, limit: 5 } },
      });
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const normalizedLines = cartLines
    .map((line) => {
      const pid = line.productId || products[0]?.id || "";
      const prod = productMap.get(pid);
      const uid = line.unitId || prod?.baseUnitId || "";
      if (!pid || !line.quantity.trim()) {
        return null;
      }
      return {
        productId: pid,
        ...(uid ? { unitId: uid } : {}),
        quantity: line.quantity.trim(),
        ...(line.actualUnitPrice.trim() ? { actualUnitPrice: line.actualUnitPrice.trim() } : {}),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const normalizedDiscount =
    discountType && discountValue.trim()
      ? {
          discountType,
          discountValue: discountValue.trim(),
          ...(discountReason.trim() ? { reason: discountReason.trim() } : {}),
        }
      : null;

  const calculateMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Branch, customer, and at least one product line are required.");
      }
      const { data, error } = await apiClient.POST("/api/v1/sales/calculate", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          saleId: activeSaleId,
          invoiceDiscount: normalizedDiscount,
          items: normalizedLines,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to calculate cart preview."));
      }
      return data;
    },
    onSuccess: (data) => {
      setPreview(data);
      if (overrideHash && data.cartPayloadHash !== overrideHash) {
        setOverrideToken(null);
        setOverrideHash(null);
        setOverrideApprovedBy(null);
      }
      setFeedbackError(null);
      if (tenders.length === 1 && !tenders[0]!.amount.trim() && data.customerIsWalkIn) {
        setTenders([{ ...tenders[0]!, amount: data.grandTotal }]);
      }
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : "Unable to calculate preview.");
    },
  });

  const overrideMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Complete cart lines before requesting override.");
      }
      const { data, error } = await apiClient.POST("/api/v1/sales/discount-overrides", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          saleId: activeSaleId,
          invoiceDiscount: normalizedDiscount,
          items: normalizedLines,
          reason: overrideReason.trim(),
          ...(approverEmail.trim() ? { approverEmail: approverEmail.trim() } : {}),
          ...(approverPassword ? { approverPassword } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to authorize discount override."));
      }
      return data;
    },
    onSuccess: (data) => {
      setOverrideToken(data.overrideToken);
      setOverrideHash(data.cartPayloadHash);
      setOverrideApprovedBy(data.approvedByName);
      setOverrideModalOpen(false);
      setApproverPassword("");
      setFeedbackError(null);
      setFeedbackSuccess(
        `Discount override (${data.effectiveDiscountPercent}%) authorized by ${data.approvedByName}.`,
      );
    },
    onError: (err) => {
      setApproverPassword("");
      setFeedbackError(err instanceof Error ? err.message : "Discount override failed.");
    },
  });

  const parkSaleMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Branch, customer, and cart items are required to park a sale.");
      }
      if (activeSaleId) {
        const { data, error } = await apiClient.PATCH("/api/v1/sales/{id}", {
          params: { path: { id: activeSaleId } },
          body: {
            customerId: effectiveCustomerId,
            invoiceDiscount: normalizedDiscount,
            notes: saleNotes.trim() || null,
            items: normalizedLines,
          },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, "Unable to update parked cart."));
        }
        return data;
      }

      const { data, error } = await apiClient.POST("/api/v1/sales", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          channel: "POS",
          invoiceDiscount: normalizedDiscount,
          notes: saleNotes.trim() || null,
          items: normalizedLines,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to park draft sale."));
      }
      return data;
    },
    onSuccess: (saved) => {
      setActiveSaleId(saved.id);
      setFeedbackError(null);
      setFeedbackSuccess(`Parked draft cart ${saved.saleNumber}.`);
      void queryClient.invalidateQueries({ queryKey: ["parked-sales"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to park sale.");
    },
  });

  const voidParkedSaleMutation = useMutation({
    mutationFn: async (saleId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/sales/{id}/void", {
        params: { path: { id: saleId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to discard parked sale."));
      }
      return data;
    },
    onSuccess: (voided) => {
      if (activeSaleId === voided.id) {
        setActiveSaleId(null);
      }
      setFeedbackError(null);
      setFeedbackSuccess(`Discarded parked cart ${voided.saleNumber}.`);
      void queryClient.invalidateQueries({ queryKey: ["parked-sales"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to discard parked sale.");
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Branch, customer, and cart items are required for checkout.");
      }

      const activeTenders = tenders
        .filter((t) => t.amount.trim().length > 0 && Number(t.amount.trim()) > 0)
        .map((t) => ({
          paymentMethod: t.paymentMethod,
          amount: t.amount.trim(),
          referenceNo: t.referenceNo.trim() || null,
        }));

      const { data, error } = await apiClient.POST("/api/v1/sales/checkout", {
        params: { header: { "Idempotency-Key": crypto.randomUUID() } },
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          saleId: activeSaleId,
          channel: "POS",
          invoiceDiscount: normalizedDiscount,
          notes: saleNotes.trim() || null,
          ...(overrideToken ? { discountOverrideToken: overrideToken } : {}),
          items: normalizedLines,
          ...(activeTenders.length > 0 ? { payments: activeTenders } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "POS checkout failed."));
      }
      return data;
    },
    onSuccess: (res) => {
      setActiveSaleId(null);
      setOverrideToken(null);
      setOverrideHash(null);
      setOverrideApprovedBy(null);
      setPreview(null);
      setDiscountType("");
      setDiscountValue("");
      setDiscountReason("");
      setSaleNotes("");
      setCartLines([
        {
          key: "pos-line-reset-1",
          productId: "",
          unitId: "",
          quantity: "1",
          actualUnitPrice: "",
        },
      ]);
      setTenders([{ key: "tender-reset-1", paymentMethod: "CASH", amount: "", referenceNo: "" }]);

      setFeedbackError(null);
      setFeedbackSuccess(
        `Completed sale ${res.sale.saleNumber} -> Invoice ${res.invoice.invoiceNumber ?? res.invoice.id} (${formatMoneyDisplay(
          res.invoice.grandTotal,
          currencyScale,
          currency,
        )}).`,
      );
      const firstReceiptId = res.payments[0]?.receiptId ?? null;
      if (firstReceiptId) {
        setPrintReceiptId(firstReceiptId);
      }

      void queryClient.invalidateQueries({ queryKey: ["parked-sales"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "POS checkout failed.");
    },
  });

  function updateCartRow(key: string, patch: Partial<PosCartRow>): void {
    setCartLines((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function loadParkedSale(sale: components["schemas"]["SaleRecordDto"]): void {
    setActiveSaleId(sale.id);
    setBranchId(sale.branchId);
    setCustomerId(sale.customerId);
    setDiscountType(sale.discountType ?? "");
    setDiscountValue(sale.discountValue ?? "");
    setDiscountReason(sale.discountReason ?? "");
    setSaleNotes(sale.notes ?? "");
    setCartLines(
      sale.items.map((item) => ({
        key: item.id,
        productId: item.productId,
        unitId: item.unitId,
        quantity: item.quantity,
        actualUnitPrice: item.actualUnitPrice,
      })),
    );
    setPreview(null);
    setFeedbackSuccess(`Loaded parked cart ${sale.saleNumber}.`);
  }

  function handleCheckoutSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    checkoutMutation.mutate();
  }

  if (!canCreateSale) {
    return <PermissionDeniedAlert permission="sales.create" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.pages.pos.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.pages.pos.subtitle}</p>
        </div>
        {session?.maxDiscountPercent ? (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            Role discount ceiling: {session.maxDiscountPercent}%
          </span>
        ) : null}
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedbackError ? (
          <Alert variant="destructive">
            <AlertTitle>POS Error</AlertTitle>
            <AlertDescription>{feedbackError}</AlertDescription>
          </Alert>
        ) : null}
        {feedbackSuccess ? (
          <Alert>
            <AlertTitle>Success</AlertTitle>
            <AlertDescription>{feedbackSuccess}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      <form onSubmit={handleCheckoutSubmit} className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {activeSaleId ? "Active Parked Cart" : "New POS Sale Cart"}
              </CardTitle>
              <CardDescription>
                Select branch, customer, products, selling units, and optional flexible unit prices.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pos-branch">Branch</Label>
                  <select
                    id="pos-branch"
                    className={SELECT_FIELD_CLASSNAME}
                    value={effectiveBranchId}
                    disabled={Boolean(activeSaleId)}
                    onChange={(e) => setBranchId(e.target.value)}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pos-customer">Customer</Label>
                  <select
                    id="pos-customer"
                    className={SELECT_FIELD_CLASSNAME}
                    value={effectiveCustomerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}{" "}
                        {c.isWalkIn ? "(Walk-In)" : ""}
                      </option>
                    ))}
                  </select>
                  {selectedCustomer ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Open AR:{" "}
                      {formatMoneyDisplay(
                        selectedCustomer.outstandingArBalance,
                        currencyScale,
                        currency,
                      )}
                      {selectedCustomer.creditLimit
                        ? ` | Limit: ${formatMoneyDisplay(selectedCustomer.creditLimit, currencyScale, currency)}`
                        : ""}
                      {posLoyaltyQuery.data?.programActive
                        ? ` | Loyalty: ${posLoyaltyQuery.data.currentBalance} pts (max ${posLoyaltyQuery.data.maxRedeemPercent}%)`
                        : ""}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-3">
                {cartLines.map((row, index) => {
                  const prodId = row.productId || products[0]?.id || "";
                  const prod = productMap.get(prodId);
                  const baseUnitOption = prod ? unitMap.get(prod.baseUnitId) : undefined;
                  return (
                    <div
                      key={row.key}
                      className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60 md:grid-cols-12"
                    >
                      <div className="space-y-1 md:col-span-5">
                        <Label htmlFor={`pos-prod-${row.key}`}>Cart item #{index + 1}</Label>
                        <select
                          id={`pos-prod-${row.key}`}
                          className={SELECT_FIELD_CLASSNAME}
                          value={prodId}
                          onChange={(e) => {
                            const nextProd = productMap.get(e.target.value);
                            updateCartRow(row.key, {
                              productId: e.target.value,
                              unitId: nextProd?.baseUnitId ?? "",
                              actualUnitPrice: nextProd?.defaultSellingPrice ?? "",
                            });
                          }}
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined} (
                              {p.defaultSellingPrice})
                            </option>
                          ))}
                        </select>
                        {prod?.nameSecondary && prod.nameSecondary !== prod.name ? (
                          <p className="font-myanmar text-xs text-slate-600 dark:text-slate-300">
                            {prod.nameSecondary}
                          </p>
                        ) : null}
                      </div>
                      <div className="space-y-1 md:col-span-2">
                        <Label htmlFor={`pos-unit-${row.key}`}>Unit #{index + 1}</Label>
                        <select
                          id={`pos-unit-${row.key}`}
                          className={SELECT_FIELD_CLASSNAME}
                          value={row.unitId || prod?.baseUnitId || ""}
                          onChange={(e) => updateCartRow(row.key, { unitId: e.target.value })}
                        >
                          {prod ? (
                            <option value={prod.baseUnitId}>
                              {baseUnitOption ? `${baseUnitOption.code}` : "Base"}
                            </option>
                          ) : null}
                          {units
                            .filter((u) => !prod || u.id !== prod.baseUnitId)
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.code}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="space-y-1 md:col-span-2">
                        <Label htmlFor={`pos-qty-${row.key}`}>Qty #{index + 1}</Label>
                        <Input
                          id={`pos-qty-${row.key}`}
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(e) => updateCartRow(row.key, { quantity: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1 md:col-span-3">
                        <Label htmlFor={`pos-price-${row.key}`}>Actual unit price</Label>
                        <div className="flex gap-1">
                          <Input
                            id={`pos-price-${row.key}`}
                            inputMode="decimal"
                            placeholder={prod?.defaultSellingPrice ?? "Auto"}
                            value={row.actualUnitPrice}
                            onChange={(e) =>
                              updateCartRow(row.key, { actualUnitPrice: e.target.value })
                            }
                          />
                          {cartLines.length > 1 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setCartLines((prev) => prev.filter((item) => item.key !== row.key))
                              }
                            >
                              ×
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setCartLines((prev) => [
                      ...prev,
                      {
                        key: createNextKey("pos-line"),
                        productId: "",
                        unitId: "",
                        quantity: "1",
                        actualUnitPrice: "",
                      },
                    ])
                  }
                >
                  + Add Cart Line
                </Button>
              </div>

              <div className="grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pos-disc-type">Invoice discount type</Label>
                  <select
                    id="pos-disc-type"
                    className={SELECT_FIELD_CLASSNAME}
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as "" | "FIXED" | "PERCENTAGE")}
                  >
                    <option value="">None</option>
                    <option value="FIXED">Fixed Amount</option>
                    <option value="PERCENTAGE">Percentage (%)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pos-disc-val">Discount value</Label>
                  <Input
                    id="pos-disc-val"
                    inputMode="decimal"
                    disabled={!discountType}
                    placeholder={discountType === "PERCENTAGE" ? "10" : "5000"}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pos-disc-reason">Discount reason</Label>
                  <Input
                    id="pos-disc-reason"
                    disabled={!discountType}
                    placeholder="Bundle promotion"
                    value={discountReason}
                    onChange={(e) => setDiscountReason(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pos-notes">Sale / invoice notes (optional)</Label>
                <Input
                  id="pos-notes"
                  placeholder="Counter pickup order"
                  value={saleNotes}
                  onChange={(e) => setSaleNotes(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={calculateMutation.isPending}
                  onClick={() => calculateMutation.mutate()}
                >
                  {calculateMutation.isPending ? "Calculating..." : "Calculate Totals"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={parkSaleMutation.isPending}
                  onClick={() => parkSaleMutation.mutate()}
                >
                  {parkSaleMutation.isPending
                    ? "Saving..."
                    : activeSaleId
                      ? "Update Parked Cart"
                      : "Park Cart"}
                </Button>
                {activeSaleId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setActiveSaleId(null);
                      setPreview(null);
                    }}
                  >
                    Clear Active Park
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {(parkedSalesQuery.data?.length ?? 0) > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle id="parked-sales-heading" className="text-base">
                  Parked Draft Carts
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveTableWrapper headingId="parked-sales-heading">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">Sale #</th>
                        <th scope="col">Customer</th>
                        <th scope="col">Items</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parkedSalesQuery.data!.map((sale) => (
                        <tr key={sale.id}>
                          <td data-label="Sale #" className="font-mono text-xs font-semibold">
                            {sale.saleNumber}
                          </td>
                          <td data-label="Customer" className="text-xs">
                            {sale.customerName}
                          </td>
                          <td data-label="Items" className="text-xs">
                            {sale.items.length} line(s)
                          </td>
                          <td data-label="Actions" className="space-x-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => loadParkedSale(sale)}
                            >
                              Resume
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={voidParkedSaleMutation.isPending}
                              onClick={() => voidParkedSaleMutation.mutate(sale.id)}
                            >
                              Discard
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Server Pricing &amp; Payment</CardTitle>
              <CardDescription>
                Authoritative calculation and split-tender collection.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {preview ? (
                <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Catalog Subtotal</span>
                    <span className="tabular-nums font-mono">
                      {formatMoneyDisplay(preview.catalogSubtotal, currencyScale, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Line Reductions</span>
                    <span className="tabular-nums font-mono">
                      {formatMoneyDisplay(preview.linePriceReductionTotal, currencyScale, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Invoice Discount</span>
                    <span className="tabular-nums font-mono">
                      {formatMoneyDisplay(preview.discountTotal, currencyScale, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Tax</span>
                    <span className="tabular-nums font-mono">
                      {formatMoneyDisplay(preview.taxTotal, currencyScale, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900 dark:border-slate-700 dark:text-slate-50">
                    <span>Grand Total</span>
                    <span className="tabular-nums font-mono">
                      {formatMoneyDisplay(preview.grandTotal, currencyScale, currency)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    Effective discount: {preview.effectiveDiscountPercent}% (Your cap:{" "}
                    {preview.callerMaxDiscountPercent}%)
                  </div>
                  {preview.lines.some((l) => !l.hasSufficientStock) ? (
                    <Alert variant="destructive">
                      <AlertTitle>Low / Insufficient Stock</AlertTitle>
                      <AlertDescription>
                        One or more cart lines exceed available branch stock.
                      </AlertDescription>
                    </Alert>
                  ) : null}
                  {preview.requiresDiscountOverride ? (
                    <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                      {overrideToken && overrideHash === preview.cartPayloadHash ? (
                        <p className="font-medium text-emerald-800">
                          Override authorized by {overrideApprovedBy}.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          <p>
                            Effective discount exceeds your role cap. Manager approval is required.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setOverrideModalOpen(true)}
                          >
                            Request Manager Override
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Click &quot;Calculate Totals&quot; for server-verified pricing, tax, and stock
                  checks before checkout.
                </p>
              )}

              {canWritePayment ? (
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    Split Payment Tenders
                  </p>
                  {tenders.map((tender, idx) => (
                    <div
                      key={tender.key}
                      className="space-y-2 rounded border border-slate-200 p-2.5"
                    >
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor={`tender-method-${tender.key}`}>Method #{idx + 1}</Label>
                          <select
                            id={`tender-method-${tender.key}`}
                            className={SELECT_FIELD_CLASSNAME}
                            value={tender.paymentMethod}
                            onChange={(e) =>
                              setTenders((prev) =>
                                prev.map((t) =>
                                  t.key === tender.key
                                    ? { ...t, paymentMethod: e.target.value as PayMethod }
                                    : t,
                                ),
                              )
                            }
                          >
                            <option value="CASH">Cash</option>
                            <option value="BANK_TRANSFER">Bank Transfer</option>
                            <option value="CARD">Card</option>
                            <option value="CREDIT_NOTE">Credit Note</option>
                            <option value="LOYALTY" disabled={selectedCustomer?.isWalkIn ?? true}>
                              Loyalty Points
                            </option>
                            <option value="OTHER">Other</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`tender-amount-${tender.key}`}>
                            Tender amount #{idx + 1}
                          </Label>
                          <Input
                            id={`tender-amount-${tender.key}`}
                            inputMode="decimal"
                            placeholder={preview?.grandTotal ?? "0"}
                            value={tender.amount}
                            onChange={(e) =>
                              setTenders((prev) =>
                                prev.map((t) =>
                                  t.key === tender.key ? { ...t, amount: e.target.value } : t,
                                ),
                              )
                            }
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Input
                          aria-label={`Reference #${idx + 1}`}
                          placeholder="Reference no (optional)"
                          value={tender.referenceNo}
                          onChange={(e) =>
                            setTenders((prev) =>
                              prev.map((t) =>
                                t.key === tender.key ? { ...t, referenceNo: e.target.value } : t,
                              ),
                            )
                          }
                        />
                        {tenders.length > 1 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setTenders((prev) => prev.filter((t) => t.key !== tender.key))
                            }
                          >
                            Remove
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setTenders((prev) => [
                        ...prev,
                        {
                          key: createNextKey("tender"),
                          paymentMethod: "CASH",
                          amount: "",
                          referenceNo: "",
                        },
                      ])
                    }
                  >
                    + Add Tender
                  </Button>
                </div>
              ) : null}

              <Button type="submit" className="w-full" disabled={checkoutMutation.isPending}>
                {checkoutMutation.isPending ? "Processing Checkout..." : "Complete Checkout"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>

      <ModalDialog
        open={overrideModalOpen}
        onClose={() => {
          setOverrideModalOpen(false);
          setApproverPassword("");
        }}
        title="Manager Discount Override Authorization"
        description="Bind a single-use approval token to the exact current cart and discount."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            overrideMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="override-reason">Override reason</Label>
            <Input
              id="override-reason"
              autoFocus
              placeholder="Approved VIP contractor pricing"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="approver-email">Manager email</Label>
            <Input
              id="approver-email"
              type="email"
              placeholder="manager@pilot-electronics.local"
              value={approverEmail}
              onChange={(e) => setApproverEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="approver-password">Manager password</Label>
            <Input
              id="approver-password"
              type="password"
              autoComplete="off"
              value={approverPassword}
              onChange={(e) => setApproverPassword(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOverrideModalOpen(false);
                setApproverPassword("");
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={overrideMutation.isPending}>
              {overrideMutation.isPending ? "Authorizing..." : "Authorize Override"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ReceiptPrintDialog
        receiptId={printReceiptId}
        open={Boolean(printReceiptId)}
        onClose={() => setPrintReceiptId(null)}
      />
    </div>
  );
}
