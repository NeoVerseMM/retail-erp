"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import {
  generateSafeUuid,
  multiplyMoney,
  subtractMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileSpreadsheet, History, Info, ShieldCheck, Upload } from "lucide-react";
import { useState, type FormEvent } from "react";
import { PageHeader, StatusBadge } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { API_BASE_URL, apiClient, extractApiErrorMessage, getInMemoryAccessToken } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type ImportBatchType = components["schemas"]["PreviewImportDto"]["importType"];
type ImportBatchDto = components["schemas"]["ImportBatchResponseDto"];
type TabId = "excel" | "historical";

interface DatasetGuide {
  readonly label: string;
  readonly requiredColumns: readonly string[];
  readonly optionalColumns: readonly string[];
  readonly tip: string;
}

const IMPORT_COLUMN_GUIDES: Record<ImportBatchType, DatasetGuide> = {
  CUSTOMERS: {
    label: "Customers",
    requiredColumns: ["code", "name"],
    optionalColumns: ["name_secondary", "burmese_name", "phone", "credit_limit"],
    tip: "Supports bilingual Unicode names in name_secondary or burmese_name.",
  },
  PRODUCTS: {
    label: "Products",
    requiredColumns: ["sku", "name", "base_unit_code", "default_selling_price"],
    optionalColumns: ["name_secondary", "burmese_name", "category_name", "tax_rate"],
    tip: "Unit prices use exact decimal strings with zero floating-point rounding.",
  },
  OPENING_STOCK: {
    label: "Opening Stock Balances",
    requiredColumns: ["branch_code", "sku", "quantity_on_hand", "unit_cost"],
    optionalColumns: ["reorder_level", "notes"],
    tip: "Initializes FIFO / weighted-average inventory cost per branch cleanly.",
  },
  HISTORICAL_INVOICES: {
    label: "Historical Paper Invoices",
    requiredColumns: [
      "original_invoice_number",
      "branch_code",
      "customer_code",
      "issued_at",
      "grand_total",
    ],
    optionalColumns: ["paid_total", "notes"],
    tip: "Migrates pre-go-live AR balances with zero inventory stock deduction.",
  },
};

function computeHistoricalVoucherPreview(
  qtyInput: string,
  priceInput: string,
  paidInput: string,
): { readonly lineTotal: string; readonly openBalance: string } | null {
  try {
    const qty = toDecimal(qtyInput.trim() || "0");
    const price = toDecimal(priceInput.trim() || "0");
    const paid = toDecimal(paidInput.trim() || "0");
    if (qty.isNegative() || price.isNegative() || paid.isNegative()) {
      return null;
    }
    const lineTotal = multiplyMoney(qty, price);
    const openBalance = subtractMoney(lineTotal, paid);
    return {
      lineTotal,
      openBalance: toDecimal(openBalance).isNegative() ? "0" : openBalance,
    };
  } catch {
    return null;
  }
}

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
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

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

  const branches = filterActiveBranches(branchesQuery.data);
  const showBranchSelector = branches.length > 1;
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
          header: { [IDEMPOTENCY_KEY_HEADER]: generateSafeUuid() },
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
        `Committed batch ${res.batch.filename}: ${res.appliedCount} record(s) imported.`,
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
          header: { "Idempotency-Key": generateSafeUuid() },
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

  const excelStep = previewBatch
    ? previewBatch.status === "COMMITTED"
      ? 3
      : 2
    : spreadsheetFile
      ? 2
      : 1;
  const activeGuide = IMPORT_COLUMN_GUIDES[importType];
  const historicalSummary = computeHistoricalVoucherPreview(lineQty, linePrice, paidTotal);
  const selectedHistCustomer = customers.find((c) => c.id === effectiveCustomerId);
  const selectedHistBranch = branches.find((b) => b.id === effectiveBranchId);

  return (
    <div className="space-y-3.5">
      <PageHeader
        compact
        eyebrow={t.domains.admin}
        title={t.pages.imports.title}
        subtitle={t.pages.imports.subtitle}
      />

      <div className="erp-surface-subtle grid divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)] md:grid-cols-3 md:divide-x md:divide-y-0">
        {(
          [
            {
              step: 1,
              title: "1. Upload & Validate",
              desc: "Max 5 MB UTF-8 .csv or .xlsx · macros blocked",
              icon: Upload,
            },
            {
              step: 2,
              title: "2. Inspect Preview",
              desc: "Verify valid vs flagged rows before committing",
              icon: FileSpreadsheet,
            },
            {
              step: 3,
              title: "3. Commit Atomically",
              desc: "Idempotent batch commit & audit logging",
              icon: CheckCircle2,
            },
          ] as const
        ).map((item) => {
          const StepIcon = item.icon;
          const isCurrentOrDone = activeTab === "excel" && excelStep >= item.step;
          return (
            <div key={item.step} className="flex items-start gap-2.5 px-3.5 py-2.5">
              <span
                className={
                  isCurrentOrDone
                    ? "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-circle)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
                    : "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-circle)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)]"
                }
              >
                <StepIcon className="size-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">{item.title}</p>
                <p className="text-[11px] text-[var(--text-muted)]">{item.desc}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div role="tablist" aria-label="Import and Migration Workflows" className="erp-tablist">
        <button
          type="button"
          role="tab"
          id="tab-excel"
          aria-selected={activeTab === "excel"}
          className="erp-tab"
          onClick={() => setActiveTab("excel")}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setActiveTab("historical");
          }}
        >
          <FileSpreadsheet className="size-4" aria-hidden="true" />
          <span>Excel / CSV Bulk Import</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-historical"
          aria-selected={activeTab === "historical"}
          className="erp-tab"
          onClick={() => setActiveTab("historical")}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setActiveTab("excel");
          }}
        >
          <History className="size-4" aria-hidden="true" />
          <span>Historical Paper Invoice Migration</span>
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
        className="space-y-4"
      >
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Upload &amp; Preview Spreadsheet (.xlsx / .csv)</CardTitle>
              <CardDescription>
                Formulas and macros (.xlsm/.xlsb) are strictly rejected. Optional bilingual columns
                (<code>name_secondary</code>, <code>burmese_name</code>) are supported for Products
                and Customers. Preview validates all rows before full import commit.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <form
                method="post"
                onSubmit={handlePreviewSubmit}
                className="grid gap-3 sm:grid-cols-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="import-type">Import dataset</Label>
                  <Select
                    id="import-type"
                    name="importType"
                    value={importType}
                    onChange={(e) => setImportType(e.target.value as ImportBatchType)}
                  >
                    <option value="CUSTOMERS">Customers</option>
                    <option value="PRODUCTS">Products</option>
                    <option value="OPENING_STOCK">Opening Stock Balances</option>
                    <option value="HISTORICAL_INVOICES">Historical Paper Invoices</option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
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
                <div className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[var(--text-primary)]">
                          Preview: {previewBatch.filename}
                        </p>
                        <StatusBadge
                          status={previewBatch.status}
                          label={
                            locale === "MY"
                              ? localizeStatus(previewBatch.status)
                              : previewBatch.status
                          }
                        />
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                        Valid rows: {previewBatch.validRows} / {previewBatch.totalRows} · Errors:{" "}
                        {previewBatch.errorSummary.length}
                      </p>
                    </div>
                    {previewBatch.status === "PREVIEWED" &&
                    previewBatch.errorSummary.length === 0 ? (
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
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th>Row #</th>
                            <th>Column</th>
                            <th>Error</th>
                          </tr>
                        </thead>
                        <tbody>
                          {previewBatch.errorSummary.map((err, idx) => (
                            <tr key={`${err.rowNumber}-${err.field}-${idx}`}>
                              <th scope="row" className="font-medium">
                                {err.rowNumber}
                              </th>
                              <td className="font-mono text-xs">{err.field}</td>
                              <td className="text-[var(--status-danger-fg)]">{err.message}</td>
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

          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Info className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                <span>Column Guide · {activeGuide.label}</span>
              </CardTitle>
              <CardDescription>{activeGuide.tip}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="space-y-1.5">
                <p className="font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Required Columns
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeGuide.requiredColumns.map((col) => (
                    <span
                      key={col}
                      className="rounded-[var(--radius-xs)] border border-transparent bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      {col}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Optional / Bilingual Columns
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeGuide.optionalColumns.map((col) => (
                    <span
                      key={col}
                      className="rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                    >
                      {col}
                    </span>
                  ))}
                </div>
              </div>

              <div className="erp-surface-subtle flex items-start gap-2 rounded-[var(--radius-md)] p-2.5 text-[11px] text-[var(--text-secondary)]">
                <ShieldCheck
                  className="mt-0.5 size-3.5 shrink-0 text-[var(--status-success-fg)]"
                  aria-hidden="true"
                />
                <span>
                  Formula injection, macro workbooks, and malformed UTF-8 headers are automatically
                  rejected during server preview.
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {canReadSettings ? (
          <Card variant="worklist">
            <CardHeader>
              <CardTitle id="import-batches-heading">Recent Import Batches</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ResponsiveTableWrapper
                headingId="import-batches-heading"
                className="erp-table-flush"
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>Filename</th>
                      <th>Dataset</th>
                      <th>Status</th>
                      <th className="text-end">Rows (Valid / Total)</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-[var(--text-muted)]">
                          No import batches yet.
                        </td>
                      </tr>
                    ) : (
                      batches.map((b) => (
                        <tr key={b.id}>
                          <th scope="row" className="font-medium text-[var(--text-primary)]">
                            {b.filename}
                          </th>
                          <td>
                            <span className="rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                              {b.importType}
                            </span>
                          </td>
                          <td>
                            <StatusBadge
                              status={b.status}
                              label={locale === "MY" ? localizeStatus(b.status) : b.status}
                            />
                          </td>
                          <td className="text-end tabular-nums">
                            {b.validRows} / {b.totalRows}
                          </td>
                          <td className="text-xs text-[var(--text-secondary)] tabular-nums">
                            {new Date(b.createdAt).toLocaleString()}
                          </td>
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
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Historical Paper Invoice Entry (FR-22)</CardTitle>
              <CardDescription>
                Preserve original paper invoice number, historical issue date, and pre-go-live
                settled total with optional scanned receipt attachment.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!canFinalizeInvoices ? (
                <PermissionDeniedAlert permission="invoices.finalize" />
              ) : (
                <form method="post" onSubmit={handleHistoricalSubmit} className="space-y-3.5">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {showBranchSelector ? (
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="hist-branch">Branch</Label>
                        <Select
                          id="hist-branch"
                          name="branchId"
                          value={effectiveBranchId}
                          onChange={(e) => setHistBranchId(e.target.value)}
                        >
                          {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.code} — {b.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ) : null}

                    <div className="min-w-0 space-y-1.5">
                      <Label htmlFor="hist-customer">Customer</Label>
                      <Select
                        id="hist-customer"
                        name="customerId"
                        value={effectiveCustomerId}
                        onChange={(e) => setHistCustomerId(e.target.value)}
                      >
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                          </option>
                        ))}
                      </Select>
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

                  <fieldset className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3">
                    <legend className="px-1 text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                      Historical Line Item (Catalog Product Optional)
                    </legend>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="hist-product">Catalog Product (optional)</Label>
                        <Select
                          id="hist-product"
                          name="lineProductId"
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
                        </Select>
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

                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="hist-unit">Unit</Label>
                        <Select
                          id="hist-unit"
                          name="lineUnitId"
                          value={effectiveUnitId}
                          onChange={(e) => setLineUnitId(e.target.value)}
                        >
                          {units.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.code} — {u.name}
                            </option>
                          ))}
                        </Select>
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

                  <div className="erp-surface-subtle flex flex-wrap items-end gap-2.5 rounded-[var(--radius-md)] p-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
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
                      <span className="text-xs font-medium text-[var(--status-success-fg)]">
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

          <Card className="lg:sticky lg:top-20 lg:col-span-4">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm">Historical Voucher Summary</CardTitle>
                <span className="rounded-[var(--radius-pill)] bg-[var(--status-info-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-info-fg)]">
                  Zero Stock Deduction
                </span>
              </div>
              <CardDescription>
                Pre-go-live AR ledger posting without mutating branch stock on hand.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Paper Ref</span>
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {origInvNo.trim() || "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Branch</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {selectedHistBranch ? `${selectedHistBranch.code}` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Customer</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {selectedHistCustomer?.name ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Issued Date</span>
                  <span className="tabular-nums text-[var(--text-primary)]">{issuedAt}</span>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Calculated Line Total</span>
                  <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                    {historicalSummary
                      ? formatMoneyDisplay(historicalSummary.lineTotal, currencyScale, currency)
                      : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Pre-Go-Live Paid</span>
                  <span className="font-medium text-[var(--status-success-fg)] tabular-nums">
                    {formatMoneyDisplay(paidTotal.trim() || "0", currencyScale, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Migrated Open AR Balance
                  </span>
                  <span className="text-sm font-bold text-[var(--accent-interactive)] tabular-nums">
                    {historicalSummary
                      ? formatMoneyDisplay(historicalSummary.openBalance, currencyScale, currency)
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5">
                <span className="text-[var(--text-muted)]">Scanned Proof</span>
                <span
                  className={
                    verifiedAttachmentId
                      ? "font-semibold text-[var(--status-success-fg)]"
                      : "text-[var(--text-muted)]"
                  }
                >
                  {verifiedAttachmentId ? "Verified attachment ready" : "Optional"}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
