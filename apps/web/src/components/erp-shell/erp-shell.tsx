"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { AdminUtilityBar } from "@/components/erp-shell/admin-utility-bar";
import { CommandPalette } from "@/components/erp-shell/command-palette";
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

  const breadcrumbs =
    currentModule.key === "dashboard" ? null : (
      <nav
        aria-label={t.shell.breadcrumbsLabel}
        className="mb-2 flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-muted)]"
      >
        <span>{t.domains[currentModule.domain]}</span>
        <ChevronRight className="size-3 shrink-0" aria-hidden="true" />
        <span className="font-semibold text-[var(--text-primary)]">{t.nav[currentModule.key]}</span>
      </nav>
    );

  const prefErrorAlert = errorMessage ? (
    <Alert variant="destructive" className="mb-2.5 flex items-center justify-between gap-3">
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
        className="flex min-h-dvh flex-col bg-transparent text-[var(--text-primary)]"
      >
        <AdminUtilityBar
          activeModuleKey={currentModule.key}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
        />
        <TopMenuBar domainGroups={domainGroups} activeModuleKey={currentModule.key} />

        <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-3 py-3 sm:px-4 lg:px-5">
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
        className="flex min-h-dvh flex-col bg-transparent text-[var(--text-primary)]"
      >
        <AdminUtilityBar
          activeModuleKey={currentModule.key}
          onOpenCommandPalette={() => setPaletteOpen(true)}
        />

        <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-3 py-3 sm:px-4 lg:px-5">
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
      className="flex min-h-dvh flex-col bg-transparent text-[var(--text-primary)]"
    >
      <div className="flex min-w-0 flex-1">
        <aside
          data-testid="erp-drawer-sidebar"
          data-collapsed={isCollapsed ? "true" : "false"}
          className={`erp-surface-sidebar hidden shrink-0 flex-col border-r transition-[width] duration-150 print-hidden lg:sticky lg:top-0 lg:flex lg:h-dvh ${
            isCollapsed ? "w-14" : "w-56"
          }`}
        >
          <div className="flex min-h-12 items-center border-b border-[var(--border-subtle)] px-2.5">
            <Link
              href="/admin"
              className={`flex min-w-0 items-center gap-2 rounded-[var(--radius-control-web)] px-1 py-1 text-xs font-semibold text-[var(--text-primary)] sm:text-[13px] ${
                isCollapsed ? "mx-auto justify-center" : ""
              }`}
              title={tenant.name}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-primary)] text-[11px] font-bold text-[var(--accent-primary-ink)]">
                {tenant.name.slice(0, 2).toUpperCase()}
              </span>
              {!isCollapsed ? <span className="truncate">{tenant.name}</span> : null}
            </Link>
          </div>

          <nav
            aria-label={t.shell.primaryNavLabel}
            className="flex-1 space-y-3 overflow-y-auto px-2 py-2.5"
          >
            {domainGroups.map((group) => (
              <div key={group.domain} className="space-y-0.5">
                {!isCollapsed ? (
                  <p className="px-2 pb-0.5 text-[11px] font-medium text-[var(--text-muted)]">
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
                          className={`relative flex items-center gap-2 rounded-[var(--radius-control-web)] px-2.5 py-1.5 text-[13px] transition-colors ${
                            isCollapsed ? "justify-center" : ""
                          } ${
                            active
                              ? "bg-[var(--bg-surface-muted)] font-semibold text-[var(--text-primary)]"
                              : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <Icon
                            className={`size-4 shrink-0 ${active ? "text-[var(--accent-interactive)]" : ""}`}
                            aria-hidden="true"
                          />
                          <span className={isCollapsed ? "sr-only" : "line-clamp-2 leading-snug"}>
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
            <div className="border-t border-[var(--border-subtle)] p-2">
              <Link
                href="/admin/profile"
                data-testid="sidebar-user-profile-link"
                title={t.shell.myProfileLinkLabel}
                className="block rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
              >
                <p className="truncate font-semibold text-[var(--text-primary)]">
                  {session.user.fullName}
                </p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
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
          <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-3 py-3 sm:px-4 lg:px-5">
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
