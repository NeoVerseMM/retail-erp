"use client";

import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

function ImportBatchDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />;
}

export default function ImportBatchDetailPage() {
  return (
    <Suspense fallback={<ImportBatchDetailFallback />}>
      <ImportBatchDetailContent />
    </Suspense>
  );
}

function ImportBatchDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const rawId = params?.id;
  const batchId = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/imports");
  const canReadSettings = hasPermission("settings.read");

  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const batchQuery = useQuery({
    queryKey: ["import-batch-detail", batchId],
    enabled: canReadSettings && Boolean(batchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/imports/excel/{batchId}", {
        params: { path: { batchId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("imports.loadBatchesError")));
      }
      return data;
    },
  });

  const commitMutation = useMutation({
    mutationFn: async (targetBatchId: string) => {
      const body = { batchId: targetBatchId };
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
      setFeedbackError(null);
      const message = t("imports.commitSuccess", {
        filename: res.batch.filename,
        appliedCount: res.appliedCount,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void batchQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["import-batches"] });
      void queryClient.invalidateQueries({ queryKey: ["imports-customers"] });
      void queryClient.invalidateQueries({ queryKey: ["imports-products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("imports.commitFailedError"));
    },
  });

  const batch = batchQuery.data;
  const canCommit =
    Boolean(batch) && batch?.status === "PREVIEWED" && (batch.errorSummary?.length ?? 0) === 0;

  const breadcrumbs = [
    { label: t("pages.imports.title"), href: returnTo },
    { label: batch ? batch.filename : t("detailNav.importBatchDetails") },
  ];

  if (!canReadSettings) {
    return (
      <div className="space-y-3" data-testid="import-batch-detail-page">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("detailNav.importBatchDetails")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.imports.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="settings.read" />
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="import-batch-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={batch ? batch.filename : t("detailNav.importBatchDetails")}
        subtitle={batch ? formatDisplayDateTime(batch.createdAt, locale) : undefined}
        badge={batch ? <StatusBadge status={batch.status} size="md" /> : undefined}
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.imports.title") })}
        breadcrumbs={breadcrumbs}
        actions={
          canCommit && batch ? (
            <Button
              type="button"
              size="sm"
              data-testid="import-batch-commit-button"
              disabled={commitMutation.isPending}
              onClick={() => commitMutation.mutate(batch.id)}
            >
              {commitMutation.isPending
                ? t("imports.committingButton")
                : t("imports.commitBatchButton")}
            </Button>
          ) : undefined
        }
      />

      {feedbackError ? (
        <Alert variant="destructive" role="alert">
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

      {batchQuery.isLoading ? (
        <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />
      ) : batchQuery.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{batchQuery.error.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !batch ? (
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>{t("detailNav.overview")}</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailSummaryGrid>
                <DetailField label={t("imports.colFilename")} value={batch.filename} fullWidth />
                <DetailField
                  label={t("imports.colDataset")}
                  value={localizeStatus(batch.importType)}
                />
                <DetailField
                  label={t("table.status")}
                  value={<StatusBadge status={batch.status} />}
                />
                <DetailField
                  label={t("imports.colRows")}
                  value={`${batch.validRows} / ${batch.totalRows}`}
                />
                <DetailField
                  label={t("imports.colCreated")}
                  value={formatDisplayDateTime(batch.createdAt, locale)}
                />
                <DetailField label={t("detailNav.recordId")} value={batch.id} mono fullWidth />
              </DetailSummaryGrid>
            </CardContent>
          </Card>

          {(batch.errorSummary?.length ?? 0) > 0 ? (
            <Card variant="worklist">
              <CardHeader className="pb-2">
                <CardTitle id="import-batch-detail-errors-heading">
                  {t("imports.previewSummary", {
                    validRows: batch.validRows,
                    totalRows: batch.totalRows,
                    errorCount: batch.errorSummary.length,
                  })}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper
                  headingId="import-batch-detail-errors-heading"
                  mode="stack"
                  flush
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("imports.colRowNumber")}</th>
                        <th>{t("imports.colColumn")}</th>
                        <th>{t("table.error")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batch.errorSummary.map((err, idx) => (
                        <tr key={`${err.rowNumber}-${err.field}-${idx}`}>
                          <td
                            data-label={t("imports.colRowNumber")}
                            data-stack-primary
                            className="erp-type-table-cell font-medium tabular-nums"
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
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
