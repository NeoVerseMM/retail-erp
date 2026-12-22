"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  isInteractiveRowTarget,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PlatformPageHeader, PlatformPaginationBar } from "@/features/platform/platform-ui";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { useDebouncedValue } from "@/lib/use-debounced-value";

type TenantStatusFilter = "" | "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";

export default function PlatformTenantsPage() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState<TenantStatusFilter>("");
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(searchInput.trim(), 250);

  const tenantsQuery = useQuery({
    queryKey: ["platform", "tenants", debouncedSearch, statusFilter, page],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/tenants", {
        params: {
          query: {
            page,
            limit: 20,
            sortOrder: "desc",
            ...(debouncedSearch ? { search: debouncedSearch } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadTenantsError")));
      }
      return data;
    },
  });

  const tenants = tenantsQuery.data?.data ?? [];
  const meta = tenantsQuery.data?.meta;

  return (
    <div className="space-y-3 sm:space-y-4" data-testid="platform-tenants-page">
      <PlatformPageHeader
        title={t("platform.tenantsTitle")}
        subtitle={t("platform.tenantsSubtitle")}
        actions={
          <Button asChild size="sm" data-testid="tenants-register-shop-button">
            <Link href="/platform/tenants/new">
              <Plus className="size-4" aria-hidden="true" />
              <span>{t("platform.registerShopButton")}</span>
            </Link>
          </Button>
        }
      />

      <Card variant="worklist">
        <FilterToolbar
          embedded
          className="px-4 py-3"
          searchValue={searchInput}
          onSearchChange={(val) => {
            setSearchInput(val);
            setPage(1);
          }}
          searchLabel={t("platform.searchShopsPlaceholder")}
          searchPlaceholder={t("platform.searchShopsPlaceholder")}
          filters={
            <FilterDropdown<TenantStatusFilter>
              ariaLabel={t("platform.filterStatusLabel")}
              testId="platform-tenants-status-filter"
              value={statusFilter}
              options={[
                { value: "", label: t("platform.allStatusesOption") },
                { value: "ACTIVE", label: t("status.ACTIVE") },
                { value: "TRIAL", label: t("status.TRIAL") },
                { value: "PAST_DUE", label: t("status.PAST_DUE") },
                { value: "SUSPENDED", label: t("status.SUSPENDED") },
              ]}
              onChange={(next) => {
                setStatusFilter(next);
                setPage(1);
              }}
            />
          }
        />

        {tenantsQuery.isLoading ? (
          <div className="p-4">
            <TableSkeleton rows={6} columns={5} label={t("actions.loading")} />
          </div>
        ) : tenantsQuery.isError ? (
          <div className="p-4">
            <QueryErrorState
              title={t("errors.operationFailed")}
              error={tenantsQuery.error}
              fallbackMessage={t("platform.loadTenantsError")}
              onRetry={() => void tenantsQuery.refetch()}
            />
          </div>
        ) : tenants.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<Building2 className="size-6" aria-hidden="true" />}
              title={t("platform.noShopsTitle")}
              description={t("platform.noShopsDesc")}
              secondaryAction={
                <Button asChild size="sm">
                  <Link href="/platform/tenants/new">
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{t("platform.registerShopButton")}</span>
                  </Link>
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <ResponsiveTableWrapper
              headingId="platform-tenants-heading"
              mode="stack"
              flush
              className="erp-table-edge"
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">{t("platform.colShopName")}</th>
                    <th scope="col">{t("platform.colOwnerContact")}</th>
                    <th scope="col">{t("platform.colPlanAndSeats")}</th>
                    <th scope="col">{t("table.status")}</th>
                    <th scope="col">{t("platform.colCreated")}</th>
                    <th scope="col" className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {tenants.map((shop) => {
                    const detailHref = `/platform/tenants/${shop.id}`;
                    const maxUsers = shop.activeSubscription?.maxUsers;
                    return (
                      <tr
                        key={shop.id}
                        className="erp-row-clickable"
                        onClick={(event) => {
                          if (!isInteractiveRowTarget(event.target)) {
                            router.push(detailHref);
                          }
                        }}
                      >
                        <td data-label={t("platform.colShopName")} data-stack-primary>
                          <div className="grid min-w-0 gap-0.5">
                            <Link
                              href={detailHref}
                              className="erp-type-body-strong text-[var(--text-primary)] hover:text-[var(--accent-interactive)]"
                            >
                              {shop.name}
                            </Link>
                            <span className="erp-type-caption font-mono">{shop.domainCode}</span>
                          </div>
                        </td>
                        <td data-label={t("platform.colOwnerContact")}>
                          {shop.owner ? (
                            <div className="grid min-w-0 gap-0.5">
                              <span className="erp-type-table-cell truncate text-[var(--text-primary)]">
                                {shop.owner.fullName}
                              </span>
                              <span className="erp-type-caption truncate">{shop.owner.email}</span>
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td data-label={t("platform.colPlanAndSeats")} className="tabular-nums">
                          <div className="grid gap-0.5">
                            <span className="erp-type-table-cell font-medium text-[var(--text-primary)]">
                              {shop.activeSubscription?.planName ?? t("platform.noActivePlanLabel")}
                            </span>
                            <span className="erp-type-caption">
                              {maxUsers
                                ? t("platform.seatUsageRatio", {
                                    used: shop.activeUsersCount,
                                    max: maxUsers,
                                  })
                                : t("platform.seatUsageOnly", { used: shop.activeUsersCount })}
                            </span>
                          </div>
                        </td>
                        <td data-label={t("table.status")}>
                          <StatusBadge status={shop.status} />
                        </td>
                        <td
                          data-label={t("platform.colCreated")}
                          className="whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                        >
                          {formatDisplayDate(shop.createdAt, locale)}
                        </td>
                        <RowChevronCell href={detailHref} label={shop.name} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>

            {meta ? (
              <PlatformPaginationBar
                page={meta.page}
                totalPages={meta.totalPages}
                totalItems={meta.totalItems}
                onPrevious={() => setPage((p) => Math.max(1, p - 1))}
                onNext={() => setPage((p) => p + 1)}
              />
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
