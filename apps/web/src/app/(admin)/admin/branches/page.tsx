"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  isInteractiveRowTarget,
  PageHeader,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, toApiClientError } from "@/lib/api";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { queryKeys } from "@/lib/query-keys";
import { useDebouncedValue } from "@/lib/use-debounced-value";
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
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();

  const canRead = hasPermission("branches.read");
  const canWrite = hasPermission("branches.write");

  const [searchTerm, setSearchTerm] = useState(() => searchParams.get("search") ?? "");
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 250);
  const rawStatus = searchParams.get("status");
  const [statusFilter, setStatusFilter] = useState<BranchStatusFilter>(() =>
    rawStatus === "active" || rawStatus === "inactive" ? rawStatus : "",
  );

  const listParams = new URLSearchParams();
  if (debouncedSearchTerm.trim()) listParams.set("search", debouncedSearchTerm.trim());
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
    queryKey: queryKeys.branches.list(session?.tenant?.id, {
      search: debouncedSearchTerm.trim(),
      status: statusFilter,
    }),
    enabled: canRead,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/branches", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            search: debouncedSearchTerm.trim() || undefined,
            isActive: statusFilter === "" ? undefined : statusFilter === "active",
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("errors.loadBranches"), response.status);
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
    <div className="space-y-3">
      <PageHeader
        compact
        title={t("pages.branches.title")}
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

      <Card variant="worklist">
        <h2 id="branches-heading" className="sr-only">
          {t("branches.directoryHeading", { count: totalCount })}
        </h2>

        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder={t("branches.searchPlaceholder")}
          searchLabel={t("branches.searchLabel")}
          summaryText={t("branches.summaryCount", { count: totalCount })}
          filters={
            <FilterDropdown<BranchStatusFilter>
              ariaLabel={t("table.status")}
              testId="branches-status-filter"
              value={statusFilter}
              options={[
                {
                  value: "",
                  label: t("filters.allStatuses"),
                  count: totalCount,
                },
                {
                  value: "active",
                  label: t("branches.filterActive"),
                  count: activeCount,
                },
                {
                  value: "inactive",
                  label: t("branches.filterInactive"),
                  count: inactiveCount,
                },
              ]}
              onChange={setStatusFilter}
            />
          }
          actions={
            defaultBranch ? (
              <span className="erp-type-caption text-[var(--text-muted)]">
                {t("branches.metricDefaultLabel")}:{" "}
                <strong className="font-mono font-semibold text-[var(--text-primary)]">
                  {defaultBranch.code}
                </strong>
              </span>
            ) : undefined
          }
        />

        <CardContent className="p-0">
          {branchesQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={canWrite ? 7 : 6} label={t("actions.loading")} />
            </div>
          ) : branchesQuery.error ? (
            <div className="p-4">
              <QueryErrorState
                error={branchesQuery.error}
                title={t("branches.loadErrorTitle")}
                fallbackMessage={t("errors.loadBranches")}
                isRetrying={branchesQuery.isFetching}
                onRetry={() => branchesQuery.refetch()}
                testId="branches-query-error"
              />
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
