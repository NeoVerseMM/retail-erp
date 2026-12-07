"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
export {
  TenantPaymentMethodsProvider,
  useOptionalPaymentMethodCustomLabel,
} from "@/features/settings/payment-methods-context";
import {
  filterEnabledPaymentMethods,
  isTenantPaymentMethodEnabled,
  normalizePaymentMethodsList,
  type PaymentMethodSettingDto,
  resolveTenantPaymentMethodLabel,
} from "@/features/settings/payment-methods-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslationKey } from "@/i18n/types";
import { apiClient } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";

const POS_CHIP_FALLBACK_KEYS: Readonly<Record<string, TranslationKey>> = {
  CASH: "status.CASH",
  MMQR: "status.MMQR",
  KPAY: "pos.quickPayChips.KPAY",
  BANK_TRANSFER: "pos.quickPayChips.BANK_TRANSFER",
  CARD: "status.CARD",
  CREDIT_NOTE: "pos.quickPayChips.CREDIT_NOTE",
  OTHER: "status.OTHER",
};

export interface TenantPaymentMethodsApi {
  readonly paymentMethods: readonly PaymentMethodSettingDto[];
  readonly isMethodEnabled: (method: string) => boolean;
  readonly getMethodLabel: (method: string) => string;
  readonly getPosChipLabel: (method: string) => string;
  readonly filterMethods: <T extends string>(candidates: readonly T[]) => readonly T[];
}

/**
 * Provides the active tenant's enabled payment methods and custom display labels.
 * Shares the `GET /api/v1/settings/shop-profile` TanStack Query cache across the app
 * (accessible to all authenticated `STAFF` users including POS Cashiers).
 */
export function useTenantPaymentMethods(): TenantPaymentMethodsApi {
  const { session } = useAuth();
  const { t, localizeStatus } = useI18n();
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

  const rawMethods =
    shopProfileQuery.data && shopProfileQuery.data.tenantId === activeTenantId
      ? shopProfileQuery.data.paymentMethods
      : null;

  const paymentMethods = useMemo(() => normalizePaymentMethodsList(rawMethods), [rawMethods]);

  const isMethodEnabled = useCallback(
    (method: string): boolean => isTenantPaymentMethodEnabled(paymentMethods, method),
    [paymentMethods],
  );

  const getMethodLabel = useCallback(
    (method: string): string =>
      resolveTenantPaymentMethodLabel(paymentMethods, method, localizeStatus(method)),
    [localizeStatus, paymentMethods],
  );

  const getPosChipLabel = useCallback(
    (method: string): string => {
      const fallbackKey = POS_CHIP_FALLBACK_KEYS[method];
      const defaultLabel = fallbackKey ? t(fallbackKey) : localizeStatus(method);
      return resolveTenantPaymentMethodLabel(paymentMethods, method, defaultLabel);
    },
    [localizeStatus, paymentMethods, t],
  );

  const filterMethods = useCallback(
    <T extends string>(candidates: readonly T[]): readonly T[] =>
      filterEnabledPaymentMethods(candidates, paymentMethods),
    [paymentMethods],
  );

  return {
    paymentMethods,
    isMethodEnabled,
    getMethodLabel,
    getPosChipLabel,
    filterMethods,
  };
}
