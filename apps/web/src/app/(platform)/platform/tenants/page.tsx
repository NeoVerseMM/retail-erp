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
  PageHeader,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
    <div className="space-y-4" data-testid="platform-tenants-page">
      <PageHeader
        compact
        eyebrow={t("platform.consoleTitle")}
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
        <CardContent className="space-y-3 p-4">
          <FilterToolbar
            embedded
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
            <TableSkeleton rows={6} columns={6} label={t("actions.loading")} />
          ) : tenantsQuery.isError ? (
            <QueryErrorState
              title={t("errors.operationFailed")}
              error={tenantsQuery.error}
              fallbackMessage={t("platform.loadTenantsError")}
              onRetry={() => void tenantsQuery.refetch()}
            />
          ) : tenants.length === 0 ? (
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
          ) : (
            <>
              <ResponsiveTableWrapper headingId="platform-tenants-heading" mode="stack" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("platform.colShopName")}</th>
                      <th>{t("platform.colOwnerContact")}</th>
                      <th>{t("platform.colPlanAndSeats")}</th>
                      <th>{t("platform.colDbKey")}</th>
                      <th>{t("table.status")}</th>
                      <th>{t("platform.colCreated")}</th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {tenants.map((shop) => {
                      const detailHref = `/platform/tenants/${shop.id}`;
                      const maxUsers = shop.activeSubscription?.maxUsers;
                      return (
                        <tr
                          key={shop.id}
                          className="cursor-pointer transition-colors hover:bg-[var(--bg-surface-muted)]"
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              router.push(detailHref);
                            }
                          }}
                        >
                          <td data-label={t("platform.colShopName")} data-stack-primary>
                            <div className="min-w-0">
                              <Link
                                href={detailHref}
                                className="erp-type-table-cell font-semibold text-[var(--text-primary)] hover:text-[var(--accent-interactive)]"
                              >
                                {shop.name}
                              </Link>
                              <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                                {shop.domainCode} · {shop.defaultCurrency} ({shop.currencyScale}dp)
                              </p>
                            </div>
                          </td>
                          <td data-label={t("platform.colOwnerContact")}>
                            {shop.owner ? (
                              <div className="min-w-0">
                                <p className="erp-type-table-cell truncate">
                                  {shop.owner.fullName}
                                </p>
                                <p className="erp-type-caption truncate text-[var(--text-muted)]">
                                  {shop.owner.email}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                          <td data-label={t("platform.colPlanAndSeats")} className="tabular-nums">
                            <p className="erp-type-table-cell font-medium">
                              {shop.activeSubscription?.planName ?? t("platform.noActivePlanLabel")}
                            </p>
                            <p className="erp-type-caption text-[var(--text-muted)]">
                              {maxUsers
                                ? t("platform.seatUsageRatio", {
                                    used: shop.activeUsersCount,
                                    max: maxUsers,
                                  })
                                : t("platform.seatUsageOnly", { used: shop.activeUsersCount })}
                            </p>
                          </td>
                          <td data-label={t("platform.colDbKey")}>
                            {shop.database ? (
                              <span className="erp-type-caption rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[var(--text-secondary)]">
                                {shop.database.dbKey}
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                          <td data-label={t("table.status")}>
                            <StatusBadge status={shop.status} />
                          </td>
                          <td
                            data-label={t("platform.colCreated")}
                            className="tabular-nums text-[var(--text-secondary)]"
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

              {meta && meta.totalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                  <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
                    {t("platform.paginationSummary", {
                      page: meta.page,
                      totalPages: meta.totalPages,
                      totalItems: meta.totalItems,
                    })}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      {t("pagination.previous")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= meta.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      {t("pagination.next")}
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
