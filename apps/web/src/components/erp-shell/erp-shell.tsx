"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AdminUtilityBar } from "@/components/erp-shell/admin-utility-bar";
import { CommandPalette } from "@/components/erp-shell/command-palette";
import {
  findModuleByPathname,
  getSidebarNavigationModel,
  getVisibleDomainGroups,
} from "@/components/erp-shell/erp-navigation";
import { MobileNavDrawer } from "@/components/erp-shell/mobile-nav-drawer";
import { PageHeaderSlotProvider } from "@/components/erp-shell/page-header-context";
import { RouteTransitionShell } from "@/components/erp-shell/route-transition-shell";
import { ShopBrandMark } from "@/components/erp-shell/shop-brand-mark";
import { TopMenuBar } from "@/components/erp-shell/top-menu-bar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import { TenantPaymentMethodsProvider } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { usePreferences } from "@/providers/preferences-provider";

const POS_PIN_IDLE_LOCK_MS = 15 * 60 * 1000;

export function ErpShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, hasPermission, logout } = useAuth();
  const { preferences, errorMessage, clearError } = usePreferences();
  const { t } = useI18n();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const posPinActive = isPosPinSession(session);
  const currentModule = findModuleByPathname(pathname);
  const isAdminRoute = currentModule.domain === "admin";
  const [adminMenuOverride, setAdminMenuOverride] = useState<{
    readonly routeIsAdmin: boolean;
    readonly open: boolean;
  } | null>(null);
  const adminMenuOpen =
    adminMenuOverride && adminMenuOverride.routeIsAdmin === isAdminRoute
      ? adminMenuOverride.open
      : isAdminRoute;
  const activeTenantId = session?.tenant?.id ?? null;

  const shopProfileQuery = useQuery({
    queryKey: queryKeys.shopProfile(activeTenantId),
    enabled: Boolean(activeTenantId),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings/shop-profile");
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const tenant = session?.tenant ?? null;
  const verifiedShopProfile =
    activeTenantId && shopProfileQuery.data?.tenantId === activeTenantId
      ? shopProfileQuery.data
      : null;
  const tenantName = verifiedShopProfile?.name || tenant?.name || "";
  const shopLogoUrl = verifiedShopProfile?.logoUrl ?? null;

  useEffect(() => {
    if (!tenantName) {
      return;
    }
    document.title = `${tenantName} — ${t(`pages.${currentModule.key}.title`)}`;
  }, [currentModule.key, t, tenantName]);

  useEffect(() => {
    if (!posPinActive) {
      return;
    }

    let timeoutId: number | null = null;
    const resetTimer = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      timeoutId = window.setTimeout(() => {
        void logout().finally(() => {
          router.replace("/counter");
        });
      }, POS_PIN_IDLE_LOCK_MS);
    };

    resetTimer();
    const events: ReadonlyArray<keyof WindowEventMap> = ["pointerdown", "keydown", "touchstart"];
    for (const evt of events) {
      window.addEventListener(evt, resetTimer, { passive: true });
    }

    return () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      for (const evt of events) {
        window.removeEventListener(evt, resetTimer);
      }
    };
  }, [logout, posPinActive, router]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        // Do not open CommandPalette over an already-open modal dialog (drawer, confirmation modal, etc.),
        // while still allowing Cmd/Ctrl+K to toggle/close CommandPalette when it is the active dialog.
        const otherOpenModal = document.querySelector(
          'dialog:modal[open]:not([data-testid="command-palette-dialog"])',
        );
        if (otherOpenModal !== null) {
          return;
        }
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (!tenant || !session) {
    return null;
  }

  const domainGroups = getVisibleDomainGroups(hasPermission, {
    sessionKind: session.sessionKind,
  });
  const sidebarNav = getSidebarNavigationModel(hasPermission, {
    sessionKind: session.sessionKind,
  });
  const layout = preferences.navigationLayout;
  const activeMembership = session.memberships.find(
    (membership) => membership.tenantId === tenant.id,
  );
  const roleLabel = activeMembership?.isOwner
    ? t("profile.ownerRoleLabel")
    : t("profile.staffRoleLabel");

  const subscriptionNotice = verifiedShopProfile?.subscriptionNotice ?? null;
  const subscriptionWarningAlert =
    subscriptionNotice &&
    (subscriptionNotice.warningLevel === "PAST_DUE" ||
      subscriptionNotice.warningLevel === "EXPIRING_SOON") ? (
      <Alert
        variant={subscriptionNotice.warningLevel === "PAST_DUE" ? "destructive" : "warning"}
        className="mb-2.5"
        data-testid="erp-subscription-renewal-banner"
        action={
          <Button asChild variant="floating" size="xs">
            <Link href="/admin/settings#settings-billing">
              {t("shell.subscriptionBannerAction")}
            </Link>
          </Button>
        }
      >
        <AlertTitle>
          {subscriptionNotice.warningLevel === "PAST_DUE"
            ? t("shell.subscriptionBannerPastDueTitle")
            : t("shell.subscriptionBannerExpiringTitle")}
        </AlertTitle>
        <AlertDescription>
          {subscriptionNotice.warningLevel === "PAST_DUE"
            ? t("shell.subscriptionBannerPastDueBody", {
                planName: subscriptionNotice.planName,
                graceDays: String(subscriptionNotice.graceDaysRemaining ?? 0),
              })
            : t("shell.subscriptionBannerExpiringBody", {
                planName: subscriptionNotice.planName,
                days: String(Math.max(0, subscriptionNotice.daysUntilExpiry ?? 0)),
              })}
        </AlertDescription>
      </Alert>
    ) : null;

  const prefErrorAlert = errorMessage ? (
    <Alert
      variant="destructive"
      className="mb-2.5"
      action={
        <Button type="button" variant="floating" size="xs" onClick={clearError}>
          {t("common.dismiss")}
        </Button>
      }
    >
      <AlertTitle>{t("common.preferencesSyncError")}</AlertTitle>
      <AlertDescription>{errorMessage}</AlertDescription>
    </Alert>
  ) : null;

  if (layout === "TOP_MENU") {
    return (
      <TenantPaymentMethodsProvider paymentMethods={verifiedShopProfile?.paymentMethods}>
        <PageHeaderSlotProvider>
          <div
            data-testid="erp-shell"
            data-layout="TOP_MENU"
            className="flex min-h-dvh flex-col bg-transparent text-[var(--text-primary)]"
          >
            <AdminUtilityBar
              activeModuleKey={currentModule.key}
              onOpenCommandPalette={() => setPaletteOpen(true)}
              onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
            />
            <TopMenuBar
              domainGroups={domainGroups}
              activeModuleKey={currentModule.key}
              tenantName={tenantName}
              tenantLogoUrl={shopLogoUrl}
            />

            <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-3 py-3 sm:px-4 sm:py-3.5 lg:px-6">
              {subscriptionWarningAlert}
              {prefErrorAlert}
              <RouteTransitionShell>{children}</RouteTransitionShell>
            </main>

            <MobileNavDrawer
              open={mobileDrawerOpen}
              onClose={() => setMobileDrawerOpen(false)}
              domainGroups={domainGroups}
              activeModuleKey={currentModule.key}
              tenantName={tenantName}
              tenantLogoUrl={shopLogoUrl}
              roleName={roleLabel}
              userName={session.user.fullName}
              userEmail={session.user.email}
            />
            <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
          </div>
        </PageHeaderSlotProvider>
      </TenantPaymentMethodsProvider>
    );
  }

  // Default: DRAWER layout with collapsible desktop sidebar + mobile swipe drawer
  const isCollapsed = preferences.sidebarCollapsed;

  return (
    <TenantPaymentMethodsProvider paymentMethods={verifiedShopProfile?.paymentMethods}>
      <PageHeaderSlotProvider>
        <div
          data-testid="erp-shell"
          data-layout="DRAWER"
          className="flex min-h-dvh flex-col bg-transparent text-[var(--text-primary)]"
        >
          <div className="flex min-w-0 flex-1">
            <aside
              data-testid="erp-drawer-sidebar"
              data-collapsed={isCollapsed ? "true" : "false"}
              className={`erp-surface-sidebar hidden shrink-0 flex-col overflow-x-hidden border-r transition-[width] duration-[var(--motion-normal)] ease-[var(--ease-standard)] print-hidden lg:sticky lg:top-0 lg:flex lg:h-dvh ${
                isCollapsed ? "w-13" : "w-48 xl:w-52"
              }`}
            >
              <div className="flex min-h-10 items-center border-b border-[var(--border-subtle)] px-2 py-1">
                <Link
                  href="/admin"
                  className={`erp-type-navigation-label flex min-w-0 items-center gap-2 rounded-[var(--radius-control-web)] px-1 py-0.5 font-semibold text-[var(--text-primary)] ${
                    isCollapsed ? "mx-auto justify-center" : ""
                  }`}
                  title={tenantName}
                >
                  <ShopBrandMark name={tenantName} logoUrl={shopLogoUrl} size="sm" />
                  {!isCollapsed ? <span className="truncate">{tenantName}</span> : null}
                </Link>
              </div>

              <nav
                aria-label={t("shell.primaryNavLabel")}
                className="flex flex-1 flex-col overflow-y-auto px-1.5 py-2"
              >
                <div className="space-y-3">
                  {sidebarNav.pinnedTop.length > 0 ? (
                    <ul className="space-y-0.5">
                      {sidebarNav.pinnedTop.map((mod) => {
                        const Icon = mod.icon;
                        const active = mod.key === currentModule.key;
                        const isPos = mod.key === "pos";
                        return (
                          <li key={mod.key}>
                            <Link
                              href={mod.href}
                              title={t(`nav.${mod.key}`)}
                              aria-label={isCollapsed ? t(`nav.${mod.key}`) : undefined}
                              aria-current={active ? "page" : undefined}
                              className={`erp-type-navigation-label relative flex items-center gap-2 rounded-[var(--radius-control-web)] px-2 py-1.5 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] ${
                                isCollapsed ? "justify-center" : ""
                              } ${
                                active
                                  ? "erp-nav-active font-semibold"
                                  : isPos
                                    ? "font-semibold text-[var(--accent-interactive)] hover:bg-[var(--bg-surface-muted)]"
                                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              <Icon
                                className={`size-3.5 shrink-0 ${
                                  active || isPos ? "text-[var(--accent-interactive)]" : ""
                                }`}
                                aria-hidden="true"
                              />
                              <span className={isCollapsed ? "sr-only" : "min-w-0 flex-1 truncate"}>
                                {t(`nav.${mod.key}`)}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}

                  {sidebarNav.clusters.map((cluster) => (
                    <div key={cluster.key} className="space-y-0.5">
                      {!isCollapsed ? (
                        <p className="erp-type-label px-2 pb-0.5 font-medium text-[var(--text-muted)]">
                          {t(`shell.clusters.${cluster.key}`)}
                        </p>
                      ) : null}
                      <ul className="space-y-0.5">
                        {cluster.modules.map((mod) => {
                          const Icon = mod.icon;
                          const active = mod.key === currentModule.key;
                          return (
                            <li key={mod.key}>
                              <Link
                                href={mod.href}
                                title={t(`nav.${mod.key}`)}
                                aria-label={isCollapsed ? t(`nav.${mod.key}`) : undefined}
                                aria-current={active ? "page" : undefined}
                                className={`erp-type-navigation-label relative flex items-center gap-2 rounded-[var(--radius-control-web)] px-2 py-1.5 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] ${
                                  isCollapsed ? "justify-center" : ""
                                } ${
                                  active
                                    ? "erp-nav-active font-semibold"
                                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                <Icon
                                  className={`size-3.5 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                                  aria-hidden="true"
                                />
                                <span className={isCollapsed ? "sr-only" : "truncate"}>
                                  {t(`nav.${mod.key}`)}
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>

                {sidebarNav.adminModules.length > 0 ? (
                  <div className="mt-3 border-t border-[var(--border-subtle)] pt-2">
                    {isCollapsed ? (
                      <ul className="space-y-0.5">
                        {sidebarNav.adminModules.map((mod) => {
                          const Icon = mod.icon;
                          const active = mod.key === currentModule.key;
                          return (
                            <li key={mod.key}>
                              <Link
                                href={mod.href}
                                title={t(`nav.${mod.key}`)}
                                aria-label={t(`nav.${mod.key}`)}
                                aria-current={active ? "page" : undefined}
                                className={`erp-type-navigation-label relative flex items-center justify-center rounded-[var(--radius-control-web)] px-2 py-1.5 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] ${
                                  active
                                    ? "erp-nav-active font-semibold"
                                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                <Icon
                                  className={`size-3.5 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                                  aria-hidden="true"
                                />
                                <span className="sr-only">{t(`nav.${mod.key}`)}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div className="space-y-0.5">
                        <button
                          type="button"
                          data-testid="sidebar-settings-toggle"
                          aria-expanded={adminMenuOpen}
                          onClick={() =>
                            setAdminMenuOverride({
                              routeIsAdmin: isAdminRoute,
                              open: !adminMenuOpen,
                            })
                          }
                          className={`erp-type-navigation-label flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control-web)] px-2 py-1.5 font-medium transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] ${
                            isAdminRoute && !adminMenuOpen
                              ? "erp-nav-active font-semibold"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Settings className="size-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{t("shell.settingsAndStaff")}</span>
                          </span>
                          <ChevronRight
                            className={`size-3.5 shrink-0 opacity-75 transition-transform duration-[var(--motion-fast)] ease-[var(--ease-standard)] ${
                              adminMenuOpen ? "rotate-90" : ""
                            }`}
                            aria-hidden="true"
                          />
                        </button>

                        {adminMenuOpen ? (
                          <ul className="erp-enter-subtle space-y-0.5 pt-0.5 pl-1">
                            {sidebarNav.adminModules.map((mod) => {
                              const Icon = mod.icon;
                              const active = mod.key === currentModule.key;
                              return (
                                <li key={mod.key}>
                                  <Link
                                    href={mod.href}
                                    title={t(`nav.${mod.key}`)}
                                    aria-current={active ? "page" : undefined}
                                    className={`erp-type-navigation-label relative flex items-center gap-2 rounded-[var(--radius-control-web)] px-2 py-1.5 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] ${
                                      active
                                        ? "erp-nav-active font-semibold"
                                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                                    }`}
                                  >
                                    <Icon
                                      className={`size-3.5 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                                      aria-hidden="true"
                                    />
                                    <span className="truncate">{t(`nav.${mod.key}`)}</span>
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : null}
              </nav>

              {!isCollapsed && activeMembership && posPinActive ? (
                <div className="border-t border-[var(--border-subtle)] p-1.5">
                  <div className="rounded-[var(--radius-sm)] px-2 py-1 text-[var(--text-muted)]">
                    <p className="erp-type-navigation-label truncate font-semibold text-[var(--text-primary)]">
                      {session.user.fullName}
                    </p>
                    <p className="erp-type-caption truncate text-[var(--text-muted)]">
                      {roleLabel} · {session.user.email}
                    </p>
                  </div>
                </div>
              ) : null}
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
              <AdminUtilityBar
                activeModuleKey={currentModule.key}
                onOpenCommandPalette={() => setPaletteOpen(true)}
                onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
              />
              <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-3 py-3 sm:px-4 sm:py-3.5 lg:px-6">
                {subscriptionWarningAlert}
                {prefErrorAlert}
                <RouteTransitionShell>{children}</RouteTransitionShell>
              </main>
            </div>
          </div>

          <MobileNavDrawer
            open={mobileDrawerOpen}
            onClose={() => setMobileDrawerOpen(false)}
            domainGroups={domainGroups}
            activeModuleKey={currentModule.key}
            tenantName={tenantName}
            tenantLogoUrl={shopLogoUrl}
            roleName={roleLabel}
            userName={session.user.fullName}
            userEmail={session.user.email}
          />
          <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        </div>
      </PageHeaderSlotProvider>
    </TenantPaymentMethodsProvider>
  );
}
