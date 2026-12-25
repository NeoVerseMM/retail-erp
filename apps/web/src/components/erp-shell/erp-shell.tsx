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
import { getUserInitials } from "@/components/erp-shell/user-initials";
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

            <main className="w-full min-w-0 flex-1 px-3 py-3 sm:px-4 sm:py-3.5 lg:px-5">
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

  // Default: DRAWER layout with Option B recessed architectural rail (no accent bar) + mobile swipe drawer
  const isCollapsed = preferences.sidebarCollapsed;
  const displayName = session.user.fullName.trim() || session.user.email || "";
  const { initials: userInitials, isMyanmar: isMyanmarInitials } = getUserInitials(
    session.user.fullName,
    session.user.email,
  );
  const brandCaption = tenant.domainCode ? `${tenant.domainCode} · ${roleLabel}` : roleLabel;

  const sidebarFooterContent = (
    <>
      <span
        aria-hidden="true"
        className="erp-btn-primary inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-circle)] border text-[var(--accent-primary-ink)]"
      >
        <span
          className={
            isMyanmarInitials
              ? "erp-type-caption font-myanmar font-semibold text-[var(--accent-primary-ink)]"
              : "erp-type-caption font-bold tracking-tight text-[var(--accent-primary-ink)]"
          }
        >
          {userInitials}
        </span>
      </span>
      {!isCollapsed ? (
        <span className="min-w-0 flex-1">
          <span className="erp-type-navigation-label block truncate font-semibold text-[var(--text-primary)]">
            {displayName}
          </span>
          <span className="erp-type-caption block truncate text-[var(--text-muted)]">
            {roleLabel}
          </span>
        </span>
      ) : null}
    </>
  );

  return (
    <TenantPaymentMethodsProvider paymentMethods={verifiedShopProfile?.paymentMethods}>
      <PageHeaderSlotProvider>
        <div
          data-testid="erp-shell"
          data-layout="DRAWER"
          className="flex min-h-dvh flex-col bg-transparent text-[var(--text-primary)]"
        >
          <div className="erp-shell-rail-layout flex min-w-0 flex-1 print:p-0 lg:py-2 lg:pe-2 lg:ps-0">
            <aside
              data-testid="erp-drawer-sidebar"
              data-collapsed={isCollapsed ? "true" : "false"}
              className={`erp-sidebar-float hidden shrink-0 flex-col overflow-x-hidden transition-[width] duration-[var(--motion-normal)] ease-[var(--ease-standard)] print-hidden lg:sticky lg:top-2 lg:flex lg:h-[calc(100dvh-1rem)] lg:self-start ${
                isCollapsed ? "w-[62px]" : "w-[244px]"
              }`}
            >
              <div
                className={`flex min-h-12 shrink-0 items-center py-1.5 ${
                  isCollapsed ? "justify-center px-2" : "px-3.5"
                }`}
              >
                <Link
                  href="/admin"
                  className={`flex min-w-0 items-center gap-2.5 rounded-[var(--radius-control-web)] py-0.5 text-[var(--text-primary)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                    isCollapsed ? "justify-center px-0" : "flex-1 px-0.5"
                  }`}
                  title={tenantName}
                  aria-label={isCollapsed ? tenantName : undefined}
                >
                  <ShopBrandMark
                    name={tenantName}
                    logoUrl={shopLogoUrl}
                    size="sm"
                    className="size-7"
                  />
                  {!isCollapsed ? (
                    <span className="min-w-0 flex-1">
                      <span className="erp-type-navigation-label block truncate font-semibold text-[var(--text-primary)]">
                        {tenantName}
                      </span>
                      <span className="erp-type-caption block truncate text-[var(--text-muted)]">
                        {brandCaption}
                      </span>
                    </span>
                  ) : null}
                </Link>
              </div>

              <nav
                aria-label={t("shell.primaryNavLabel")}
                className={`flex flex-1 flex-col overflow-y-auto py-2.5 ${
                  isCollapsed ? "px-2" : "px-2.5"
                }`}
              >
                <div className={isCollapsed ? "space-y-2.5" : "space-y-4"}>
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
                              className={`group erp-type-navigation-label relative flex min-h-[34px] items-center rounded-[var(--radius-control-web)] transition-[background-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                                isCollapsed
                                  ? "mx-auto h-9 w-10 justify-center px-0 py-0"
                                  : "w-full gap-2.5 px-2.5 py-1.5"
                              } ${
                                active
                                  ? "erp-nav-active font-semibold"
                                  : "text-[var(--text-secondary)] hover:bg-[var(--t1-nav-hover-bg)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              <Icon
                                className={`size-4 shrink-0 transition-colors duration-[var(--motion-fast)] ${
                                  active || isPos
                                    ? "text-[var(--accent-interactive)]"
                                    : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                                }`}
                                strokeWidth={1.85}
                                aria-hidden="true"
                              />
                              <span className={isCollapsed ? "sr-only" : "min-w-0 flex-1 truncate"}>
                                {t(`nav.${mod.key}`)}
                              </span>
                              {isPos && !active && !isCollapsed ? (
                                <span
                                  aria-hidden="true"
                                  className="erp-type-caption shrink-0 rounded-[var(--radius-pill)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-1.5 py-0.5 leading-snug font-semibold text-[var(--accent-interactive)]"
                                >
                                  POS
                                </span>
                              ) : null}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}

                  {sidebarNav.clusters.map((cluster) => (
                    <div key={cluster.key} className="space-y-0.5">
                      {isCollapsed ? (
                        <div
                          className="erp-sidebar-divider my-2"
                          role="separator"
                          aria-hidden="true"
                        />
                      ) : (
                        <p className="erp-type-label px-2.5 pb-1 font-medium text-[var(--text-muted)]">
                          {t(`shell.clusters.${cluster.key}`)}
                        </p>
                      )}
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
                                className={`group erp-type-navigation-label relative flex min-h-[34px] items-center rounded-[var(--radius-control-web)] transition-[background-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                                  isCollapsed
                                    ? "mx-auto h-9 w-10 justify-center px-0 py-0"
                                    : "w-full gap-2.5 px-2.5 py-1.5"
                                } ${
                                  active
                                    ? "erp-nav-active font-semibold"
                                    : "text-[var(--text-secondary)] hover:bg-[var(--t1-nav-hover-bg)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                <Icon
                                  className={`size-4 shrink-0 transition-colors duration-[var(--motion-fast)] ${
                                    active
                                      ? "text-[var(--accent-interactive)]"
                                      : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                                  }`}
                                  strokeWidth={1.85}
                                  aria-hidden="true"
                                />
                                <span
                                  className={isCollapsed ? "sr-only" : "min-w-0 flex-1 truncate"}
                                >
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
                  <div
                    className={
                      isCollapsed ? "mt-2.5" : "mt-4 border-t border-[var(--border-subtle)] pt-3"
                    }
                  >
                    {isCollapsed ? (
                      <>
                        <div
                          className="erp-sidebar-divider my-2"
                          role="separator"
                          aria-hidden="true"
                        />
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
                                  className={`group erp-type-navigation-label relative mx-auto flex h-9 w-10 min-h-[34px] items-center justify-center rounded-[var(--radius-control-web)] px-0 py-0 transition-[background-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                                    active
                                      ? "erp-nav-active font-semibold"
                                      : "text-[var(--text-secondary)] hover:bg-[var(--t1-nav-hover-bg)] hover:text-[var(--text-primary)]"
                                  }`}
                                >
                                  <Icon
                                    className={`size-4 shrink-0 transition-colors duration-[var(--motion-fast)] ${
                                      active
                                        ? "text-[var(--accent-interactive)]"
                                        : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                                    }`}
                                    strokeWidth={1.85}
                                    aria-hidden="true"
                                  />
                                  <span className="sr-only">{t(`nav.${mod.key}`)}</span>
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </>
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
                          className={`group erp-type-navigation-label flex min-h-[34px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-[var(--radius-control-web)] px-2.5 py-1.5 font-medium transition-[background-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                            isAdminRoute && !adminMenuOpen
                              ? "erp-nav-active font-semibold"
                              : "text-[var(--text-secondary)] hover:bg-[var(--t1-nav-hover-bg)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Settings
                              className={`size-4 shrink-0 transition-colors duration-[var(--motion-fast)] ${
                                isAdminRoute && !adminMenuOpen
                                  ? "text-[var(--accent-interactive)]"
                                  : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                              }`}
                              strokeWidth={1.85}
                              aria-hidden="true"
                            />
                            <span className="truncate">{t("shell.settingsAndStaff")}</span>
                          </span>
                          <ChevronRight
                            className={`size-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-[var(--motion-fast)] ease-[var(--ease-standard)] ${
                              adminMenuOpen ? "rotate-90" : ""
                            }`}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </button>

                        {adminMenuOpen ? (
                          <ul className="erp-enter-subtle erp-sidebar-tree mt-1 space-y-0.5">
                            {sidebarNav.adminModules.map((mod) => {
                              const Icon = mod.icon;
                              const active = mod.key === currentModule.key;
                              return (
                                <li key={mod.key}>
                                  <Link
                                    href={mod.href}
                                    title={t(`nav.${mod.key}`)}
                                    aria-current={active ? "page" : undefined}
                                    className={`group erp-type-navigation-label relative flex min-h-[32px] items-center gap-2.5 rounded-[var(--radius-control-web)] px-2.5 py-1 transition-[background-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                                      active
                                        ? "erp-nav-active font-semibold"
                                        : "text-[var(--text-secondary)] hover:bg-[var(--t1-nav-hover-bg)] hover:text-[var(--text-primary)]"
                                    }`}
                                  >
                                    <Icon
                                      className={`size-4 shrink-0 transition-colors duration-[var(--motion-fast)] ${
                                        active
                                          ? "text-[var(--accent-interactive)]"
                                          : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                                      }`}
                                      strokeWidth={1.85}
                                      aria-hidden="true"
                                    />
                                    <span className="min-w-0 flex-1 truncate">
                                      {t(`nav.${mod.key}`)}
                                    </span>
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

              <div
                className={`shrink-0 border-t border-[var(--border-subtle)] ${
                  isCollapsed ? "flex justify-center p-2" : "p-2.5"
                }`}
              >
                {posPinActive ? (
                  <div
                    title={displayName}
                    className={`flex min-w-0 items-center rounded-[var(--radius-control-web)] ${
                      isCollapsed ? "justify-center p-1" : "gap-2.5 px-2 py-1.5"
                    }`}
                  >
                    {sidebarFooterContent}
                  </div>
                ) : (
                  <Link
                    href="/admin/profile"
                    title={displayName}
                    aria-label={isCollapsed ? `${displayName} — ${t("nav.profile")}` : undefined}
                    className={`flex min-w-0 items-center rounded-[var(--radius-control-web)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[var(--t1-nav-hover-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                      isCollapsed ? "justify-center p-1" : "gap-2.5 px-2 py-1.5"
                    }`}
                  >
                    {sidebarFooterContent}
                  </Link>
                )}
              </div>
            </aside>

            <div className="erp-workspace-frame">
              <AdminUtilityBar
                activeModuleKey={currentModule.key}
                onOpenCommandPalette={() => setPaletteOpen(true)}
                onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
              />
              <main className="w-full min-w-0 flex-1 px-3 py-3 sm:px-4 sm:py-3.5 lg:px-5">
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
