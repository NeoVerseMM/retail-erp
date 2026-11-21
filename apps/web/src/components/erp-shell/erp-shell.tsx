"use client";

import { ChevronRight, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";
import { AdminUtilityBar } from "./admin-utility-bar";
import { CommandPalette } from "./command-palette";
import { EnvironmentBanner } from "./environment-banner";
import { findModuleByPathname, getVisibleDomainGroups, getVisibleModules } from "./erp-navigation";

interface ErpShellProps {
  readonly children: ReactNode;
}

export function ErpShell({ children }: ErpShellProps) {
  const pathname = usePathname();
  const { hasPermission } = useAuth();
  const { preferences, errorMessage: prefsError, clearError: clearPrefsError } = usePreferences();
  const { t } = useI18n();
  const [commandOpen, setCommandOpen] = useState(false);

  const visibleDomains = getVisibleDomainGroups(hasPermission);
  const visibleModules = getVisibleModules(hasPermission);
  const currentModule = findModuleByPathname(pathname);

  useEffect(() => {
    function onGlobalKeyDown(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => {
      window.removeEventListener("keydown", onGlobalKeyDown);
    };
  }, []);

  function isRouteActive(href: string): boolean {
    if (href === "/admin") {
      return pathname === "/admin";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const breadcrumbs = (
    <div
      role="region"
      aria-label={t.shell.breadcrumbsLabel}
      className="print-hidden mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300"
    >
      <span>{t.domains[currentModule.domain]}</span>
      <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
      <span className="font-semibold text-slate-900 dark:text-slate-100">
        {t.nav[currentModule.key]}
      </span>
    </div>
  );

  const preferencesErrorBanner = prefsError ? (
    <Alert variant="destructive" className="mb-4 flex items-center justify-between gap-4">
      <div>
        <AlertTitle>{t.common.preferencesSyncError}</AlertTitle>
        <AlertDescription>{prefsError}</AlertDescription>
      </div>
      <Button type="button" size="sm" variant="outline" onClick={clearPrefsError}>
        {t.common.dismiss}
      </Button>
    </Alert>
  ) : null;

  const layout = preferences.navigationLayout;

  if (layout === "TOP_MENU") {
    return (
      <div
        data-testid="erp-shell"
        data-layout="TOP_MENU"
        className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      >
        <header className="sticky top-0 z-20 shadow-xs">
          <EnvironmentBanner />
          <AdminUtilityBar onOpenCommandPalette={() => setCommandOpen(true)} />
          <nav
            aria-label={t.shell.primaryNavLabel}
            className="border-b border-slate-200 bg-slate-50/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95"
          >
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
              {visibleDomains.map((group) => (
                <div
                  key={group.domain}
                  className="flex flex-wrap items-center gap-1 border-r border-slate-200 pr-3 last:border-r-0 dark:border-slate-700"
                >
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {t.domains[group.domain]}
                  </span>
                  {group.modules.map((mod) => {
                    const active = isRouteActive(mod.href);
                    const Icon = mod.icon;
                    return (
                      <Link
                        key={mod.key}
                        href={mod.href}
                        aria-current={active ? "page" : undefined}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border border-slate-300 bg-white font-semibold text-slate-950 shadow-2xs dark:border-sky-500/50 dark:bg-slate-800 dark:text-sky-300"
                            : "text-slate-700 hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.nav[mod.key]}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>
        </header>

        <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
          {breadcrumbs}
          {preferencesErrorBanner}
          {children}
        </main>

        <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
      </div>
    );
  }

  if (layout === "TILES") {
    return (
      <div
        data-testid="erp-shell"
        data-layout="TILES"
        className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      >
        <header className="sticky top-0 z-20 shadow-xs">
          <EnvironmentBanner />
          <AdminUtilityBar onOpenCommandPalette={() => setCommandOpen(true)} />
          <nav
            aria-label={t.shell.primaryNavLabel}
            className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-2 px-4 py-2 sm:px-6">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="tiles-all-modules-button"
                className="h-7 gap-1.5 px-2.5 text-xs"
                onClick={() => setCommandOpen(true)}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.common.allModules}</span>
              </Button>
              <div className="flex flex-wrap items-center gap-1">
                {visibleModules.map((mod) => {
                  const active = isRouteActive(mod.href);
                  return (
                    <Link
                      key={mod.key}
                      href={mod.href}
                      aria-current={active ? "page" : undefined}
                      className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border border-slate-300 bg-white font-semibold text-slate-950 dark:border-sky-500/50 dark:bg-slate-800 dark:text-sky-300"
                          : "text-slate-700 hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                      }`}
                    >
                      {t.nav[mod.key]}
                    </Link>
                  );
                })}
              </div>
            </div>
          </nav>
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
          {breadcrumbs}
          {preferencesErrorBanner}
          {children}
        </main>

        <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
      </div>
    );
  }

  // Default: DRAWER layout (collapsible 6-domain left rail + sticky top utility bar)
  const isCollapsed = preferences.sidebarCollapsed;

  return (
    <div
      data-testid="erp-shell"
      data-layout="DRAWER"
      className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <header className="sticky top-0 z-20">
        <EnvironmentBanner />
        <AdminUtilityBar onOpenCommandPalette={() => setCommandOpen(true)} showSidebarToggle />
      </header>

      <div className="mx-auto flex max-w-[1600px] flex-col md:flex-row">
        <aside
          data-testid="erp-drawer-sidebar"
          data-collapsed={String(isCollapsed)}
          className={`print-hidden shrink-0 border-b border-slate-200 bg-white transition-[width] duration-150 dark:border-slate-800 dark:bg-slate-900 md:min-h-[calc(100vh-5.5rem)] md:border-r md:border-b-0 ${
            isCollapsed ? "md:w-[64px]" : "md:w-[260px]"
          }`}
        >
          <nav
            aria-label={t.shell.primaryNavLabel}
            className="flex flex-wrap gap-3 p-3 md:flex-col md:gap-4"
          >
            {visibleDomains.map((group) => (
              <div key={group.domain} className="space-y-1">
                {!isCollapsed ? (
                  <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t.domains[group.domain]}
                  </p>
                ) : null}
                <ul className="flex flex-wrap gap-1 md:flex-col">
                  {group.modules.map((mod) => {
                    const active = isRouteActive(mod.href);
                    const Icon = mod.icon;
                    return (
                      <li key={mod.key}>
                        <Link
                          href={mod.href}
                          aria-current={active ? "page" : undefined}
                          title={t.nav[mod.key]}
                          className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors ${
                            isCollapsed ? "md:justify-center md:px-2" : ""
                          } ${
                            active
                              ? "border-l-2 border-slate-900 bg-slate-100 font-semibold text-slate-950 dark:border-sky-400 dark:bg-slate-800 dark:text-sky-300"
                              : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800/70 dark:hover:text-white"
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className={isCollapsed ? "md:sr-only" : ""}>{t.nav[mod.key]}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6">
          {breadcrumbs}
          {preferencesErrorBanner}
          {children}
        </main>
      </div>

      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  );
}
