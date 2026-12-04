"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export type HeaderInlineBreakpoint = "md" | "lg" | "xl" | "wide" | "none";

const BREAKPOINT_QUERIES: Record<Exclude<HeaderInlineBreakpoint, "none">, string> = {
  md: "(min-width: 768px)",
  lg: "(min-width: 1024px)",
  xl: "(min-width: 1280px)",
  wide: "(min-width: 1440px)",
};

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
      }
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onStoreChange);
      return () => {
        mql.removeEventListener("change", onStoreChange);
      };
    },
    [query],
  );

  const getSnapshot = useCallback(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(query).matches;
  }, [query]);

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

interface PageHeaderSlotContextValue {
  readonly actionsHost: HTMLDivElement | null;
  readonly badgeHost: HTMLDivElement | null;
  readonly setActionsHost: (node: HTMLDivElement | null) => void;
  readonly setBadgeHost: (node: HTMLDivElement | null) => void;
  readonly matchesBreakpoint: (bp: HeaderInlineBreakpoint) => boolean;
}

const PageHeaderSlotContext = createContext<PageHeaderSlotContextValue | null>(null);

export function PageHeaderSlotProvider({ children }: { readonly children: ReactNode }) {
  const [actionsHost, setActionsHost] = useState<HTMLDivElement | null>(null);
  const [badgeHost, setBadgeHost] = useState<HTMLDivElement | null>(null);

  const isMd = useMediaQuery(BREAKPOINT_QUERIES.md);
  const isLg = useMediaQuery(BREAKPOINT_QUERIES.lg);
  const isXl = useMediaQuery(BREAKPOINT_QUERIES.xl);
  const isWide = useMediaQuery(BREAKPOINT_QUERIES.wide);

  const matchesBreakpoint = useCallback(
    (bp: HeaderInlineBreakpoint): boolean => {
      if (bp === "none") return false;
      if (bp === "md") return isMd;
      if (bp === "lg") return isLg;
      if (bp === "xl") return isXl;
      return isWide;
    },
    [isLg, isMd, isWide, isXl],
  );

  const value = useMemo<PageHeaderSlotContextValue>(
    () => ({
      actionsHost,
      badgeHost,
      setActionsHost,
      setBadgeHost,
      matchesBreakpoint,
    }),
    [actionsHost, badgeHost, matchesBreakpoint],
  );

  return <PageHeaderSlotContext.Provider value={value}>{children}</PageHeaderSlotContext.Provider>;
}

export function usePageHeaderSlot(): PageHeaderSlotContextValue | null {
  return useContext(PageHeaderSlotContext);
}
