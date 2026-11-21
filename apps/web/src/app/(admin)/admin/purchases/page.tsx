"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type PurchasesTab = "orders" | "suppliers";
type SupplierPayMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "OTHER";

interface DraftLineRow {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly orderedQuantity: string;
  readonly unitCost: string;
}

export default function AdminPurchasesPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName, locale, localizeStatus } = useI18n();
  const canRead = hasPermission("purchases.read");
  const canWrite = hasPermission("purchases.write");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [activeTab, setActiveTab] = useState<PurchasesTab>("orders");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "" | "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED"
  >("");
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(null);

  // Create Supplier state
  const [supCode, setSupCode] = useState("");
  const [supName, setSupName] = useState("");
  const [supNameSecondary, setSupNameSecondary] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supTermsDays, setSupTermsDays] = useState("14");
  const [supAddress, setSupAddress] = useState("");

  // Create Purchase Order state
  const [poBranchId, setPoBranchId] = useState("");
  const [poSupplierId, setPoSupplierId] = useState("");
  const [poDiscount, setPoDiscount] = useState("0");
  const [poNotes, setPoNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLineRow[]>([
    { key: "line-1", productId: "", unitId: "", orderedQuantity: "1", unitCost: "" },
  ]);

  // Receive & AP Payment state
  const [receiveInputs, setReceiveInputs] = useState<Record<string, string>>({});
  const [payMethod, setPayMethod] = useState<SupplierPayMethod>("CASH");
  const [payAmount, setPayAmount] = useState("");
  const [payRef, setPayRef] = useState("");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canRead && canReadBranches,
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

  const productsQuery = useQuery({
    queryKey: ["products-options"],
    enabled: canRead && canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load products."));
      }
      return data.data;
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units"],
    enabled: canRead && canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load units."));
      }
      return data;
    },
  });

  const suppliersQuery = useQuery({
    queryKey: ["suppliers"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load suppliers."));
      }
      return data;
    },
  });

  const purchasesQuery = useQuery({
    queryKey: ["purchases", searchTerm, statusFilter],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/purchases", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load purchase orders."));
      }
      return data;
    },
  });

  const purchaseDetailQuery = useQuery({
    queryKey: ["purchase-detail", selectedPurchaseId],
    enabled: canRead && Boolean(selectedPurchaseId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/purchases/{id}", {
        params: { path: { id: selectedPurchaseId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load purchase order detail."));
      }
      return data;
    },
  });

  const effectiveBranchId = poBranchId || branchesQuery.data?.[0]?.id || "";
  const effectiveSupplierId = poSupplierId || suppliersQuery.data?.data?.[0]?.id || "";
  const defaultProductId = productsQuery.data?.[0]?.id ?? "";

  const createSupplierMutation = useMutation({
    mutationFn: async () => {
      const parsedTerms = supTermsDays.trim() ? Number.parseInt(supTermsDays.trim(), 10) : 0;
      const { data, error } = await apiClient.POST("/api/v1/suppliers", {
        body: {
          code: supCode.trim().toUpperCase(),
          name: supName.trim(),
          nameSecondary: supNameSecondary.trim() || null,
          phone: supPhone.trim() || null,
          email: supEmail.trim() || null,
          address: supAddress.trim() || null,
          paymentTermsDays: Number.isNaN(parsedTerms) ? 0 : parsedTerms,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to create supplier."));
      }
      return data;
    },
    onSuccess: (created) => {
      setSupCode("");
      setSupName("");
      setSupNameSecondary("");
      setSupPhone("");
      setSupEmail("");
      setSupAddress("");
      setFeedbackError(null);
      setFeedbackSuccess(`Created supplier ${created.code} — ${created.name}.`);
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create supplier.");
    },
  });

  const createPurchaseMutation = useMutation({
    mutationFn: async () => {
      const resolvedLines = draftLines.map((line) => ({
        productId: line.productId || defaultProductId,
        ...(line.unitId ? { unitId: line.unitId } : {}),
        orderedQuantity: line.orderedQuantity.trim(),
        unitCost: line.unitCost.trim(),
        taxAmount: "0.0000",
      }));

      const { data, error } = await apiClient.POST("/api/v1/purchases", {
        body: {
          branchId: effectiveBranchId,
          supplierId: effectiveSupplierId,
          discountAmount: poDiscount.trim() || "0",
          notes: poNotes.trim() || null,
          items: resolvedLines,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to create purchase order."));
      }
      return data;
    },
    onSuccess: (created) => {
      setPoDiscount("0");
      setPoNotes("");
      setDraftLines([
        { key: crypto.randomUUID(), productId: "", unitId: "", orderedQuantity: "1", unitCost: "" },
      ]);
      setSelectedPurchaseId(created.id);
      setReceiveInputs({});
      setFeedbackError(null);
      setFeedbackSuccess(`Created draft purchase order ${created.purchaseNumber}.`);
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create purchase order.");
    },
  });

  const receiveMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail) {
        throw new Error("Select a purchase order first.");
      }
      const itemsToReceive = detail.items
        .map((item) => {
          const override = receiveInputs[item.id]?.trim();
          const remaining = compareDecimal(item.orderedQuantity, item.receivedQuantity) > 0;
          if (!override) {
            return null;
          }
          if (!remaining) {
            return null;
          }
          return {
            purchaseItemId: item.id,
            quantityToReceive: override,
          };
        })
        .filter(
          (entry): entry is { purchaseItemId: string; quantityToReceive: string } => entry !== null,
        );

      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/receive", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: itemsToReceive.length > 0 ? { items: itemsToReceive } : {},
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to receive goods."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setReceiveInputs({});
      setFeedbackError(null);
      setFeedbackSuccess(`Updated ${updated.purchaseNumber} status to ${updated.status}.`);
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to receive goods.");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (purchaseId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/cancel", {
        params: { path: { id: purchaseId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to cancel purchase order."));
      }
      return data;
    },
    onSuccess: (cancelled) => {
      setFeedbackError(null);
      setFeedbackSuccess(`Cancelled ${cancelled.purchaseNumber}.`);
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", cancelled.id] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to cancel purchase order.");
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail) {
        throw new Error("Select a purchase order first.");
      }
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/payments", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: {
          paymentMethod: payMethod,
          amount: payAmount.trim(),
          referenceNo: payRef.trim() || null,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to record supplier payment."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setPayAmount("");
      setPayRef("");
      setFeedbackError(null);
      setFeedbackSuccess(
        `Recorded payment on ${updated.purchaseNumber}. Outstanding: ${formatMoneyDisplay(
          updated.outstandingAmount,
          currencyScale,
          currency,
        )}.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to record supplier payment.");
    },
  });

  function handleCreatePoSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!effectiveBranchId || !effectiveSupplierId || draftLines.length === 0) {
      setFeedbackError("Branch, supplier, and at least one purchase item are required.");
      return;
    }
    if (
      draftLines.some(
        (l) => !(l.productId || defaultProductId) || !l.orderedQuantity || !l.unitCost,
      )
    ) {
      setFeedbackError("Every purchase line requires a product, quantity, and unit cost.");
      return;
    }
    createPurchaseMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="purchases.read" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.pages.purchases.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t.pages.purchases.subtitle}
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={activeTab === "orders" ? "default" : "outline"}
            onClick={() => setActiveTab("orders")}
          >
            Purchase Orders
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === "suppliers" ? "default" : "outline"}
            onClick={() => setActiveTab("suppliers")}
          >
            Suppliers &amp; AP
          </Button>
        </div>
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedbackError ? (
          <Alert variant="destructive">
            <AlertTitle>Procurement error</AlertTitle>
            <AlertDescription>{feedbackError}</AlertDescription>
          </Alert>
        ) : null}
        {feedbackSuccess ? (
          <Alert>
            <AlertTitle>Updated</AlertTitle>
            <AlertDescription>{feedbackSuccess}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {activeTab === "suppliers" ? (
        <div className="space-y-6">
          {canWrite ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add Supplier</CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createSupplierMutation.mutate();
                  }}
                  className="grid gap-4 md:grid-cols-3"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="sup-code">Supplier code</Label>
                    <Input
                      id="sup-code"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="SUP-0002"
                      value={supCode}
                      onChange={(e) => setSupCode(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sup-name">Supplier name</Label>
                    <Input
                      id="sup-name"
                      placeholder="Mandalay Cable Depot"
                      value={supName}
                      onChange={(e) => setSupName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sup-name-secondary">{t.common.secondaryNameLabel}</Label>
                    <Input
                      id="sup-name-secondary"
                      className="font-myanmar"
                      placeholder={t.common.secondaryNamePlaceholder}
                      value={supNameSecondary}
                      onChange={(e) => setSupNameSecondary(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sup-phone">Phone (optional)</Label>
                    <Input
                      id="sup-phone"
                      type="tel"
                      inputMode="tel"
                      placeholder="+959..."
                      value={supPhone}
                      onChange={(e) => setSupPhone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sup-email">Email (optional)</Label>
                    <Input
                      id="sup-email"
                      type="email"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={supEmail}
                      onChange={(e) => setSupEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sup-terms">Payment terms (days)</Label>
                    <Input
                      id="sup-terms"
                      type="text"
                      inputMode="numeric"
                      autoCorrect="off"
                      spellCheck={false}
                      value={supTermsDays}
                      onChange={(e) => setSupTermsDays(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sup-address">Address (optional)</Label>
                    <Input
                      id="sup-address"
                      value={supAddress}
                      onChange={(e) => setSupAddress(e.target.value)}
                    />
                  </div>
                  <div className="md:col-span-3">
                    <Button
                      type="submit"
                      disabled={
                        !supCode.trim() || !supName.trim() || createSupplierMutation.isPending
                      }
                    >
                      {createSupplierMutation.isPending ? "Creating..." : "Create Supplier"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle id="suppliers-heading" className="text-base">
                Suppliers &amp; AP Balances
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveTableWrapper headingId="suppliers-heading">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th scope="col">Code</th>
                      <th scope="col">Supplier</th>
                      <th scope="col">Phone</th>
                      <th scope="col">Terms</th>
                      <th scope="col">Outstanding AP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(suppliersQuery.data?.data ?? []).map((sup) => {
                      const supLabel = formatBilingualName(sup.name, sup.nameSecondary);
                      return (
                        <tr key={sup.id}>
                          <td data-label="Code" className="font-mono text-xs font-semibold">
                            {sup.code}
                          </td>
                          <td data-label="Supplier">
                            <div className="font-medium">{supLabel.primary}</div>
                            {supLabel.secondary ? (
                              <div className="font-myanmar text-xs text-slate-500 dark:text-slate-400">
                                {supLabel.secondary}
                              </div>
                            ) : null}
                          </td>
                          <td data-label="Phone">{sup.phone ?? "—"}</td>
                          <td data-label="Terms" className="tabular-nums">
                            {sup.paymentTermsDays} days
                          </td>
                          <td
                            data-label="Outstanding AP"
                            className="tabular-nums font-mono text-xs"
                          >
                            {formatMoneyDisplay(sup.outstandingApBalance, currencyScale, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          {canWrite ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Create Draft Purchase Order</CardTitle>
                <CardDescription>
                  Totals are calculated server-side with exact 4-decimal arithmetic.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreatePoSubmit} className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="po-branch">Receiving Branch</Label>
                      <select
                        id="po-branch"
                        className={SELECT_FIELD_CLASSNAME}
                        value={effectiveBranchId}
                        onChange={(e) => setPoBranchId(e.target.value)}
                      >
                        {(branchesQuery.data ?? []).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code} — {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="po-supplier">Supplier</Label>
                      <select
                        id="po-supplier"
                        className={SELECT_FIELD_CLASSNAME}
                        value={effectiveSupplierId}
                        onChange={(e) => setPoSupplierId(e.target.value)}
                      >
                        {(suppliersQuery.data?.data ?? []).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} — {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="po-discount">Header discount ({currency})</Label>
                      <Input
                        id="po-discount"
                        type="text"
                        inputMode="decimal"
                        autoCorrect="off"
                        spellCheck={false}
                        value={poDiscount}
                        onChange={(e) => setPoDiscount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="po-notes">Notes</Label>
                      <Input
                        id="po-notes"
                        placeholder="Optional order reference"
                        value={poNotes}
                        onChange={(e) => setPoNotes(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {draftLines.map((line, idx) => (
                      <div key={line.key} className="grid gap-3 md:grid-cols-5 md:items-end">
                        <div className="space-y-1">
                          <Label htmlFor={`po-line-prod-${line.key}`}>Product #{idx + 1}</Label>
                          <select
                            id={`po-line-prod-${line.key}`}
                            className={SELECT_FIELD_CLASSNAME}
                            value={line.productId || defaultProductId}
                            onChange={(e) =>
                              setDraftLines((prev) =>
                                prev.map((entry) =>
                                  entry.key === line.key
                                    ? { ...entry, productId: e.target.value, unitId: "" }
                                    : entry,
                                ),
                              )
                            }
                          >
                            {(productsQuery.data ?? []).map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined} (
                                {p.baseUnitCode})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`po-line-unit-${line.key}`}>Unit (optional)</Label>
                          <select
                            id={`po-line-unit-${line.key}`}
                            className={SELECT_FIELD_CLASSNAME}
                            value={line.unitId}
                            onChange={(e) =>
                              setDraftLines((prev) =>
                                prev.map((entry) =>
                                  entry.key === line.key
                                    ? { ...entry, unitId: e.target.value }
                                    : entry,
                                ),
                              )
                            }
                          >
                            <option value="">Base unit</option>
                            {(unitsQuery.data ?? []).map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.code} — {u.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`po-line-qty-${line.key}`}>Ordered qty</Label>
                          <Input
                            id={`po-line-qty-${line.key}`}
                            type="text"
                            inputMode="decimal"
                            autoCorrect="off"
                            spellCheck={false}
                            value={line.orderedQuantity}
                            onChange={(e) =>
                              setDraftLines((prev) =>
                                prev.map((entry) =>
                                  entry.key === line.key
                                    ? { ...entry, orderedQuantity: e.target.value }
                                    : entry,
                                ),
                              )
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`po-line-cost-${line.key}`}>Unit cost ({currency})</Label>
                          <Input
                            id={`po-line-cost-${line.key}`}
                            type="text"
                            inputMode="decimal"
                            autoCorrect="off"
                            spellCheck={false}
                            placeholder="49500"
                            value={line.unitCost}
                            onChange={(e) =>
                              setDraftLines((prev) =>
                                prev.map((entry) =>
                                  entry.key === line.key
                                    ? { ...entry, unitCost: e.target.value }
                                    : entry,
                                ),
                              )
                            }
                          />
                        </div>
                        <div className="flex gap-2">
                          {draftLines.length > 1 ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setDraftLines((prev) =>
                                  prev.filter((entry) => entry.key !== line.key),
                                )
                              }
                            >
                              Remove
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setDraftLines((prev) => [
                          ...prev,
                          {
                            key: crypto.randomUUID(),
                            productId: "",
                            unitId: "",
                            orderedQuantity: "1",
                            unitCost: "",
                          },
                        ])
                      }
                    >
                      Add Line Item
                    </Button>
                    <Button type="submit" disabled={createPurchaseMutation.isPending}>
                      {createPurchaseMutation.isPending ? "Creating..." : "Create Draft PO"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle id="purchases-heading" className="text-base">
                Purchase Orders
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <search className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="po-search">Search PO or supplier</Label>
                  <Input
                    id="po-search"
                    type="search"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="PO-2026 or supplier..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="po-status-filter">Status</Label>
                  <select
                    id="po-status-filter"
                    className={SELECT_FIELD_CLASSNAME}
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(
                        e.target.value as
                          "" | "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED",
                      )
                    }
                  >
                    <option value="">All statuses</option>
                    <option value="DRAFT">Draft</option>
                    <option value="PARTIALLY_RECEIVED">Partially Received</option>
                    <option value="RECEIVED">Received</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </div>
              </search>

              <ResponsiveTableWrapper headingId="purchases-heading">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th scope="col">PO Number</th>
                      <th scope="col">Branch</th>
                      <th scope="col">Supplier</th>
                      <th scope="col">Status</th>
                      <th scope="col">Total</th>
                      <th scope="col">Paid</th>
                      <th scope="col">Outstanding</th>
                      <th scope="col">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(purchasesQuery.data?.data ?? []).map((po) => (
                      <tr key={po.id}>
                        <td data-label="PO Number" className="font-mono text-xs font-semibold">
                          {po.purchaseNumber}
                        </td>
                        <td data-label="Branch">{po.branchCode}</td>
                        <td data-label="Supplier">
                          {po.supplierCode} — {po.supplierName}
                        </td>
                        <td data-label="Status">
                          {locale === "MY" ? localizeStatus(po.status) : po.status}
                        </td>
                        <td data-label="Total" className="tabular-nums font-mono text-xs">
                          {formatMoneyDisplay(po.totalAmount, currencyScale, currency)}
                        </td>
                        <td data-label="Paid" className="tabular-nums font-mono text-xs">
                          {formatMoneyDisplay(po.paidAmount, currencyScale, currency)}
                        </td>
                        <td data-label="Outstanding" className="tabular-nums font-mono text-xs">
                          {formatMoneyDisplay(po.outstandingAmount, currencyScale, currency)}
                        </td>
                        <td data-label="Inspect">
                          <Button
                            type="button"
                            size="sm"
                            variant={selectedPurchaseId === po.id ? "default" : "outline"}
                            onClick={() => {
                              setSelectedPurchaseId(po.id);
                              setReceiveInputs({});
                            }}
                          >
                            {selectedPurchaseId === po.id ? "Selected" : "Inspect"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            </CardContent>
          </Card>

          {purchaseDetailQuery.data ? (
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle id="po-items-heading" className="text-base">
                    {purchaseDetailQuery.data.purchaseNumber} —{" "}
                    {purchaseDetailQuery.data.supplierName}
                  </CardTitle>
                  <CardDescription>
                    Status: {purchaseDetailQuery.data.status} · Total:{" "}
                    {formatMoneyDisplay(
                      purchaseDetailQuery.data.totalAmount,
                      currencyScale,
                      currency,
                    )}{" "}
                    · Outstanding:{" "}
                    {formatMoneyDisplay(
                      purchaseDetailQuery.data.outstandingAmount,
                      currencyScale,
                      currency,
                    )}
                  </CardDescription>
                </div>

                {canWrite &&
                purchaseDetailQuery.data.status === "DRAFT" &&
                compareDecimal(purchaseDetailQuery.data.paidAmount, "0") === 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={cancelMutation.isPending}
                    onClick={() => cancelMutation.mutate(purchaseDetailQuery.data.id)}
                  >
                    Cancel Draft PO
                  </Button>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-6">
                <ResponsiveTableWrapper headingId="po-items-heading">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">Product</th>
                        <th scope="col">Unit</th>
                        <th scope="col">Ordered</th>
                        <th scope="col">Received</th>
                        <th scope="col">Unit Cost</th>
                        <th scope="col">Receive Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {purchaseDetailQuery.data.items.map((item) => {
                        const fullyReceived =
                          compareDecimal(item.orderedQuantity, item.receivedQuantity) <= 0;
                        return (
                          <tr key={item.id}>
                            <td data-label="Product">
                              {item.sku} — {item.productName}
                            </td>
                            <td data-label="Unit">
                              {item.unitCode} (× {item.conversionFactor})
                            </td>
                            <td data-label="Ordered">{item.orderedQuantity}</td>
                            <td data-label="Received">{item.receivedQuantity}</td>
                            <td data-label="Unit Cost">
                              {formatMoneyDisplay(item.unitCost, currencyScale, currency)}
                            </td>
                            <td data-label="Receive Qty">
                              {canWrite &&
                              !fullyReceived &&
                              purchaseDetailQuery.data.status !== "CANCELLED" ? (
                                <Input
                                  aria-label={`Receive quantity for ${item.sku}`}
                                  type="text"
                                  inputMode="decimal"
                                  autoCorrect="off"
                                  spellCheck={false}
                                  placeholder="Full remaining"
                                  value={receiveInputs[item.id] ?? ""}
                                  onChange={(e) =>
                                    setReceiveInputs((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                />
                              ) : (
                                "Complete"
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {canWrite &&
                (purchaseDetailQuery.data.status === "DRAFT" ||
                  purchaseDetailQuery.data.status === "PARTIALLY_RECEIVED") ? (
                  <div>
                    <Button
                      type="button"
                      disabled={receiveMutation.isPending}
                      onClick={() => receiveMutation.mutate()}
                    >
                      {receiveMutation.isPending ? "Receiving..." : "Receive Goods"}
                    </Button>
                  </div>
                ) : null}

                {canWrite &&
                purchaseDetailQuery.data.status !== "CANCELLED" &&
                compareDecimal(purchaseDetailQuery.data.outstandingAmount, "0") > 0 ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      paymentMutation.mutate();
                    }}
                    className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-4 sm:items-end"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="pay-method">Payment Method</Label>
                      <select
                        id="pay-method"
                        className={SELECT_FIELD_CLASSNAME}
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as SupplierPayMethod)}
                      >
                        <option value="CASH">Cash</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="CARD">Card</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pay-amount">Payment amount ({currency})</Label>
                      <Input
                        id="pay-amount"
                        type="text"
                        inputMode="decimal"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder={purchaseDetailQuery.data.outstandingAmount}
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pay-ref">Reference no (optional)</Label>
                      <Input
                        id="pay-ref"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder="KBZ-2026-001"
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={!payAmount.trim() || paymentMutation.isPending}>
                      {paymentMutation.isPending ? "Recording..." : "Record Supplier Payment"}
                    </Button>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
