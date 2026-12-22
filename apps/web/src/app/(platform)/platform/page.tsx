"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { QueryErrorState, TableSkeleton } from "@/components/erp-ui";
import { Button } from "@/components/ui/button";
import { buildFleetAttentionItems } from "@/features/platform/fleet-overview-helpers";
import {
  FleetActivityCard,
  FleetAttentionCard,
  FleetHealthRingCard,
  FleetPlanAdoptionCard,
  FleetRevenueHeroCard,
} from "@/features/platform/fleet-overview-sections";
import { PlatformPageHeader } from "@/features/platform/platform-ui";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslationKey } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

function resolveGreetingKey(hour: number): TranslationKey {
  if (hour < 12) return "platform.fleet.greetingMorning";
  if (hour < 17) return "platform.fleet.greetingAfternoon";
  return "platform.fleet.greetingEvening";
}

const subscribeNoop = () => () => {};
const getClientGreetingKey = (): TranslationKey => resolveGreetingKey(new Date().getHours());
const getServerGreetingKey = (): TranslationKey | null => null;

export default function PlatformOverviewPage() {
  const { t } = useI18n();
  const { session } = useAuth();
  const greetingKey = useSyncExternalStore(
    subscribeNoop,
    getClientGreetingKey,
    getServerGreetingKey,
  );

  const overviewQuery = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/overview");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadOverviewError")));
      }
      return data;
    },
  });

  const alertsQuery = useQuery({
    queryKey: ["platform", "alerts"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/observability/alerts");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadAlertsError")));
      }
      return data;
    },
  });

  // Fetch newest + oldest page when >100 shops so both recent and founding shops resolve by name.
  const shopNamesQuery = useQuery({
    queryKey: ["platform", "tenants", "names"],
    queryFn: async () => {
      const { data: newest, error } = await apiClient.GET("/api/v1/platform/tenants", {
        params: { query: { page: 1, limit: 100, sortOrder: "desc" } },
      });
      if (error || !newest) {
        return [];
      }
      if (newest.meta.totalPages <= 1) {
        return newest.data;
      }
      const { data: oldest } = await apiClient.GET("/api/v1/platform/tenants", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      return [...newest.data, ...(oldest?.data ?? [])];
    },
  });

  const overview = overviewQuery.data;
  const alerts = alertsQuery.data;

  const shopNameById = useMemo(
    () => new Map((shopNamesQuery.data ?? []).map((shop) => [shop.id, shop.name])),
    [shopNamesQuery.data],
  );

  const attentionItems = useMemo(
    () =>
      overview
        ? buildFleetAttentionItems({
            totals: overview.totals,
            shards: overview.shards,
            alerts: alerts?.activeAlerts ?? [],
          })
        : [],
    [alerts, overview],
  );

  const isRefreshing = overviewQuery.isFetching || alertsQuery.isFetching;
  const adminName = session?.user.fullName?.trim();
  const pageTitle =
    greetingKey && adminName ? t(greetingKey, { name: adminName }) : t("platform.navOverview");

  return (
    <div className="space-y-4" data-testid="platform-overview-page">
      <PlatformPageHeader
        title={pageTitle}
        subtitle={t("platform.fleet.heroSubtitle")}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t("actions.refresh")}
              title={t("actions.refresh")}
              disabled={isRefreshing}
              onClick={() => {
                void overviewQuery.refetch();
                void alertsQuery.refetch();
                void shopNamesQuery.refetch();
              }}
            >
              <RefreshCw
                className={isRefreshing ? "size-3.5 animate-spin" : "size-3.5"}
                aria-hidden="true"
              />
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/platform/billing">{t("platform.billingIssueInvoiceBtn")}</Link>
            </Button>
            <Button asChild size="sm" data-testid="overview-register-shop-button">
              <Link href="/platform/tenants/new">
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("platform.registerShopButton")}</span>
              </Link>
            </Button>
          </>
        }
      />

      {overviewQuery.isLoading ? (
        <TableSkeleton rows={6} columns={4} label={t("actions.loading")} />
      ) : overviewQuery.isError || !overview ? (
        <QueryErrorState
          title={t("errors.operationFailed")}
          error={overviewQuery.error}
          fallbackMessage={t("platform.loadOverviewError")}
          onRetry={() => void overviewQuery.refetch()}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <FleetRevenueHeroCard overview={overview} />
            </div>
            <div className="lg:col-span-5">
              <FleetHealthRingCard overview={overview} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <FleetAttentionCard items={attentionItems} isAlertsLoading={alertsQuery.isLoading} />
            </div>
            <div className="lg:col-span-5">
              <FleetPlanAdoptionCard overview={overview} />
            </div>
          </div>

          <FleetActivityCard overview={overview} shopNameById={shopNameById} />
        </>
      )}
    </div>
  );
}
