"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, CheckCircle2, MapPin, Plus, PowerOff } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { BRANCH_QUERY_KEYS } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";

type BranchStatusFilter = "" | "active" | "inactive";

function BranchesPageFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={4} columns={6} label={t("actions.loading")} />;
}

export default function AdminBranchesPage() {
  return (
    <Suspense fallback={<BranchesPageFallback />}>
      <AdminBranchesPageContent />
    </Suspense>
  );
}

function AdminBranchesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();

  const canRead = hasPermission("branches.read");
  const canWrite = hasPermission("branches.write");

  const [searchTerm, setSearchTerm] = useState(() => searchParams.get("search") ?? "");
  const rawStatus = searchParams.get("status");
  const [statusFilter, setStatusFilter] = useState<BranchStatusFilter>(() =>
    rawStatus === "active" || rawStatus === "inactive" ? rawStatus : "",
  );

  const listParams = new URLSearchParams();
  if (searchTerm.trim()) listParams.set("search", searchTerm.trim());
  if (statusFilter) listParams.set("status", statusFilter);
  const currentQueryString = listParams.toString();
  const currentReturnTo = buildReturnTo("/admin/branches", currentQueryString);
  const newBranchHref = appendReturnTo("/admin/branches/new", currentReturnTo);
  const prevQueryRef = useRef(currentQueryString);

  useEffect(() => {
    if (prevQueryRef.current !== currentQueryString) {
      prevQueryRef.current = currentQueryString;
      router.replace(currentReturnTo, { scroll: false });
    }
  }, [currentQueryString, currentReturnTo, router]);

  const branchesQuery = useQuery({
    queryKey: [...BRANCH_QUERY_KEYS.list, { search: searchTerm.trim(), status: statusFilter }],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            search: searchTerm.trim() || undefined,
            isActive: statusFilter === "" ? undefined : statusFilter === "active",
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
      }
      return data;
    },
  });

  if (!canRead) {
    return (
      <div className="space-y-4">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("pages.branches.title")}
          subtitle={t("pages.branches.subtitle")}
        />
        <PermissionDeniedAlert permission="branches.read" />
      </div>
    );
  }

  const branches = branchesQuery.data?.data ?? [];
  const totalCount = branchesQuery.data?.meta?.totalItems ?? branches.length;
  const activeCount = branches.filter((b) => b.isActive).length;
  const inactiveCount = branches.filter((b) => !b.isActive).length;
  const defaultBranch = branches.find((b) => b.isDefault) ?? null;

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={t("pages.branches.title")}
        subtitle={t("pages.branches.subtitle")}
        actions={
          canWrite ? (
            <Button asChild size="sm" data-testid="branches-new-button" className="gap-1.5">
              <Link href={newBranchHref}>
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("actions.newBranch")}</span>
              </Link>
            </Button>
          ) : null
        }
      />

      <MetricStrip
        ariaLabel={t("branches.metricStripAria")}
        items={[
          {
            id: "branches-total",
            label: t("branches.metricTotalLabel"),
            value: totalCount,
            detail: t("branches.metricTotalDetail"),
            icon: <Building2 className="size-4" />,
            active: statusFilter === "",
            onClick: () => setStatusFilter(""),
          },
          {
            id: "branches-active",
            label: t("branches.metricActiveLabel"),
            value: activeCount,
            detail: t("branches.metricActiveDetail"),
            tone: "success",
            icon: <CheckCircle2 className="size-4" />,
            active: statusFilter === "active",
            onClick: () => setStatusFilter((prev) => (prev === "active" ? "" : "active")),
          },
          {
            id: "branches-inactive",
            label: t("status.INACTIVE"),
            value: inactiveCount,
            detail: t("branches.metricInactiveDetail"),
            tone: inactiveCount > 0 ? "warning" : "neutral",
            icon: <PowerOff className="size-4" />,
            active: statusFilter === "inactive",
            onClick: () => setStatusFilter((prev) => (prev === "inactive" ? "" : "inactive")),
          },
          {
            id: "branches-default",
            label: t("branches.metricDefaultLabel"),
            value: defaultBranch?.code ?? "—",
            detail: defaultBranch
              ? formatBilingualName(defaultBranch.name, defaultBranch.nameSecondary).primary
              : t("branches.noneAssigned"),
            tone: "accent",
            icon: <MapPin className="size-4" />,
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
          <div>
            <h2 id="branches-heading" className="erp-type-section-title">
              {t("branches.directoryHeading", { count: totalCount })}
            </h2>
            <p className="erp-type-helper-text text-[var(--text-secondary)]">
              {t("branches.directorySubheading")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: "", label: t("filters.allStatuses") },
                { value: "active", label: t("branches.filterActive") },
                { value: "inactive", label: t("branches.filterInactive") },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value || "all"}
                type="button"
                aria-pressed={statusFilter === opt.value}
                onClick={() => setStatusFilter(opt.value)}
                className="erp-chip"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder={t("branches.searchPlaceholder")}
          searchLabel={t("branches.searchLabel")}
          summaryText={t("branches.summaryCount", { count: totalCount })}
        />

        <CardContent className="p-0">
          {branchesQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={canWrite ? 7 : 6} label={t("actions.loading")} />
            </div>
          ) : branchesQuery.error ? (
            <div className="p-4">
              <Alert variant="destructive">
                <AlertTitle>{t("branches.loadErrorTitle")}</AlertTitle>
                <AlertDescription>{branchesQuery.error.message}</AlertDescription>
              </Alert>
            </div>
          ) : branches.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t("emptyStates.noRecords")}
                description={t("emptyStates.tryDifferentFilter")}
                actionLabel={canWrite ? t("actions.newBranch") : undefined}
                onAction={canWrite ? () => router.push(newBranchHref) : undefined}
              />
            </div>
          ) : (
            <ResponsiveTableWrapper headingId="branches-heading" mode="stack" flush stickyHeader>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("table.code")}</th>
                    <th className="min-w-[140px]">{t("table.name")}</th>
                    <th>{t("table.phone")}</th>
                    <th className="min-w-[140px]">{t("branches.colAddress")}</th>
                    <th>{t("common.default")}</th>
                    <th>{t("table.status")}</th>
                    <th className="w-8" aria-label={t("actions.viewDetails")} />
                  </tr>
                </thead>
                <tbody>
                  {branches.map((branch) => {
                    const label = formatBilingualName(branch.name, branch.nameSecondary);
                    const detailHref = appendReturnTo(
                      `/admin/branches/${branch.id}`,
                      currentReturnTo,
                    );
                    return (
                      <tr
                        key={branch.id}
                        className="erp-row-clickable"
                        onClick={(event) => {
                          if (!isInteractiveRowTarget(event.target)) {
                            router.push(detailHref);
                          }
                        }}
                      >
                        <td
                          data-label={t("table.code")}
                          className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                        >
                          {branch.code}
                        </td>
                        <td
                          data-label={t("table.name")}
                          data-stack-primary
                          className="min-w-[140px]"
                        >
                          <div className="min-w-0">
                            <div
                              className="erp-cell-clamp erp-type-body-strong"
                              title={label.primary}
                            >
                              {label.primary}
                            </div>
                            {label.secondary ? (
                              <div
                                className="font-myanmar erp-cell-clamp erp-type-caption"
                                title={label.secondary}
                              >
                                {label.secondary}
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td
                          data-label={t("table.phone")}
                          className="erp-type-table-cell whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                        >
                          {branch.phone ?? "—"}
                        </td>
                        <td
                          data-label={t("branches.colAddress")}
                          className="erp-type-table-cell min-w-[140px] max-w-[240px] text-[var(--text-secondary)]"
                        >
                          <span className="erp-cell-clamp" title={branch.address ?? undefined}>
                            {branch.address ?? "—"}
                          </span>
                        </td>
                        <td data-label={t("common.default")}>
                          {branch.isDefault ? (
                            <StatusBadge status="ACTIVE" label={t("common.default")} />
                          ) : (
                            <span className="erp-type-caption">{t("common.no")}</span>
                          )}
                        </td>
                        <td data-label={t("table.status")}>
                          <StatusBadge status={branch.isActive ? "ACTIVE" : "INACTIVE"} />
                        </td>
                        <RowChevronCell
                          label={`${t("actions.viewDetails")}: ${branch.code}`}
                          href={detailHref}
                          dataLabel={t("actions.viewDetails")}
                        />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
