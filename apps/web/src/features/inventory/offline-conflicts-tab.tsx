"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, ExternalLink, Sliders } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type MouseEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterDropdown,
  isInteractiveRowTarget,
  QuantityDisplay,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/i18n-provider";
import {
  apiClient,
  extractApiErrorRequestId,
  formatLocalizedApiError,
  toApiClientError,
} from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { queryKeys } from "@/lib/query-keys";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import {
  buildStockAdjustmentQuickLink,
  buildStockCountQuickLink,
  createResolveConflictSchema,
  formatConflictProductName,
  getConflictStatusTone,
  isLateOfflineSyncConflict,
  isNegativeDecimalValue,
  OFFLINE_CONFLICT_NOTE_MAX_LENGTH,
  resolveConflictInvoiceHref,
  type OfflineConflictStatusFilter,
  type OfflineSyncConflictItem,
  type ResolveConflictFormValues,
} from "./offline-conflicts-helpers";

type BranchRow = components["schemas"]["BranchItemDto"];

export interface OfflineConflictsTabProps {
  readonly branchFilter: string;
  readonly returnTo: string;
  readonly quantityScale: number;
  readonly activeBranches?: readonly BranchRow[];
  readonly onBranchFilterChange?: (branchId: string) => void;
  readonly showBranchFilter?: boolean;
  readonly onNavigateToTab?: (tab: "counts" | "adjustments", branchId: string) => void;
}

export interface OfflineConflictDetailModalProps {
  readonly conflict: OfflineSyncConflictItem | null;
  readonly returnTo: string;
  readonly quantityScale: number;
  readonly canAdjust: boolean;
  readonly canManageCounts: boolean;
  readonly canReadInvoices: boolean;
  readonly isPending: boolean;
  readonly resolveError: unknown;
  readonly onClose: () => void;
  readonly onSubmitResolve: (values: ResolveConflictFormValues) => void;
  readonly onNavigateToTab?: (tab: "counts" | "adjustments", branchId: string) => void;
}

function isPlainLeftClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function OfflineConflictDetailModal({
  conflict,
  returnTo,
  quantityScale,
  canAdjust,
  canManageCounts,
  canReadInvoices,
  isPending,
  resolveError,
  onClose,
  onSubmitResolve,
  onNavigateToTab,
}: OfflineConflictDetailModalProps) {
  const { locale, t } = useI18n();

  const resolveSchema = useMemo(
    () =>
      createResolveConflictSchema({
        noteMinError: t("inventory.offlineConflicts.validation.noteMin"),
        noteMaxError: t("inventory.offlineConflicts.validation.noteMax"),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<ResolveConflictFormValues>({
    resolver: zodResolver(resolveSchema),
    defaultValues: { resolutionNote: "" },
  });

  const watchedNote = useWatch({ control, name: "resolutionNote" }) ?? "";

  const invoiceHref = conflict ? resolveConflictInvoiceHref(conflict, returnTo) : null;
  const stockCountHref = conflict ? buildStockCountQuickLink(conflict.branchId) : "";
  const adjustmentHref = conflict
    ? buildStockAdjustmentQuickLink(conflict, returnTo, canAdjust)
    : "";

  const resolveErrorMessage = resolveError
    ? formatLocalizedApiError(resolveError, t, t("inventory.offlineConflicts.errors.resolve"))
    : null;
  const resolveErrorRequestId = resolveError ? extractApiErrorRequestId(resolveError) : undefined;

  return (
    <ModalDialog
      open={Boolean(conflict)}
      onClose={onClose}
      title={
        conflict && conflict.status === "OPEN" && canAdjust
          ? t("inventory.offlineConflicts.modal.resolveTitle")
          : t("inventory.offlineConflicts.modal.inspectTitle")
      }
      description={
        conflict
          ? `${conflict.sku} · ${formatConflictProductName(conflict.productName)}`
          : undefined
      }
      testId="offline-conflict-detail-modal"
      maxWidthClassName="max-w-xl"
    >
      {conflict ? (
        <div className="space-y-4">
          <DetailSummaryGrid>
            <DetailField
              label={t("table.product")}
              fullWidth
              value={
                <p className="font-medium text-[var(--text-primary)]">
                  {formatConflictProductName(conflict.productName)}
                </p>
              }
            />
            <DetailField label={t("table.sku")} value={conflict.sku} mono />
            <DetailField
              label={t("table.branch")}
              value={`${conflict.branchCode} — ${conflict.branchName}`}
            />
            <DetailField
              label={t("inventory.offlineConflicts.fields.offlineReceipt")}
              value={conflict.offlineReceiptNumber}
              mono
            />
            <DetailField
              label={t("inventory.offlineConflicts.fields.serverInvoice")}
              value={
                conflict.invoiceNumber && invoiceHref && canReadInvoices ? (
                  <Link
                    href={invoiceHref}
                    className="font-mono font-semibold text-[var(--accent-interactive)] hover:underline"
                  >
                    {conflict.invoiceNumber}
                  </Link>
                ) : (
                  <span className="font-mono">{conflict.invoiceNumber ?? "—"}</span>
                )
              }
            />
            <DetailField label={t("pos.saleNumberCol")} value={conflict.saleNumber} mono />
            <DetailField
              label={t("inventory.offlineConflicts.fields.conflictType")}
              value={<StatusBadge status={conflict.conflictType} />}
            />
            <DetailField
              label={t("table.status")}
              value={
                <StatusBadge
                  status={conflict.status}
                  tone={getConflictStatusTone(conflict.status)}
                />
              }
            />
            <DetailField
              label={t("platform.colTimestamp")}
              value={formatDisplayDateTime(conflict.createdAt, locale)}
            />
            <DetailField
              label={t("inventory.offlineConflicts.fields.availableBefore")}
              value={
                <QuantityDisplay
                  value={conflict.availableBeforeBaseQty}
                  scale={quantityScale}
                  unitCode={conflict.baseUnitCode}
                />
              }
            />
            <DetailField
              label={t("inventory.offlineConflicts.fields.requestedQty")}
              value={
                <QuantityDisplay
                  value={conflict.requestedBaseQty}
                  scale={quantityScale}
                  unitCode={conflict.baseUnitCode}
                />
              }
            />
            <DetailField
              label={t("table.balanceAfter")}
              value={
                <QuantityDisplay
                  value={conflict.balanceAfterBaseQty}
                  scale={quantityScale}
                  unitCode={conflict.baseUnitCode}
                  className={
                    isNegativeDecimalValue(conflict.balanceAfterBaseQty)
                      ? "font-semibold text-[var(--status-danger-fg)]"
                      : undefined
                  }
                />
              }
            />
            <DetailField
              label={t("inventory.offlineConflicts.fields.shortfallQty")}
              value={
                <QuantityDisplay
                  value={conflict.shortfallBaseQty}
                  scale={quantityScale}
                  unitCode={conflict.baseUnitCode}
                  className="font-semibold text-[var(--status-danger-fg)]"
                />
              }
            />
            {conflict.status === "RESOLVED" ? (
              <>
                <DetailField
                  label={t("inventory.offlineConflicts.fields.resolvedAt")}
                  value={
                    conflict.resolvedAt ? formatDisplayDateTime(conflict.resolvedAt, locale) : "—"
                  }
                />
                <DetailField
                  label={t("inventory.offlineConflicts.fields.resolvedBy")}
                  value={conflict.resolvedById ?? "—"}
                  mono
                />
                <DetailField
                  label={t("inventory.offlineConflicts.fields.resolutionNote")}
                  fullWidth
                  value={conflict.resolutionNote ?? "—"}
                />
              </>
            ) : null}
          </DetailSummaryGrid>

          {canManageCounts || canAdjust || (canReadInvoices && Boolean(invoiceHref)) ? (
            <DetailActionSection
              title={t("inventory.offlineConflicts.modal.reconcileActionsTitle")}
            >
              {conflict.status === "OPEN" ? (
                <p className="erp-type-helper-text w-full text-[var(--text-secondary)]">
                  {t("inventory.offlineConflicts.modal.reconcileHint")}
                </p>
              ) : null}
              {canManageCounts || canAdjust ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  data-testid="offline-conflict-start-count-link"
                >
                  <Link
                    href={stockCountHref}
                    onClick={(event) => {
                      if (onNavigateToTab && isPlainLeftClick(event)) {
                        event.preventDefault();
                        const targetBranchId = conflict.branchId;
                        onClose();
                        onNavigateToTab("counts", targetBranchId);
                      }
                    }}
                  >
                    <ClipboardCheck className="size-3.5" aria-hidden="true" />
                    <span>{t("inventory.offlineConflicts.actions.startStockCount")}</span>
                  </Link>
                </Button>
              ) : null}
              {canAdjust ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  data-testid="offline-conflict-create-adjustment-link"
                >
                  <Link href={adjustmentHref}>
                    <Sliders className="size-3.5" aria-hidden="true" />
                    <span>{t("inventory.offlineConflicts.actions.createAdjustment")}</span>
                  </Link>
                </Button>
              ) : null}
              {canReadInvoices && invoiceHref ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  data-testid="offline-conflict-open-invoice-link"
                >
                  <Link href={invoiceHref}>
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    <span>{t("inventory.offlineConflicts.actions.openInvoice")}</span>
                  </Link>
                </Button>
              ) : null}
            </DetailActionSection>
          ) : null}

          {conflict.status === "OPEN" ? (
            canAdjust ? (
              <form onSubmit={handleSubmit(onSubmitResolve)} className="space-y-3" noValidate>
                {resolveErrorMessage ? (
                  <Alert variant="destructive" data-testid="offline-conflict-resolve-error">
                    <AlertTitle>{t("inventory.offlineConflicts.errors.resolveTitle")}</AlertTitle>
                    <AlertDescription>
                      {resolveErrorMessage}
                      {resolveErrorRequestId ? (
                        <span className="erp-type-caption mt-1 block font-mono opacity-80">
                          {resolveErrorRequestId}
                        </span>
                      ) : null}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Label htmlFor="offline-conflict-resolution-note">
                      {t("inventory.offlineConflicts.modal.noteLabel")}
                    </Label>
                    <span className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                      {t("inventory.offlineConflicts.modal.charCount", {
                        count: watchedNote.trim().length,
                        max: OFFLINE_CONFLICT_NOTE_MAX_LENGTH,
                      })}
                    </span>
                  </div>
                  <Textarea
                    id="offline-conflict-resolution-note"
                    data-testid="offline-conflict-resolution-note"
                    rows={3}
                    maxLength={OFFLINE_CONFLICT_NOTE_MAX_LENGTH}
                    placeholder={t("inventory.offlineConflicts.modal.notePlaceholder")}
                    helperText={t("inventory.offlineConflicts.modal.noteHelper")}
                    errorText={errors.resolutionNote?.message}
                    invalid={Boolean(errors.resolutionNote)}
                    disabled={isPending}
                    {...register("resolutionNote")}
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isPending}
                    onClick={onClose}
                  >
                    {t("common.cancel")}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    data-testid="confirm-resolve-offline-conflict"
                    disabled={isPending}
                  >
                    {isPending
                      ? t("inventory.offlineConflicts.actions.resolving")
                      : t("inventory.offlineConflicts.actions.markResolved")}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <p className="erp-type-helper-text rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] px-3 py-2 text-[var(--text-secondary)]">
                  {t("inventory.offlineConflicts.modal.adjustPermissionRequired")}
                </p>
                <div className="flex justify-end">
                  <Button type="button" variant="outline" size="sm" onClick={onClose}>
                    {t("common.close")}
                  </Button>
                </div>
              </div>
            )
          ) : (
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                {t("common.close")}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </ModalDialog>
  );
}

export function OfflineConflictsTab({
  branchFilter,
  returnTo,
  quantityScale,
  activeBranches = [],
  onBranchFilterChange,
  showBranchFilter = false,
  onNavigateToTab,
}: OfflineConflictsTabProps) {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("inventory.read");
  const canAdjust = hasPermission("inventory.adjust");
  const canManageCounts = hasPermission("inventory.count.manage");
  const canReadInvoices = hasPermission("invoices.read");

  const [statusFilter, setStatusFilter] = useState<OfflineConflictStatusFilter>("OPEN");
  const filterKey = `${branchFilter}::${statusFilter}`;
  const [pageState, setPageState] = useState<{ readonly key: string; readonly page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;

  const [selectedConflict, setSelectedConflict] = useState<OfflineSyncConflictItem | null>(null);
  const [resolveError, setResolveError] = useState<unknown>(null);
  const submitLock = useSubmitLock();

  const conflictsQuery = useQuery({
    queryKey: queryKeys.offlineConflicts.list(session?.tenant?.id, {
      branchId: branchFilter || undefined,
      status: statusFilter || undefined,
      page,
    }),
    enabled: canRead,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/sales/offline-conflicts", {
        params: {
          query: {
            page,
            limit: 25,
            sortOrder: "desc",
            ...(branchFilter ? { branchId: branchFilter } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("inventory.offlineConflicts.errors.load"), response.status);
      }
      return data;
    },
  });

  const resolveMutation = useMutation({
    mutationFn: async (payload: { readonly id: string; readonly resolutionNote: string }) => {
      const { data, error, response } = await apiClient.POST(
        "/api/v1/sales/offline-conflicts/{id}/resolve",
        {
          params: { path: { id: payload.id } },
          body: { resolutionNote: payload.resolutionNote },
        },
      );
      if (error || !data) {
        throw toApiClientError(
          error,
          t("inventory.offlineConflicts.errors.resolve"),
          response.status,
        );
      }
      return data;
    },
    onSuccess: (resolved) => {
      setResolveError(null);
      setSelectedConflict(null);
      pushToast({
        title: t("inventory.offlineConflicts.resolvedToast", {
          sku: resolved.sku,
          receipt: resolved.offlineReceiptNumber,
        }),
        variant: "success",
      });
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["offline-conflicts"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory-balances"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory-movements"] }),
      ]);
    },
    onError: (err) => {
      setResolveError(err);
      const parsed = toApiClientError(err, t("inventory.offlineConflicts.errors.resolve"));
      if (parsed.statusCode === 409 || parsed.code === "OFFLINE_SYNC_CONFLICT_ALREADY_RESOLVED") {
        void queryClient.invalidateQueries({ queryKey: ["offline-conflicts"] });
      }
    },
  });

  function updatePage(nextPage: number): void {
    setPageState({ key: filterKey, page: Math.max(1, nextPage) });
  }

  function openConflictModal(conflict: OfflineSyncConflictItem): void {
    setSelectedConflict(conflict);
    setResolveError(null);
  }

  function closeConflictModal(): void {
    if (resolveMutation.isPending) {
      return;
    }
    setSelectedConflict(null);
    setResolveError(null);
  }

  function handleResolveSubmit(values: ResolveConflictFormValues): void {
    if (!selectedConflict || selectedConflict.status !== "OPEN" || !canAdjust) {
      return;
    }
    setResolveError(null);
    triggerLockedMutation(submitLock, resolveMutation.isPending, (release) => {
      resolveMutation.mutate(
        {
          id: selectedConflict.id,
          resolutionNote: values.resolutionNote,
        },
        { onSettled: release },
      );
    });
  }

  if (!canRead) {
    return (
      <div className="p-4">
        <PermissionDeniedAlert permission="inventory.read" />
      </div>
    );
  }

  const rows = conflictsQuery.data?.data ?? [];
  const meta = conflictsQuery.data?.meta;

  const statusOptions: readonly {
    readonly value: OfflineConflictStatusFilter;
    readonly label: string;
  }[] = [
    { value: "OPEN", label: t("status.OPEN") },
    { value: "RESOLVED", label: t("status.RESOLVED") },
    { value: "", label: t("filters.all") },
  ];

  return (
    <div data-testid="offline-conflicts-tab">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <FilterDropdown<OfflineConflictStatusFilter>
            id="inv-offline-conflicts-status-filter"
            ariaLabel={t("inventory.offlineConflicts.filters.statusAria")}
            testId="inv-offline-conflicts-status-filter"
            defaultValue="OPEN"
            value={statusFilter}
            options={statusOptions}
            onChange={(nextStatus) => {
              setStatusFilter(nextStatus);
              setPageState({ key: `${branchFilter}::${nextStatus}`, page: 1 });
            }}
          />
          {showBranchFilter && activeBranches.length > 1 && onBranchFilterChange ? (
            <FilterDropdown
              id="inv-offline-conflicts-branch-filter"
              ariaLabel={t("table.branch")}
              testId="inv-offline-conflicts-branch-filter"
              value={branchFilter}
              options={[
                { value: "", label: t("common.allBranches") },
                ...activeBranches.map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} — ${branch.name}`,
                })),
              ]}
              onChange={(nextBranch) => {
                onBranchFilterChange(nextBranch);
                setPageState({ key: `${nextBranch}::${statusFilter}`, page: 1 });
              }}
            />
          ) : null}
        </div>
        <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
          {t("inventory.offlineConflicts.recordsCount", {
            count: meta?.totalItems ?? rows.length,
          })}
        </p>
      </div>

      {conflictsQuery.isLoading ? (
        <div className="p-4">
          <TableSkeleton rows={5} columns={7} label={t("actions.loading")} />
        </div>
      ) : conflictsQuery.isError ? (
        <div className="p-4">
          <QueryErrorState
            error={conflictsQuery.error}
            title={t("inventory.offlineConflicts.errors.loadTitle")}
            fallbackMessage={t("inventory.offlineConflicts.errors.load")}
            isRetrying={conflictsQuery.isFetching}
            onRetry={() => conflictsQuery.refetch()}
            testId="offline-conflicts-error"
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={
              statusFilter === "OPEN"
                ? t("inventory.offlineConflicts.empty.openTitle")
                : t("inventory.offlineConflicts.empty.filteredTitle")
            }
            description={
              statusFilter === "OPEN"
                ? t("inventory.offlineConflicts.empty.openDesc")
                : t("emptyStates.tryDifferentFilter")
            }
          />
        </div>
      ) : (
        <>
          <h2 id="offline-conflicts-heading" className="sr-only">
            {t("inventory.offlineConflicts.heading")}
          </h2>
          <ResponsiveTableWrapper
            headingId="offline-conflicts-heading"
            mode="stack"
            stackBelow="lg"
            flush
            stickyHeader
          >
            <table className="responsive-table">
              <thead>
                <tr>
                  <th className="min-w-[160px]">{t("table.product")}</th>
                  <th className="min-w-[120px]">{t("table.branch")}</th>
                  <th className="min-w-[165px]">
                    {t("inventory.offlineConflicts.headers.receiptInvoice")}
                  </th>
                  <th className="min-w-[215px] text-end">
                    {t("inventory.offlineConflicts.headers.stockImpact")}
                  </th>
                  <th className="min-w-[100px]">{t("table.status")}</th>
                  <th className="min-w-[130px]">{t("platform.colTimestamp")}</th>
                  <th className="min-w-[96px] text-end">{t("table.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((conflict) => {
                  const productName = formatConflictProductName(conflict.productName);
                  const invoiceHref = resolveConflictInvoiceHref(conflict, returnTo);
                  const isLateSync = isLateOfflineSyncConflict(conflict.conflictType);
                  const isNegativeAfter = isNegativeDecimalValue(conflict.balanceAfterBaseQty);
                  const canResolveRow = conflict.status === "OPEN" && canAdjust;

                  return (
                    <tr
                      key={conflict.id}
                      className="erp-row-clickable"
                      data-selected={selectedConflict?.id === conflict.id ? "true" : undefined}
                      data-testid={`offline-conflict-row-${conflict.id}`}
                      onClick={(event) => {
                        if (!isInteractiveRowTarget(event.target)) {
                          openConflictModal(conflict);
                        }
                      }}
                    >
                      <td
                        data-label={t("table.product")}
                        data-stack-primary
                        className="min-w-[160px] max-w-[260px]"
                      >
                        <div className="min-w-0">
                          <p
                            className="erp-cell-clamp font-medium text-[var(--text-primary)]"
                            title={productName}
                          >
                            {productName}
                          </p>
                          <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                            {conflict.sku}
                          </p>
                        </div>
                      </td>

                      <td data-label={t("table.branch")} className="min-w-[120px] max-w-[200px]">
                        <div className="min-w-0">
                          <p className="erp-cell-clamp text-[var(--text-primary)]">
                            {conflict.branchName}
                          </p>
                          <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                            {conflict.branchCode}
                          </p>
                        </div>
                      </td>

                      <td
                        data-label={t("inventory.offlineConflicts.headers.receiptInvoice")}
                        className="min-w-[165px]"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {conflict.invoiceNumber && invoiceHref && canReadInvoices ? (
                              <Link
                                href={invoiceHref}
                                data-testid={`offline-conflict-invoice-link-${conflict.id}`}
                                className="erp-type-table-cell font-mono font-semibold text-[var(--accent-interactive)] hover:underline"
                              >
                                {conflict.invoiceNumber}
                              </Link>
                            ) : (
                              <span className="erp-type-table-cell font-mono font-semibold text-[var(--text-primary)]">
                                {conflict.invoiceNumber ?? conflict.saleNumber}
                              </span>
                            )}
                            {isLateSync ? <StatusBadge status="LATE_OFFLINE_SYNC" /> : null}
                          </div>
                          <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                            {conflict.offlineReceiptNumber}
                          </p>
                        </div>
                      </td>

                      <td
                        data-label={t("inventory.offlineConflicts.headers.stockImpact")}
                        className="text-end whitespace-nowrap"
                      >
                        <div className="flex flex-col items-end gap-0.5">
                          <div className="erp-type-table-cell inline-flex items-center gap-1 font-semibold text-[var(--status-danger-fg)] tabular-nums">
                            <span>{t("inventory.offlineConflicts.impact.shortfall")}:</span>
                            <QuantityDisplay
                              value={conflict.shortfallBaseQty}
                              scale={quantityScale}
                              unitCode={conflict.baseUnitCode}
                            />
                          </div>
                          <div className="erp-type-caption flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-[var(--text-secondary)] tabular-nums">
                            <span>
                              {t("inventory.offlineConflicts.impact.availableShort")}{" "}
                              <QuantityDisplay
                                value={conflict.availableBeforeBaseQty}
                                scale={quantityScale}
                              />
                            </span>
                            <span>
                              {t("inventory.offlineConflicts.impact.requestedShort")}{" "}
                              <QuantityDisplay
                                value={conflict.requestedBaseQty}
                                scale={quantityScale}
                              />
                            </span>
                            <span
                              className={
                                isNegativeAfter
                                  ? "font-medium text-[var(--status-danger-fg)]"
                                  : undefined
                              }
                            >
                              {t("inventory.offlineConflicts.impact.afterShort")}{" "}
                              <QuantityDisplay
                                value={conflict.balanceAfterBaseQty}
                                scale={quantityScale}
                              />
                            </span>
                          </div>
                        </div>
                      </td>

                      <td data-label={t("table.status")}>
                        <StatusBadge
                          status={conflict.status}
                          tone={getConflictStatusTone(conflict.status)}
                        />
                      </td>

                      <td
                        data-label={t("platform.colTimestamp")}
                        className="erp-type-table-cell whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                      >
                        {formatDisplayDateTime(conflict.createdAt, locale)}
                      </td>

                      <td
                        data-label={t("table.actions")}
                        className="text-end whitespace-nowrap"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`offline-conflict-action-${conflict.id}`}
                          aria-haspopup="dialog"
                          onClick={() => openConflictModal(conflict)}
                        >
                          {canResolveRow
                            ? t("inventory.offlineConflicts.actions.resolve")
                            : t("actions.inspect")}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ResponsiveTableWrapper>

          {meta && meta.totalPages > 1 ? (
            <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
              <span className="tabular-nums">
                {t("inventory.pagination.conflictsPageSummary", {
                  page: meta.page,
                  totalPages: meta.totalPages,
                  totalItems: meta.totalItems,
                })}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!meta.hasPreviousPage}
                  onClick={() => updatePage(page - 1)}
                >
                  {t("pagination.previous")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!meta.hasNextPage}
                  onClick={() => updatePage(page + 1)}
                >
                  {t("pagination.next")}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <OfflineConflictDetailModal
        key={selectedConflict?.id ?? "closed"}
        conflict={selectedConflict}
        returnTo={returnTo}
        quantityScale={quantityScale}
        canAdjust={canAdjust}
        canManageCounts={canManageCounts}
        canReadInvoices={canReadInvoices}
        isPending={resolveMutation.isPending}
        resolveError={resolveError}
        onClose={closeConflictModal}
        onSubmitResolve={handleResolveSubmit}
        onNavigateToTab={onNavigateToTab}
      />
    </div>
  );
}
