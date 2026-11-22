"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
} from "@/components/responsive-table";
import { API_BASE_URL, apiClient, extractApiErrorMessage, getInMemoryAccessToken } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type ImportBatchType = components["schemas"]["PreviewImportDto"]["importType"];
type ImportBatchDto = components["schemas"]["ImportBatchResponseDto"];
type TabId = "excel" | "historical";

export default function AdminImportsPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName, locale, localizeStatus } = useI18n();
  const canFinalizeInvoices = hasPermission("invoices.finalize");
  const canReadSettings = hasPermission("settings.read");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";

  const [activeTab, setActiveTab] = useState<TabId>("excel");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Excel/CSV import state
  const [importType, setImportType] = useState<ImportBatchType>("CUSTOMERS");
  const [spreadsheetFile, setSpreadsheetFile] = useState<File | null>(null);
  const [previewBatch, setPreviewBatch] = useState<ImportBatchDto | null>(null);

  // Historical manual migration state
  const [histBranchId, setHistBranchId] = useState("");
  const [histCustomerId, setHistCustomerId] = useState("");
  const [origInvNo, setOrigInvNo] = useState("");
  const [issuedAt, setIssuedAt] = useState("2026-01-15");
  const [paidTotal, setPaidTotal] = useState("0");
  const [notes, setNotes] = useState("");
  const [lineProductId, setLineProductId] = useState("");
  const [lineDesc, setLineDesc] = useState("");
  const [lineUnitId, setLineUnitId] = useState("");
  const [lineQty, setLineQty] = useState("1");
  const [linePrice, setLinePrice] = useState("0");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [verifiedAttachmentId, setVerifiedAttachmentId] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["imports-branches"],
    enabled: canReadBranches,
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
    queryKey: ["imports-customers"],
    enabled: canReadCustomers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: { query: { page: 1, limit: 100, sortOrder: "desc", includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customers."));
      }
      return data.data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["imports-products"],
    enabled: canReadProducts,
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
    queryKey: ["imports-units"],
    enabled: canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load units."));
      }
      return data;
    },
  });

  const batchesQuery = useQuery({
    queryKey: ["import-batches"],
    enabled: canReadSettings,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/imports/excel", {
        params: { query: { page: 1, limit: 20 } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load import history."));
      }
      return data;
    },
  });

  const branches = branchesQuery.data ?? [];
  const customers = customersQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const units = unitsQuery.data ?? [];
  const batches = batchesQuery.data?.data ?? [];

  const effectiveBranchId =
    histBranchId ||
    session?.branchId ||
    branches.find((b) => b.isDefault)?.id ||
    branches[0]?.id ||
    "";
  const effectiveCustomerId =
    histCustomerId || customers.find((c) => !c.isWalkIn)?.id || customers[0]?.id || "";
  const effectiveUnitId = lineUnitId || units[0]?.id || "";

  const previewMutation = useMutation({
    mutationFn: async () => {
      if (!spreadsheetFile) {
        throw new Error("Please select an .xlsx or UTF-8 .csv file to preview.");
      }
      const formData = new FormData();
      formData.append("importType", importType);
      formData.append("file", spreadsheetFile);

      const token = getInMemoryAccessToken();
      const response = await fetch(`${API_BASE_URL}/api/v1/imports/excel/preview`, {
        method: "POST",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });

      const payload = (await response.json()) as ImportBatchDto & { message?: string };
      if (!response.ok) {
        throw new Error(payload.message ?? "Failed to preview spreadsheet.");
      }
      return payload;
    },
    onSuccess: (batch) => {
      setPreviewBatch(batch);
      setFeedbackError(null);
      setFeedbackSuccess(
        `Previewed ${batch.filename}: ${batch.validRows} valid of ${batch.totalRows} total rows.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["import-batches"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Spreadsheet preview failed.");
    },
  });

  const commitMutation = useMutation({
    mutationFn: async (batchId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/imports/excel/commit", {
        params: {
          header: { [IDEMPOTENCY_KEY_HEADER]: crypto.randomUUID() },
        },
        body: { batchId },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to commit import batch."));
      }
      return data;
    },
    onSuccess: (res) => {
      setPreviewBatch(res.batch);
      setFeedbackError(null);
      setFeedbackSuccess(
        `Committed batch ${res.batch.filename}: ${res.appliedCount} record(s) applied atomically.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["import-batches"] });
      void queryClient.invalidateQueries({ queryKey: ["imports-customers"] });
      void queryClient.invalidateQueries({ queryKey: ["imports-products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to commit import batch.");
    },
  });

  const uploadReceiptMutation = useMutation({
    mutationFn: async (file: File) => {
      const { data: presigned, error: presignErr } = await apiClient.POST(
        "/api/v1/attachments/presign",
        {
          body: {
            purpose: "RECEIPT",
            filename: file.name,
            mimeType: file.type || "image/png",
            byteSize: file.size,
          },
        },
      );
      if (presignErr || !presigned) {
        throw new Error(extractApiErrorMessage(presignErr, "Failed to presign receipt upload."));
      }

      const uploadData = new FormData();
      for (const [k, v] of Object.entries(presigned.upload.fields)) {
        uploadData.append(k, v);
      }
      uploadData.append("file", file);

      const uploadTarget = presigned.upload.uploadUrl.startsWith("/")
        ? `${API_BASE_URL}${presigned.upload.uploadUrl}`
        : presigned.upload.uploadUrl;

      const uploadRes = await fetch(uploadTarget, {
        method: presigned.upload.method,
        body: uploadData,
      });
      if (!uploadRes.ok) {
        throw new Error(`Storage upload failed (${uploadRes.status}).`);
      }

      const { data: confirmed, error: confirmErr } = await apiClient.POST(
        "/api/v1/attachments/confirm",
        {
          body: { attachmentId: presigned.attachment.id },
        },
      );
      if (confirmErr || !confirmed) {
        throw new Error(
          extractApiErrorMessage(confirmErr, "Attachment magic-byte verification failed."),
        );
      }
      return confirmed;
    },
    onSuccess: (att) => {
      setVerifiedAttachmentId(att.id);
      setFeedbackError(null);
      setFeedbackSuccess(`Verified scanned paper receipt attachment: ${att.filename}.`);
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Receipt upload verification failed.");
    },
  });

  const historicalMutation = useMutation({
    mutationFn: async () => {
      const issuedIso = issuedAt.includes("T") ? issuedAt : `${issuedAt}T00:00:00Z`;
      const { data, error } = await apiClient.POST("/api/v1/invoices/historical", {
        params: {
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          originalInvoiceNumber: origInvNo.trim(),
          issuedAt: issuedIso,
          paidTotal: paidTotal.trim() || "0",
          notes: notes.trim() || null,
          attachmentId: verifiedAttachmentId,
          items: [
            {
              productId: lineProductId || null,
              descriptionSnapshot: lineDesc.trim() || undefined,
              unitId: effectiveUnitId,
              quantity: lineQty.trim(),
              unitPrice: linePrice.trim(),
            },
          ],
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to migrate historical invoice."));
      }
      return data;
    },
    onSuccess: (inv) => {
      setFeedbackError(null);
      setFeedbackSuccess(
        `Migrated paper invoice ${inv.originalInvoiceNumber ?? ""} as ${inv.invoiceNumber ?? ""} (status: ${inv.status}, zero stock deduction).`,
      );
      setOrigInvNo("");
      setLineDesc("");
      setPaidTotal("0");
      setVerifiedAttachmentId(null);
      setReceiptFile(null);
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : "Failed to migrate historical invoice.",
      );
    },
  });

  function handlePreviewSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    previewMutation.mutate();
  }

  function handleHistoricalSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    historicalMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.domains.admin}
        title={t.pages.imports.title}
        subtitle={t.pages.imports.subtitle}
      />

      <div
        role="tablist"
        aria-label="Import and Migration Workflows"
        className="flex gap-4 border-b border-slate-200 dark:border-slate-700"
      >
        <button
          type="button"
          role="tab"
          id="tab-excel"
          aria-selected={activeTab === "excel"}
          className={`relative pb-2.5 text-sm font-medium ${
            activeTab === "excel"
              ? "border-b-2 border-slate-900 text-slate-900 dark:border-sky-400 dark:text-sky-300"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          }`}
          onClick={() => setActiveTab("excel")}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setActiveTab("historical");
          }}
        >
          Excel / CSV Bulk Import
        </button>
        <button
          type="button"
          role="tab"
          id="tab-historical"
          aria-selected={activeTab === "historical"}
          className={`relative pb-2.5 text-sm font-medium ${
            activeTab === "historical"
              ? "border-b-2 border-slate-900 text-slate-900 dark:border-sky-400 dark:text-sky-300"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          }`}
          onClick={() => setActiveTab("historical")}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setActiveTab("excel");
          }}
        >
          Historical Paper Invoice Migration
        </button>
      </div>

      {feedbackError ? (
        <Alert variant="destructive" role="status" aria-live="polite">
          <AlertTitle>Operation failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}
      {feedbackSuccess ? (
        <Alert role="status" aria-live="polite">
          <AlertTitle>Completed</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <div
        role="tabpanel"
        aria-labelledby="tab-excel"
        hidden={activeTab !== "excel"}
        className="space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>Upload &amp; Preview Spreadsheet (.xlsx / .csv)</CardTitle>
            <CardDescription>
              Formulas and macros (.xlsm/.xlsb) are strictly rejected. Optional bilingual columns (
              <code>name_secondary</code>, <code>burmese_name</code>) are supported for Products and
              Customers. Preview validates all rows before atomic commit.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              method="post"
              onSubmit={handlePreviewSubmit}
              className="grid gap-4 sm:grid-cols-3"
            >
              <div className="space-y-1.5">
                <Label htmlFor="import-type">Import dataset</Label>
                <select
                  id="import-type"
                  name="importType"
                  className={SELECT_FIELD_CLASSNAME}
                  value={importType}
                  onChange={(e) => setImportType(e.target.value as ImportBatchType)}
                >
                  <option value="CUSTOMERS">Customers</option>
                  <option value="PRODUCTS">Products</option>
                  <option value="OPENING_STOCK">Opening Stock Balances</option>
                  <option value="HISTORICAL_INVOICES">Historical Paper Invoices</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="import-file">Spreadsheet file (.xlsx or .csv)</Label>
                <Input
                  id="import-file"
                  name="file"
                  type="file"
                  accept=".xlsx,.csv"
                  required
                  onChange={(e) => setSpreadsheetFile(e.target.files?.[0] ?? null)}
                />
              </div>

              <div className="flex items-end">
                <Button type="submit" disabled={previewMutation.isPending}>
                  {previewMutation.isPending ? "Validating..." : "Preview Import"}
                </Button>
              </div>
            </form>

            {previewBatch ? (
              <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Preview: {previewBatch.filename} ({previewBatch.status})
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Valid rows: {previewBatch.validRows} / {previewBatch.totalRows} · Errors:{" "}
                      {previewBatch.errorSummary.length}
                    </p>
                  </div>
                  {previewBatch.status === "PREVIEWED" && previewBatch.errorSummary.length === 0 ? (
                    <Button
                      type="button"
                      disabled={commitMutation.isPending}
                      onClick={() => commitMutation.mutate(previewBatch.id)}
                    >
                      {commitMutation.isPending ? "Committing..." : "Commit Import Batch"}
                    </Button>
                  ) : null}
                </div>

                {previewBatch.errorSummary.length > 0 ? (
                  <ResponsiveTableWrapper headingId="import-errors-heading">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400">
                          <th className="py-1.5 pr-3">Row #</th>
                          <th className="py-1.5 pr-3">Column</th>
                          <th className="py-1.5">Error</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {previewBatch.errorSummary.map((err, idx) => (
                          <tr key={`${err.rowNumber}-${err.field}-${idx}`}>
                            <th scope="row" className="py-1.5 pr-3 font-medium">
                              {err.rowNumber}
                            </th>
                            <td className="py-1.5 pr-3">{err.field}</td>
                            <td className="py-1.5 text-red-700">{err.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {canReadSettings ? (
          <Card>
            <CardHeader>
              <CardTitle id="import-batches-heading">Recent Import Batches</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveTableWrapper headingId="import-batches-heading">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Filename</th>
                      <th className="px-3 py-2">Dataset</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Rows (Valid / Total)</th>
                      <th className="px-3 py-2">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {batches.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                        >
                          No import batches yet.
                        </td>
                      </tr>
                    ) : (
                      batches.map((b) => (
                        <tr key={b.id}>
                          <th
                            scope="row"
                            className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100"
                          >
                            {b.filename}
                          </th>
                          <td className="px-3 py-2">{b.importType}</td>
                          <td className="px-3 py-2">
                            {locale === "MY" ? localizeStatus(b.status) : b.status}
                          </td>
                          <td className="tabular-nums px-3 py-2">
                            {b.validRows} / {b.totalRows}
                          </td>
                          <td className="px-3 py-2">{new Date(b.createdAt).toLocaleString()}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div role="tabpanel" aria-labelledby="tab-historical" hidden={activeTab !== "historical"}>
        <Card>
          <CardHeader>
            <CardTitle>Historical Paper Invoice Entry (FR-22)</CardTitle>
            <CardDescription>
              Preserve original paper invoice number, historical issue date, and pre-go-live settled
              total with optional scanned receipt attachment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!canFinalizeInvoices ? (
              <PermissionDeniedAlert permission="invoices.finalize" />
            ) : (
              <form method="post" onSubmit={handleHistoricalSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="hist-branch">Branch</Label>
                    <select
                      id="hist-branch"
                      name="branchId"
                      className={SELECT_FIELD_CLASSNAME}
                      value={effectiveBranchId}
                      onChange={(e) => setHistBranchId(e.target.value)}
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} — {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="hist-customer">Customer</Label>
                    <select
                      id="hist-customer"
                      name="customerId"
                      className={SELECT_FIELD_CLASSNAME}
                      value={effectiveCustomerId}
                      onChange={(e) => setHistCustomerId(e.target.value)}
                    >
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="hist-orig-no">Original Paper Invoice #</Label>
                    <Input
                      id="hist-orig-no"
                      name="originalInvoiceNumber"
                      required
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="PAPER-2025-104"
                      value={origInvNo}
                      onChange={(e) => setOrigInvNo(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="hist-issued">Historical Issued Date</Label>
                    <Input
                      id="hist-issued"
                      name="issuedAt"
                      type="date"
                      required
                      value={issuedAt}
                      onChange={(e) => setIssuedAt(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="hist-paid">Pre-Go-Live Paid ({currency})</Label>
                    <Input
                      id="hist-paid"
                      name="paidTotal"
                      inputMode="decimal"
                      required
                      value={paidTotal}
                      onChange={(e) => setPaidTotal(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="hist-notes">Notes (optional)</Label>
                    <Input
                      id="hist-notes"
                      name="notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>
                </div>

                <fieldset className="space-y-3 rounded-md border border-slate-200 p-4 dark:border-slate-700">
                  <legend className="px-1 text-xs font-semibold uppercase text-slate-600 dark:text-slate-300">
                    Historical Line Item (Catalog Product Optional)
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="space-y-1.5">
                      <Label htmlFor="hist-product">Catalog Product (optional)</Label>
                      <select
                        id="hist-product"
                        name="lineProductId"
                        className={SELECT_FIELD_CLASSNAME}
                        value={lineProductId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setLineProductId(nextId);
                          const matched = products.find((p) => p.id === nextId);
                          if (matched) {
                            setLineDesc(matched.name);
                            setLineUnitId(matched.baseUnitId);
                            setLinePrice(matched.defaultSellingPrice);
                          }
                        }}
                      >
                        <option value="">(Unmapped Legacy Item)</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="hist-desc">Item Description</Label>
                      <Input
                        id="hist-desc"
                        name="descriptionSnapshot"
                        required
                        placeholder="Legacy Copper Coil"
                        value={lineDesc}
                        onChange={(e) => setLineDesc(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="hist-unit">Unit</Label>
                      <select
                        id="hist-unit"
                        name="lineUnitId"
                        className={SELECT_FIELD_CLASSNAME}
                        value={effectiveUnitId}
                        onChange={(e) => setLineUnitId(e.target.value)}
                      >
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} — {u.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="hist-qty">Quantity</Label>
                      <Input
                        id="hist-qty"
                        name="quantity"
                        inputMode="decimal"
                        required
                        value={lineQty}
                        onChange={(e) => setLineQty(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="hist-price">Unit Price ({currency})</Label>
                      <Input
                        id="hist-price"
                        name="unitPrice"
                        inputMode="decimal"
                        required
                        value={linePrice}
                        onChange={(e) => setLinePrice(e.target.value)}
                      />
                    </div>
                  </div>
                </fieldset>

                <div className="flex flex-wrap items-end gap-3 rounded-md border border-slate-200 p-4 dark:border-slate-700">
                  <div className="space-y-1.5">
                    <Label htmlFor="hist-receipt">
                      Scanned Paper Receipt (optional PDF/PNG/JPEG/WebP)
                    </Label>
                    <Input
                      id="hist-receipt"
                      name="receiptFile"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!receiptFile || uploadReceiptMutation.isPending}
                    onClick={() => {
                      if (receiptFile) uploadReceiptMutation.mutate(receiptFile);
                    }}
                  >
                    {uploadReceiptMutation.isPending ? "Verifying..." : "Upload & Verify Receipt"}
                  </Button>
                  {verifiedAttachmentId ? (
                    <span className="text-xs font-medium text-emerald-700">
                      Attached &amp; verified ({verifiedAttachmentId.slice(0, 8)}...)
                    </span>
                  ) : null}
                </div>

                <Button type="submit" disabled={historicalMutation.isPending}>
                  {historicalMutation.isPending ? "Migrating..." : "Migrate Historical Invoice"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
