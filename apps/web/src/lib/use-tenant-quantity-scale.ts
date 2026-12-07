"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api";
import { DEFAULT_QUANTITY_DISPLAY_SCALE } from "@/lib/money";
import { queryKeys } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";

/**
 * Returns the active tenant's configured quantity display decimal scale (0–4, default 2).
 * Uses GET /api/v1/settings/shop-profile which is readable by all authenticated STAFF roles.
 */
export function useTenantQuantityScale(): number {
  const { session } = useAuth();
  const activeTenantId = session?.tenant?.id ?? null;

  const shopProfileQuery = useQuery({
    queryKey: queryKeys.shopProfile(activeTenantId),
    enabled: Boolean(session && session.actorType === "STAFF" && activeTenantId),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings/shop-profile");
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  if (
    shopProfileQuery.data &&
    shopProfileQuery.data.tenantId === activeTenantId &&
    typeof shopProfileQuery.data.quantityScale === "number"
  ) {
    return shopProfileQuery.data.quantityScale;
  }

  return DEFAULT_QUANTITY_DISPLAY_SCALE;
}
