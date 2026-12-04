"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AdminUtilityBar } from "@/components/erp-shell/admin-utility-bar";
import { CommandPalette } from "@/components/erp-shell/command-palette";
import {
  findModuleByPathname,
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

  const shopProfileQuery = useQuery({
    queryKey: ["shop-profile"],
    enabled: Boolean(session?.tenant),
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
  const tenantName = shopProfileQuery.data?.name || tenant?.name || "";
  const shopLogoUrl = shopProfileQuery.data?.logoUrl ?? null;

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

  const domainGroups = getVisibleDomainGroups(hasPermission);
  const layout = preferences.navigationLayout;
  const activeMembership = session.memberships.find(
    (membership) => membership.tenantId === tenant.id,
  );
  const roleLabel = activeMembership?.isOwner
    ? t("profile.ownerRoleLabel")
    : t("profile.staffRoleLabel");

  const prefErrorAlert = errorMessage ? (
    <Alert variant="destructive" className="mb-2.5 flex items-center justify-between gap-3">
      <div>
        <AlertTitle>{t("common.preferencesSyncError")}</AlertTitle>
        <AlertDescription>{errorMessage}</AlertDescription>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={clearError}>
        {t("common.dismiss")}
      </Button>
    </Alert>
  ) : null;

  if (layout === "TOP_MENU") {
    return (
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

          <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-2.5 py-2 sm:px-3.5 lg:px-4">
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
    );
  }

  // Default: DRAWER layout with collapsible desktop sidebar + mobile swipe drawer
  const isCollapsed = preferences.sidebarCollapsed;

  return (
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
            className={`erp-surface-sidebar hidden shrink-0 flex-col border-r print-hidden lg:sticky lg:top-0 lg:flex lg:h-dvh ${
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
              className="flex-1 space-y-2 overflow-y-auto px-1.5 py-2"
            >
              {domainGroups.map((group) => (
                <div key={group.domain} className="space-y-0.5">
                  {!isCollapsed ? (
                    <p className="erp-type-label px-2 pb-0.5 font-medium text-[var(--text-muted)]">
                      {t(`domains.${group.domain}`)}
                    </p>
                  ) : null}
                  <ul className="space-y-0.5">
                    {group.modules.map((mod) => {
                      const Icon = mod.icon;
                      const active = mod.key === currentModule.key;
                      return (
                        <li key={mod.key}>
                          <Link
                            href={mod.href}
                            title={t(`nav.${mod.key}`)}
                            aria-label={isCollapsed ? t(`nav.${mod.key}`) : undefined}
                            aria-current={active ? "page" : undefined}
                            className={`erp-type-navigation-label relative flex items-center gap-2 rounded-[var(--radius-control-web)] px-2 py-1 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
                              isCollapsed ? "justify-center" : ""
                            } ${
                              active
                                ? "bg-[var(--bg-surface-muted)] font-semibold text-[var(--text-primary)]"
                                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <Icon
                              className={`size-3.5 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                              aria-hidden="true"
                            />
                            <span className={isCollapsed ? "sr-only" : "line-clamp-2"}>
                              {t(`nav.${mod.key}`)}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>

            {!isCollapsed && activeMembership ? (
              <div className="border-t border-[var(--border-subtle)] p-1.5">
                <Link
                  href="/admin/profile"
                  data-testid="sidebar-user-profile-link"
                  title={t("nav.profile")}
                  className="block rounded-[var(--radius-sm)] px-2 py-1 text-[var(--text-muted)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                >
                  <p className="erp-type-navigation-label truncate font-semibold text-[var(--text-primary)]">
                    {session.user.fullName}
                  </p>
                  <p className="erp-type-caption truncate text-[var(--text-muted)]">
                    {roleLabel} · {session.user.email}
                  </p>
                </Link>
              </div>
            ) : null}
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <AdminUtilityBar
              activeModuleKey={currentModule.key}
              onOpenCommandPalette={() => setPaletteOpen(true)}
              onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
            />
            <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-2.5 py-2 sm:px-3.5 lg:px-4">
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
  );
}
