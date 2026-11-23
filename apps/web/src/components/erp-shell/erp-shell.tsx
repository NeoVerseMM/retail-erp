"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { AdminUtilityBar } from "@/components/erp-shell/admin-utility-bar";
import { CommandPalette } from "@/components/erp-shell/command-palette";
import { EnvironmentBanner } from "@/components/erp-shell/environment-banner";
import {
  findModuleByPathname,
  getVisibleDomainGroups,
} from "@/components/erp-shell/erp-navigation";
import { MobileNavDrawer } from "@/components/erp-shell/mobile-nav-drawer";
import { TopMenuBar } from "@/components/erp-shell/top-menu-bar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";

export function ErpShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const { session, hasPermission } = useAuth();
  const { preferences, errorMessage, clearError } = usePreferences();
  const { t } = useI18n();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (!session?.tenant) {
    return null;
  }

  const tenant = session.tenant;
  const domainGroups = getVisibleDomainGroups(hasPermission);
  const currentModule = findModuleByPathname(pathname);
  const layout = preferences.navigationLayout;
  const activeMembership = session.memberships.find(
    (membership) => membership.tenantId === tenant.id,
  );
  const roleLabel = activeMembership?.isOwner ? t.profile.ownerRoleLabel : t.profile.staffRoleLabel;

  const breadcrumbs = (
    <nav
      aria-label={t.shell.breadcrumbsLabel}
      className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
    >
      <span>{t.domains[currentModule.domain]}</span>
      <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="font-semibold text-slate-900 dark:text-slate-100">
        {t.nav[currentModule.key]}
      </span>
    </nav>
  );

  const prefErrorAlert = errorMessage ? (
    <Alert variant="destructive" className="mb-4 flex items-center justify-between gap-3">
      <div>
        <AlertTitle>{t.common.preferencesSyncError}</AlertTitle>
        <AlertDescription>{errorMessage}</AlertDescription>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={clearError}>
        {t.common.dismiss}
      </Button>
    </Alert>
  ) : null;

  if (layout === "TOP_MENU") {
    return (
      <div
        data-testid="erp-shell"
        data-layout="TOP_MENU"
        className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      >
        <EnvironmentBanner />
        <AdminUtilityBar
          activeModuleKey={currentModule.key}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
        />
        <TopMenuBar domainGroups={domainGroups} activeModuleKey={currentModule.key} />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8">
          {breadcrumbs}
          {prefErrorAlert}
          {children}
        </main>

        <MobileNavDrawer
          open={mobileDrawerOpen}
          onClose={() => setMobileDrawerOpen(false)}
          domainGroups={domainGroups}
          activeModuleKey={currentModule.key}
          tenantName={tenant.name}
          roleName={roleLabel}
          userName={session.user.fullName}
          userEmail={session.user.email}
        />
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      </div>
    );
  }

  if (layout === "TILES") {
    return (
      <div
        data-testid="erp-shell"
        data-layout="TILES"
        className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      >
        <EnvironmentBanner />
        <AdminUtilityBar
          activeModuleKey={currentModule.key}
          onOpenCommandPalette={() => setPaletteOpen(true)}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8">
          {breadcrumbs}
          {prefErrorAlert}
          {children}
        </main>

        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      </div>
    );
  }

  // Default: DRAWER layout with collapsible desktop sidebar + mobile swipe drawer
  const isCollapsed = preferences.sidebarCollapsed;

  return (
    <div
      data-testid="erp-shell"
      data-layout="DRAWER"
      className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
    >
      <EnvironmentBanner />
      <div className="flex flex-1">
        <aside
          data-testid="erp-drawer-sidebar"
          data-collapsed={isCollapsed ? "true" : "false"}
          className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 print-hidden lg:sticky lg:top-0 lg:flex lg:h-dvh dark:border-slate-800 dark:bg-slate-900 ${
            isCollapsed ? "w-16" : "w-64"
          }`}
        >
          <div className="flex min-h-14 items-center border-b border-slate-200 px-3 dark:border-slate-800">
            <Link
              href="/admin"
              className={`flex min-w-0 items-center gap-2.5 rounded-md px-1 py-1 text-sm font-semibold text-slate-900 dark:text-slate-100 ${
                isCollapsed ? "mx-auto justify-center" : ""
              }`}
              title={tenant.name}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-sky-400 dark:text-slate-950">
                {tenant.name.slice(0, 2).toUpperCase()}
              </span>
              {!isCollapsed ? <span className="truncate">{tenant.name}</span> : null}
            </Link>
          </div>

          <nav
            aria-label={t.shell.primaryNavLabel}
            className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
          >
            {domainGroups.map((group) => (
              <div key={group.domain} className="space-y-1">
                {!isCollapsed ? (
                  <p className="px-2.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    {t.domains[group.domain]}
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
                          title={t.nav[mod.key]}
                          aria-label={isCollapsed ? t.nav[mod.key] : undefined}
                          aria-current={active ? "page" : undefined}
                          className={`relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                            isCollapsed ? "justify-center" : ""
                          } ${
                            active
                              ? "bg-sky-50 font-semibold text-sky-950 ring-1 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-100 dark:ring-sky-800/70"
                              : "font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                          }`}
                        >
                          {active ? (
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-1.5 start-0.5 w-[3px] rounded-full bg-sky-700 dark:bg-sky-400"
                            />
                          ) : null}
                          <Icon
                            className={`size-4 shrink-0 ${active ? "text-sky-700 dark:text-sky-400" : ""}`}
                            aria-hidden="true"
                          />
                          <span className={isCollapsed ? "sr-only" : "truncate"}>
                            {t.nav[mod.key]}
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
            <div className="border-t border-slate-200 p-2.5 dark:border-slate-800">
              <Link
                href="/admin/profile"
                data-testid="sidebar-user-profile-link"
                title={t.shell.myProfileLinkLabel}
                className="block rounded-lg px-2 py-2 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100"
              >
                <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                  {session.user.fullName}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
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
          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8">
            {breadcrumbs}
            {prefErrorAlert}
            {children}
          </main>
        </div>
      </div>

      <MobileNavDrawer
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        domainGroups={domainGroups}
        activeModuleKey={currentModule.key}
        tenantName={tenant.name}
        roleName={roleLabel}
        userName={session.user.fullName}
        userEmail={session.user.email}
      />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
