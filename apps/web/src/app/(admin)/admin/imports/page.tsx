"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { multiplyMoney, subtractMoney, toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileSpreadsheet, History, Info, ShieldCheck, Upload } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import {
  FilterDropdown,
  isInteractiveRowTarget,
  PageHeader,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
  UploadProgressBar,
} from "@/components/erp-ui";
import { GlassDatePicker } from "@/components/liquid-glass";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import {
  apiClient,
  extractApiErrorMessage,
  formatLocalizedApiError,
  postAuthenticatedFormData,
  toApiClientError,
} from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { uploadPresignedAttachment } from "@/lib/presigned-upload";
import { queryKeys } from "@/lib/query-keys";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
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

const IMPORT_COLUMN_SPECS: Record<
  ImportBatchType,
  {
    readonly requiredColumns: readonly string[];
    readonly optionalColumns: readonly string[];
  }
> = {
  CUSTOMERS: {
    requiredColumns: ["code", "name"],
    optionalColumns: ["name_secondary", "burmese_name", "phone", "credit_limit"],
  },
  PRODUCTS: {
    requiredColumns: ["sku", "name", "base_unit_code", "default_selling_price"],
    optionalColumns: ["name_secondary", "burmese_name", "category_name", "tax_rate"],
  },
  OPENING_STOCK: {
    requiredColumns: ["branch_code", "sku", "quantity_on_hand", "unit_cost"],
    optionalColumns: ["reorder_level", "notes"],
  },
  HISTORICAL_INVOICES: {
    requiredColumns: [
      "original_invoice_number",
      "branch_code",
      "customer_code",
      "issued_at",
      "grand_total",
    ],
    optionalColumns: ["paid_total", "notes"],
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

function ImportsPageFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={4} label={t("actions.loading")} />;
}

export default function AdminImportsPage() {
  return (
    <Suspense fallback={<ImportsPageFallback />}>
      <AdminImportsPageContent />
    </Suspense>
  );
}

function AdminImportsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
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

  const [activeTab, setActiveTab] = useState<TabId>(() =>
    searchParams.get("tab") === "historical" ? "historical" : "excel",
  );
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const listParams = new URLSearchParams();
  if (activeTab === "historical") listParams.set("tab", "historical");
  const currentQueryString = listParams.toString();
  const currentReturnTo = buildReturnTo("/admin/imports", currentQueryString);
  const prevQueryRef = useRef(currentQueryString);

  useEffect(() => {
    if (prevQueryRef.current !== currentQueryString) {
      prevQueryRef.current = currentQueryString;
      router.replace(currentReturnTo, { scroll: false });
    }
  }, [currentQueryString, currentReturnTo, router]);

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
    queryKey: queryKeys.branches.options(session?.tenant?.id),
    enabled: canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
      }
      return data.data;
    },
  });

  const customersQuery = useQuery({
    queryKey: ["imports-customers"],
    enabled: canReadCustomers && activeTab === "historical",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: { query: { page: 1, limit: 100, sortOrder: "desc", includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadCustomers")));
      }
      return data.data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["imports-products"],
    enabled: canReadProducts && activeTab === "historical",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadProducts")));
      }
      return data.data;
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["imports-units"],
    enabled: canReadProducts && activeTab === "historical",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadUnits")));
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
        throw toApiClientError(error, t("imports.loadBatchesError"));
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
  const [batchTypeFilter, setBatchTypeFilter] = useState<"" | ImportBatchType>("");
  const visibleBatches = batchTypeFilter
    ? batches.filter((b) => b.importType === batchTypeFilter)
    : batches;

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
        throw new Error(t("imports.selectFileError"));
      }
      const formData = new FormData();
      formData.append("importType", importType);
      formData.append("file", spreadsheetFile);

      return postAuthenticatedFormData<ImportBatchDto>("/api/v1/imports/excel/preview", formData, {
        fallbackErrorMessage: t("imports.previewFailedError"),
      });
    },
    onSuccess: (batch) => {
      setPreviewBatch(batch);
      setFeedbackError(null);
      setFeedbackSuccess(
        t("imports.previewSuccess", {
          filename: batch.filename,
          validRows: batch.validRows,
          totalRows: batch.totalRows,
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ["import-batches"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(formatLocalizedApiError(err, t, t("imports.previewFailedError")));
    },
  });

  const commitMutation = useMutation({
    mutationFn: async (batchId: string) => {
      const body = { batchId };
      const { data, error } = await apiClient.POST("/api/v1/imports/excel/commit", {
        params: {
          header: { [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey("commit", body) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("imports.commitFailedError")));
      }
      return data;
    },
    onSuccess: (res) => {
      idempotency.clear("commit");
      setPreviewBatch(res.batch);
      setFeedbackError(null);
      setFeedbackSuccess(
        t("imports.commitSuccess", {
          filename: res.batch.filename,
          appliedCount: res.appliedCount,
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ["import-batches"] });
      void queryClient.invalidateQueries({ queryKey: ["imports-customers"] });
      void queryClient.invalidateQueries({ queryKey: ["imports-products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("imports.commitFailedError"));
    },
  });

  const [uploadProgress, setUploadProgress] = useState(0);
  const previewSubmitLock = useSubmitLock();
  const historicalSubmitLock = useSubmitLock();
  const commitSubmitLock = useSubmitLock();

  const uploadReceiptMutation = useMutation({
    mutationFn: async (file: File) => {
      setUploadProgress(0);
      return uploadPresignedAttachment({
        file,
        purpose: "RECEIPT",
        onProgress: setUploadProgress,
        messages: {
          presignFailed: t("imports.presignReceiptError"),
          uploadStatusFailed: (status) => t("imports.storageUploadError", { status }),
          confirmFailed: t("imports.confirmReceiptError"),
        },
      });
    },
    onSuccess: (att) => {
      setVerifiedAttachmentId(att.id);
      setFeedbackError(null);
      setFeedbackSuccess(t("imports.receiptVerifiedSuccess", { filename: att.filename }));
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("imports.receiptVerificationFailedError"),
      );
    },
  });

  const historicalMutation = useMutation({
    mutationFn: async () => {
      const issuedIso = issuedAt.includes("T") ? issuedAt : `${issuedAt}T00:00:00Z`;
      const body = {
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
      };
      const { data, error } = await apiClient.POST("/api/v1/invoices/historical", {
        params: {
          header: { "Idempotency-Key": idempotency.getKey("historical", body) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("imports.migrateInvoiceError")));
      }
      return data;
    },
    onSuccess: (inv) => {
      idempotency.clear("historical");
      setFeedbackError(null);
      setFeedbackSuccess(
        t("imports.migrateInvoiceSuccess", {
          originalNumber: inv.originalInvoiceNumber ?? "",
          invoiceNumber: inv.invoiceNumber ?? "",
          status: localizeStatus(inv.status),
        }),
      );
      setOrigInvNo("");
      setLineDesc("");
      setPaidTotal("0");
      setVerifiedAttachmentId(null);
      setReceiptFile(null);
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("imports.migrateInvoiceError"));
    },
  });

  function handlePreviewSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    triggerLockedMutation(previewSubmitLock, previewMutation.isPending, (release) => {
      previewMutation.mutate(undefined, { onSettled: release });
    });
  }

  function handleHistoricalSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    triggerLockedMutation(historicalSubmitLock, historicalMutation.isPending, (release) => {
      historicalMutation.mutate(undefined, { onSettled: release });
    });
  }

  const excelStep = previewBatch
    ? previewBatch.status === "COMMITTED"
      ? 3
      : 2
    : spreadsheetFile
      ? 2
      : 1;
  const importGuides: Record<ImportBatchType, DatasetGuide> = {
    CUSTOMERS: {
      label: t("imports.guides.customersLabel"),
      ...IMPORT_COLUMN_SPECS.CUSTOMERS,
      tip: t("imports.guides.customersTip"),
    },
    PRODUCTS: {
      label: t("common.products"),
      ...IMPORT_COLUMN_SPECS.PRODUCTS,
      tip: t("imports.guides.productsTip"),
    },
    OPENING_STOCK: {
      label: t("imports.guides.openingStockLabel"),
      ...IMPORT_COLUMN_SPECS.OPENING_STOCK,
      tip: t("imports.guides.openingStockTip"),
    },
    HISTORICAL_INVOICES: {
      label: t("imports.guides.historicalInvoicesLabel"),
      ...IMPORT_COLUMN_SPECS.HISTORICAL_INVOICES,
      tip: t("imports.guides.historicalInvoicesTip"),
    },
  };
  const activeGuide = importGuides[importType];
  const historicalSummary = computeHistoricalVoucherPreview(lineQty, linePrice, paidTotal);
  const selectedHistCustomer = customers.find((c) => c.id === effectiveCustomerId);
  const selectedHistBranch = branches.find((b) => b.id === effectiveBranchId);

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={t("pages.imports.title")}
        subtitle={t("pages.imports.subtitle")}
      />

      <div className="erp-surface-subtle grid divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)] md:grid-cols-3 md:divide-x md:divide-y-0">
        {(
          [
            {
              step: 1,
              title: t("imports.step1Title"),
              desc: t("imports.step1Desc"),
              icon: Upload,
            },
            {
              step: 2,
              title: t("imports.step2Title"),
              desc: t("imports.step2Desc"),
              icon: FileSpreadsheet,
            },
            {
              step: 3,
              title: t("imports.step3Title"),
              desc: t("imports.step3Desc"),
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
                <p className="erp-type-label text-[var(--text-primary)]">{item.title}</p>
                <p className="erp-type-helper-text">{item.desc}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div
        role="tablist"
        aria-label={t("imports.tablistLabel")}
        className="erp-tablist erp-tablist--wrap max-w-full min-w-0 gap-y-1.5"
      >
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
          <span>{t("imports.tabExcel")}</span>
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
          <span>{t("imports.tabHistorical")}</span>
        </button>
      </div>

      {feedbackError ? (
        <Alert variant="destructive" role="status" aria-live="polite">
          <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}
      {feedbackSuccess ? (
        <Alert role="status" aria-live="polite">
          <AlertTitle>{t("status.COMPLETED")}</AlertTitle>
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
              <CardTitle>{t("imports.uploadCardTitle")}</CardTitle>
              <CardDescription>
                {t("imports.uploadCardDescPrefix")}
                <code>name_secondary</code>, <code>burmese_name</code>
                {t("imports.uploadCardDescSuffix")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <form
                method="post"
                onSubmit={handlePreviewSubmit}
                className="grid gap-3 sm:grid-cols-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="import-type">{t("imports.importDatasetLabel")}</Label>
                  <Select
                    id="import-type"
                    name="importType"
                    value={importType}
                    onChange={(e) => setImportType(e.target.value as ImportBatchType)}
                  >
                    <option value="CUSTOMERS">{t("imports.guides.customersLabel")}</option>
                    <option value="PRODUCTS">{t("common.products")}</option>
                    <option value="OPENING_STOCK">{t("imports.guides.openingStockLabel")}</option>
                    <option value="HISTORICAL_INVOICES">
                      {t("imports.guides.historicalInvoicesLabel")}
                    </option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="import-file">{t("imports.spreadsheetFileLabel")}</Label>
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
                    {previewMutation.isPending
                      ? t("imports.validatingButton")
                      : t("imports.previewImportButton")}
                  </Button>
                </div>
              </form>

              {previewBatch ? (
                <div className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="erp-type-subsection-title">
                          {t("imports.previewBatchTitle", { filename: previewBatch.filename })}
                        </p>
                        <StatusBadge status={previewBatch.status} />
                      </div>
                      <p className="erp-type-caption text-[var(--text-secondary)]">
                        {t("imports.previewSummary", {
                          validRows: previewBatch.validRows,
                          totalRows: previewBatch.totalRows,
                          errorCount: previewBatch.errorSummary.length,
                        })}
                      </p>
                    </div>
                    {previewBatch.status === "PREVIEWED" &&
                    previewBatch.errorSummary.length === 0 ? (
                      <Button
                        type="button"
                        disabled={commitMutation.isPending}
                        onClick={() => {
                          const batchId = previewBatch.id;
                          triggerLockedMutation(
                            commitSubmitLock,
                            commitMutation.isPending,
                            (release) => {
                              commitMutation.mutate(batchId, { onSettled: release });
                            },
                          );
                        }}
                      >
                        {commitMutation.isPending
                          ? t("imports.committingButton")
                          : t("imports.commitBatchButton")}
                      </Button>
                    ) : null}
                  </div>

                  {previewBatch.errorSummary.length > 0 ? (
                    <>
                      <h3 id="import-errors-heading" className="sr-only">
                        {t("table.error")}
                      </h3>
                      <ResponsiveTableWrapper headingId="import-errors-heading" mode="stack" flush>
                        <table className="responsive-table">
                          <thead>
                            <tr>
                              <th>{t("imports.colRowNumber")}</th>
                              <th>{t("imports.colColumn")}</th>
                              <th>{t("table.error")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {previewBatch.errorSummary.map((err, idx) => (
                              <tr key={`${err.rowNumber}-${err.field}-${idx}`}>
                                <td
                                  data-label={t("imports.colRowNumber")}
                                  data-stack-primary
                                  className="erp-type-table-cell font-medium"
                                >
                                  {err.rowNumber}
                                </td>
                                <td
                                  data-label={t("imports.colColumn")}
                                  className="erp-type-table-cell font-mono"
                                >
                                  {err.field}
                                </td>
                                <td
                                  data-label={t("table.error")}
                                  className="erp-type-table-cell text-[var(--status-danger-fg)]"
                                >
                                  {err.message}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </ResponsiveTableWrapper>
                    </>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Info className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                <span>{t("imports.columnGuideTitle", { label: activeGuide.label })}</span>
              </CardTitle>
              <CardDescription>{activeGuide.tip}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("imports.requiredColumnsHeading")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeGuide.requiredColumns.map((col) => (
                    <span
                      key={col}
                      className="erp-type-caption rounded-[var(--radius-xs)] border border-transparent bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono font-medium text-[var(--text-secondary)]"
                    >
                      {col}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("imports.optionalColumnsHeading")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeGuide.optionalColumns.map((col) => (
                    <span
                      key={col}
                      className="erp-type-caption rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[var(--text-secondary)]"
                    >
                      {col}
                    </span>
                  ))}
                </div>
              </div>

              <div className="erp-surface-subtle erp-type-helper-text flex items-start gap-2 rounded-[var(--radius-md)] p-2.5 text-[var(--text-secondary)]">
                <ShieldCheck
                  className="mt-0.5 size-3.5 shrink-0 text-[var(--status-success-fg)]"
                  aria-hidden="true"
                />
                <span>{t("imports.securityNote")}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {canReadSettings ? (
          <Card variant="worklist">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle id="import-batches-heading">{t("imports.recentBatchesTitle")}</CardTitle>
              <FilterDropdown<"" | ImportBatchType>
                ariaLabel={t("imports.colDataset")}
                testId="import-batches-dataset-filter"
                value={batchTypeFilter}
                options={[
                  { value: "", label: t("filters.allTypes") },
                  { value: "CUSTOMERS", label: t("imports.guides.customersLabel") },
                  { value: "PRODUCTS", label: t("common.products") },
                  { value: "OPENING_STOCK", label: t("imports.guides.openingStockLabel") },
                  {
                    value: "HISTORICAL_INVOICES",
                    label: t("imports.guides.historicalInvoicesLabel"),
                  },
                ]}
                onChange={setBatchTypeFilter}
              />
            </CardHeader>
            <CardContent className="p-0">
              {batchesQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={4} columns={6} label={t("actions.loading")} />
                </div>
              ) : batchesQuery.isError ? (
                <div className="p-4">
                  <QueryErrorState
                    error={batchesQuery.error}
                    title={t("imports.loadBatchesError")}
                    fallbackMessage={t("imports.loadBatchesError")}
                    isRetrying={batchesQuery.isFetching}
                    onRetry={() => batchesQuery.refetch()}
                    testId="import-batches-error"
                  />
                </div>
              ) : (
                <ResponsiveTableWrapper
                  headingId="import-batches-heading"
                  mode="stack"
                  flush
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("imports.colFilename")}</th>
                        <th>{t("imports.colDataset")}</th>
                        <th>{t("table.status")}</th>
                        <th className="text-end">{t("imports.colRows")}</th>
                        <th>{t("imports.colCreated")}</th>
                        <th className="w-8" aria-label={t("actions.viewDetails")} />
                      </tr>
                    </thead>
                    <tbody>
                      {visibleBatches.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            data-stack-primary
                            className="erp-type-body px-4 py-6 text-center text-[var(--text-muted)]"
                          >
                            {t("imports.noBatchesEmpty")}
                          </td>
                        </tr>
                      ) : (
                        visibleBatches.map((b) => {
                          const batchDetailHref = appendReturnTo(
                            `/admin/imports/${b.id}`,
                            currentReturnTo,
                          );
                          return (
                            <tr
                              key={b.id}
                              className="erp-row-clickable"
                              onClick={(event) => {
                                if (!isInteractiveRowTarget(event.target)) {
                                  router.push(batchDetailHref);
                                }
                              }}
                            >
                              <td
                                data-label={t("imports.colFilename")}
                                data-stack-primary
                                className="erp-type-body-strong"
                              >
                                {b.filename}
                              </td>
                              <td data-label={t("imports.colDataset")}>
                                <span className="erp-type-caption rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[var(--text-secondary)]">
                                  {localizeStatus(b.importType)}
                                </span>
                              </td>
                              <td data-label={t("table.status")}>
                                <StatusBadge status={b.status} />
                              </td>
                              <td
                                data-label={t("imports.colRows")}
                                className="erp-type-table-cell text-end"
                              >
                                {b.validRows} / {b.totalRows}
                              </td>
                              <td
                                data-label={t("imports.colCreated")}
                                className="erp-type-table-cell text-[var(--text-secondary)]"
                              >
                                {formatDisplayDateTime(b.createdAt, locale)}
                              </td>
                              <RowChevronCell
                                label={`${t("actions.viewDetails")}: ${b.filename}`}
                                href={batchDetailHref}
                                dataLabel={t("actions.viewDetails")}
                              />
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div role="tabpanel" aria-labelledby="tab-historical" hidden={activeTab !== "historical"}>
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>{t("imports.historicalTitle")}</CardTitle>
              <CardDescription>{t("imports.historicalDesc")}</CardDescription>
            </CardHeader>
            <CardContent>
              {!canFinalizeInvoices ? (
                <PermissionDeniedAlert permission="invoices.finalize" />
              ) : (
                <form method="post" onSubmit={handleHistoricalSubmit} className="space-y-3.5">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {showBranchSelector ? (
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="hist-branch">{t("table.branch")}</Label>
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
                      <Label htmlFor="hist-customer">{t("table.customer")}</Label>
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
                      <Label htmlFor="hist-orig-no">{t("imports.originalInvoiceNoLabel")}</Label>
                      <Input
                        id="hist-orig-no"
                        name="originalInvoiceNumber"
                        required
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder={t("imports.originalInvoiceNoPlaceholder")}
                        value={origInvNo}
                        onChange={(e) => setOrigInvNo(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="hist-issued">{t("imports.issuedDateLabel")}</Label>
                      <GlassDatePicker
                        id="hist-issued"
                        name="issuedAt"
                        ariaLabel={t("imports.issuedDateLabel")}
                        required
                        value={issuedAt}
                        onChange={setIssuedAt}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="hist-paid">
                        {t("imports.preGoLivePaidLabel", { currency })}
                      </Label>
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
                      <Label htmlFor="hist-notes">{t("common.notesOptional")}</Label>
                      <Input
                        id="hist-notes"
                        name="notes"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </div>
                  </div>

                  <fieldset className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3">
                    <legend className="erp-type-label px-1">{t("imports.lineItemLegend")}</legend>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="hist-product">
                          {t("imports.catalogProductOptionalLabel")}
                        </Label>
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
                          <option value="">{t("imports.unmappedLegacyOption")}</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="hist-desc">{t("imports.itemDescLabel")}</Label>
                        <Input
                          id="hist-desc"
                          name="descriptionSnapshot"
                          required
                          placeholder={t("imports.itemDescPlaceholder")}
                          value={lineDesc}
                          onChange={(e) => setLineDesc(e.target.value)}
                        />
                      </div>

                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="hist-unit">{t("table.unit")}</Label>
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
                        <Label htmlFor="hist-qty">{t("imports.quantityLabel")}</Label>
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
                        <Label htmlFor="hist-price">
                          {t("imports.unitPriceLabel", { currency })}
                        </Label>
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

                  <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3">
                    <div className="flex flex-wrap items-end gap-2.5">
                      <div className="min-w-[min(100%,14rem)] basis-56 flex-1 space-y-1.5">
                        <Label htmlFor="hist-receipt">{t("imports.scannedReceiptLabel")}</Label>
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
                        {uploadReceiptMutation.isPending
                          ? t("actions.verifying")
                          : t("actions.uploadVerifyReceipt")}
                      </Button>
                      {verifiedAttachmentId ? (
                        <span className="erp-type-helper-text font-medium text-[var(--status-success-fg)]">
                          {t("imports.attachedVerifiedText", {
                            id: verifiedAttachmentId.slice(0, 8),
                          })}
                        </span>
                      ) : null}
                    </div>
                    {uploadReceiptMutation.isPending ? (
                      <UploadProgressBar
                        percent={uploadProgress}
                        label={t("actions.uploadingProgress", { percent: uploadProgress })}
                        testId="imports-receipt-upload-progress"
                      />
                    ) : null}
                  </div>

                  <Button type="submit" disabled={historicalMutation.isPending}>
                    {historicalMutation.isPending
                      ? t("imports.migratingButton")
                      : t("imports.migrateButton")}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          <Card className="lg:sticky lg:top-20 lg:col-span-4">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{t("imports.voucherSummaryTitle")}</CardTitle>
                <StatusBadge status="INFO" tone="info" label={t("imports.zeroStockBadge")} />
              </div>
              <CardDescription>{t("imports.voucherSummaryDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="erp-surface-subtle erp-type-caption space-y-1.5 rounded-[var(--radius-md)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">{t("imports.paperRefLabel")}</span>
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {origInvNo.trim() || "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">{t("table.branch")}</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {selectedHistBranch ? `${selectedHistBranch.code}` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">{t("table.customer")}</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {selectedHistCustomer?.name ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">
                    {t("imports.issuedDateSummaryLabel")}
                  </span>
                  <span className="tabular-nums text-[var(--text-primary)]">{issuedAt}</span>
                </div>
              </div>

              <div className="erp-type-caption space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">
                    {t("imports.calculatedLineTotalLabel")}
                  </span>
                  <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                    {historicalSummary
                      ? formatMoneyDisplay(historicalSummary.lineTotal, currencyScale, currency)
                      : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">
                    {t("imports.preGoLivePaidSummaryLabel")}
                  </span>
                  <span className="font-medium text-[var(--status-success-fg)] tabular-nums">
                    {formatMoneyDisplay(paidTotal.trim() || "0", currencyScale, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                  <span className="erp-type-body-strong">{t("imports.migratedOpenArLabel")}</span>
                  <span className="erp-type-financial-amount text-[var(--accent-interactive)]">
                    {historicalSummary
                      ? formatMoneyDisplay(historicalSummary.openBalance, currencyScale, currency)
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="erp-type-caption flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5">
                <span className="text-[var(--text-muted)]">{t("imports.scannedProofLabel")}</span>
                <span
                  className={
                    verifiedAttachmentId
                      ? "font-semibold text-[var(--status-success-fg)]"
                      : "text-[var(--text-muted)]"
                  }
                >
                  {verifiedAttachmentId
                    ? t("imports.verifiedAttachmentReady")
                    : t("imports.optionalLabel")}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
