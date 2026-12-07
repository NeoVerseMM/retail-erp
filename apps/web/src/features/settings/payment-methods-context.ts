"use client";

import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import {
  normalizePaymentMethodsList,
  type PaymentMethodSettingDto,
} from "./payment-methods-helpers";

const TenantPaymentMethodsContext = createContext<ReadonlyMap<string, string> | null>(null);

export function TenantPaymentMethodsProvider({
  paymentMethods,
  children,
}: {
  readonly paymentMethods?: readonly PaymentMethodSettingDto[] | null;
  readonly children?: ReactNode;
}): ReactNode {
  const customLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of normalizePaymentMethodsList(paymentMethods)) {
      const trimmed = item.label.trim();
      if (trimmed.length > 0) {
        map.set(item.method, trimmed);
      }
    }
    return map;
  }, [paymentMethods]);

  return createElement(TenantPaymentMethodsContext.Provider, { value: customLabels }, children);
}

export function useOptionalPaymentMethodCustomLabel(status?: string): string | undefined {
  const customLabels = useContext(TenantPaymentMethodsContext);
  if (!customLabels || !status) {
    return undefined;
  }
  return customLabels.get(status.trim().toUpperCase());
}
