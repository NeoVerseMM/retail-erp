"use client";

import Link from "next/link";
import {
  EmptyState,
  PageHeader,
  TableSkeleton,
  type PageBreadcrumbItem,
} from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";

export type PurchasesTab = "orders" | "reorder" | "suppliers" | "payments";
export type PoStatusFilter = "" | "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";

export class ApiHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
  }
}

export function isApiNotFound(error: unknown): boolean {
  return error instanceof ApiHttpError && error.status === 404;
}

export function isApiForbidden(error: unknown): boolean {
  return error instanceof ApiHttpError && error.status === 403;
}

export function buildPurchasesListHref(params?: {
  readonly tab?: PurchasesTab;
  readonly q?: string;
  readonly status?: PoStatusFilter;
  readonly supplierQ?: string;
  readonly apOnly?: boolean;
}): string {
  const search = new URLSearchParams();
  if (params?.tab && params.tab !== "orders") {
    search.set("tab", params.tab);
  }
  if (params?.q?.trim()) {
    search.set("q", params.q.trim());
  }
  if (params?.status) {
    search.set("status", params.status);
  }
  if (params?.supplierQ?.trim()) {
    search.set("supplierQ", params.supplierQ.trim());
  }
  if (params?.apOnly) {
    search.set("apOnly", "1");
  }
  const qs = search.toString();
  return qs ? `/admin/purchases?${qs}` : "/admin/purchases";
}

interface PurchasesRecordStateFrameProps {
  readonly title: string;
  readonly backHref: string;
  readonly backLabel?: string;
  readonly breadcrumbs: ReadonlyArray<PageBreadcrumbItem>;
  readonly kind: "loading" | "not-found" | "unauthorized" | "error";
  readonly permission?: string;
  readonly errorMessage?: string;
  readonly onRetry?: () => void;
  readonly testId?: string;
}

export function PurchasesRecordStateFrame({
  title,
  backHref,
  backLabel,
  breadcrumbs,
  kind,
  permission,
  errorMessage,
  onRetry,
  testId,
}: PurchasesRecordStateFrameProps) {
  const { t } = useI18n();
  const resolvedBackLabel = backLabel ?? t("detailNav.backToList");

  return (
    <div className="space-y-3" data-testid={testId}>
      <PageHeader
        compact
        headerBreakpoint="none"
        backHref={backHref}
        backLabel={resolvedBackLabel}
        breadcrumbs={breadcrumbs}
        title={title}
      />

      {kind === "loading" ? (
        <Card variant="surface">
          <CardContent className="p-4">
            <TableSkeleton rows={5} columns={4} label={t("detailNav.loadingRecord")} />
          </CardContent>
        </Card>
      ) : kind === "unauthorized" ? (
        <div className="space-y-3">
          {permission ? (
            <PermissionDeniedAlert
              permission={permission}
              title={t("detailNav.unauthorizedTitle")}
            />
          ) : (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("detailNav.unauthorizedTitle")}</AlertTitle>
              <AlertDescription>{t("detailNav.unauthorizedDescription")}</AlertDescription>
            </Alert>
          )}
          <div>
            <Button asChild size="sm" variant="outline">
              <Link href={backHref}>{resolvedBackLabel}</Link>
            </Button>
          </div>
        </div>
      ) : kind === "not-found" ? (
        <Card variant="surface">
          <CardContent className="p-4">
            <EmptyState
              title={t("detailNav.notFoundTitle")}
              description={t("detailNav.notFoundDescription")}
              secondaryAction={
                <Button asChild size="sm" variant="outline">
                  <Link href={backHref}>{resolvedBackLabel}</Link>
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("errors.actionFailed")}</AlertTitle>
            <AlertDescription>{errorMessage ?? t("errors.actionFailed")}</AlertDescription>
          </Alert>
          <div className="flex flex-wrap items-center gap-2">
            {onRetry ? (
              <Button type="button" size="sm" onClick={onRetry}>
                {t("actions.retry")}
              </Button>
            ) : null}
            <Button asChild size="sm" variant="outline">
              <Link href={backHref}>{resolvedBackLabel}</Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
