"use client";

import {
  Activity,
  Building2,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Shield,
  Sun,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { getUserInitials } from "@/components/erp-shell/user-initials";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslationKey } from "@/i18n/types";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/auth-provider";
import type { AppLocale } from "@/providers/preferences-helpers";
import { usePreferences } from "@/providers/preferences-provider";

interface PlatformNavItem {
  readonly href: string;
  readonly labelKey: TranslationKey;
  readonly icon: typeof LayoutDashboard;
  readonly matchExact?: boolean;
}

const PLATFORM_NAV_ITEMS: readonly PlatformNavItem[] = [
  { href: "/platform", labelKey: "platform.navOverview", icon: LayoutDashboard, matchExact: true },
  { href: "/platform/tenants", labelKey: "platform.navTenants", icon: Building2 },
  { href: "/platform/billing", labelKey: "platform.navBilling", icon: ReceiptText },
  { href: "/platform/plans", labelKey: "platform.navPlans", icon: CreditCard },
  { href: "/platform/audit-logs", labelKey: "platform.navAuditHealth", icon: Activity },
];

export function PlatformShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, logout } = useAuth();
  const { preferences, resolvedTheme, updatePreferences } = usePreferences();
  const { t, locale } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signOutDialogOpen, setSignOutDialogOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const isCollapsed = preferences.sidebarCollapsed;
  const displayName = session?.user.fullName?.trim() || session?.user.email || "";
  const { initials: userInitials, isMyanmar: isMyanmarInitials } = getUserInitials(
    session?.user.fullName,
    session?.user.email,
  );

  const isActive = (item: PlatformNavItem): boolean => {
    if (item.matchExact) {
      return pathname === item.href;
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  async function handleConfirmLogout(): Promise<void> {
    if (isSigningOut) {
      return;
    }
    setIsSigningOut(true);
    try {
      setMobileMenuOpen(false);
      await logout();
      setSignOutDialogOpen(false);
      router.replace("/login/platform");
    } finally {
      setIsSigningOut(false);
    }
  }

  function handleToggleTheme(): void {
    void updatePreferences({ themeMode: resolvedTheme === "DARK" ? "LIGHT" : "DARK" });
  }

  const activeNav = PLATFORM_NAV_ITEMS.find((item) => isActive(item));

  function renderNavLinks(collapsed: boolean): ReactNode {
    return (
      <nav
        aria-label={t("platform.consoleTitle")}
        className={cn("flex flex-1 flex-col overflow-y-auto py-2.5", collapsed ? "px-2" : "px-2.5")}
      >
        {!collapsed ? (
          <p className="erp-type-label px-2.5 pb-1 font-medium text-[var(--text-muted)]">
            {t("platform.consoleSubtitle")}
          </p>
        ) : null}
        <ul className="space-y-0.5">
          {PLATFORM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  title={t(item.labelKey)}
                  aria-label={collapsed ? t(item.labelKey) : undefined}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "group erp-type-navigation-label relative flex items-center rounded-[var(--radius-control-web)] transition-[background-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
                    collapsed
                      ? "mx-auto h-9 w-10 min-h-[34px] justify-center px-0 py-0"
                      : "min-h-[44px] w-full gap-2.5 px-2.5 py-1.5 lg:min-h-[34px]",
                    active
                      ? "erp-nav-active font-semibold"
                      : "text-[var(--text-secondary)] hover:bg-[var(--t1-nav-hover-bg)] hover:text-[var(--text-primary)]",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-4 shrink-0 transition-colors duration-[var(--motion-fast)]",
                      active
                        ? "text-[var(--accent-interactive)]"
                        : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]",
                    )}
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <span className={collapsed ? "sr-only" : "min-w-0 flex-1 truncate"}>
                    {t(item.labelKey)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  function renderAccountFooter(collapsed: boolean): ReactNode {
    const avatarBadge = (
      <span
        title={collapsed ? displayName : undefined}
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
    );

    if (collapsed) {
      return (
        <div className="flex shrink-0 flex-col items-center gap-1.5 border-t border-[var(--border-subtle)] px-2 py-2.5">
          {avatarBadge}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid="platform-logout-button"
            aria-label={t("common.signOut")}
            title={t("common.signOut")}
            className="size-8 min-h-[max(var(--control-height-sm),var(--target-size))] min-w-[max(var(--control-height-sm),var(--target-size))] shrink-0 text-[var(--text-muted)] hover:text-[var(--status-danger-fg)]"
            onClick={() => {
              setMobileMenuOpen(false);
              setSignOutDialogOpen(true);
            }}
          >
            <LogOut className="size-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          </Button>
        </div>
      );
    }

    return (
      <div className="shrink-0 border-t border-[var(--border-subtle)] p-2.5">
        <div className="flex items-center gap-2 rounded-[var(--radius-control-web)] px-1.5 py-1">
          {avatarBadge}
          <div className="min-w-0 flex-1">
            <p className="erp-type-navigation-label truncate font-semibold text-[var(--text-primary)]">
              {displayName}
            </p>
            <p className="erp-type-caption truncate text-[var(--text-muted)]">
              {session?.user.email}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid="platform-logout-button"
            aria-label={t("common.signOut")}
            title={t("common.signOut")}
            className="size-9 min-h-[max(var(--control-height-md),var(--target-size))] min-w-[max(var(--control-height-md),var(--target-size))] shrink-0 text-[var(--text-muted)] hover:text-[var(--status-danger-fg)] lg:size-8 lg:min-h-[max(var(--control-height-sm),var(--target-size))] lg:min-w-[max(var(--control-height-sm),var(--target-size))]"
            onClick={() => {
              setMobileMenuOpen(false);
              setSignOutDialogOpen(true);
            }}
          >
            <LogOut className="size-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      lang={locale === "MY" ? "my" : "en"}
      data-locale={locale}
      data-testid="platform-shell"
      className={cn(
        "erp-shell-rail-layout flex min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] print:p-0 lg:py-2 lg:pe-2 lg:ps-0",
        locale === "MY" && "font-myanmar",
      )}
    >
      {/* Desktop Recessed Architectural Rail (Option B, no accent bar) */}
      <aside
        data-testid="platform-drawer-sidebar"
        data-collapsed={isCollapsed ? "true" : "false"}
        className={cn(
          "erp-sidebar-float hidden shrink-0 flex-col overflow-x-hidden transition-[width] duration-[var(--motion-normal)] ease-[var(--ease-standard)] print-hidden lg:sticky lg:top-2 lg:flex lg:h-[calc(100dvh-1rem)] lg:self-start",
          isCollapsed ? "w-[62px]" : "w-[244px]",
        )}
      >
        <div
          className={cn(
            "flex min-h-12 shrink-0 items-center py-1.5",
            isCollapsed ? "justify-center px-2" : "px-3.5",
          )}
        >
          <Link
            href="/platform"
            title={t("platform.consoleTitle")}
            aria-label={isCollapsed ? t("platform.consoleTitle") : undefined}
            className={cn(
              "flex min-w-0 items-center gap-2.5 rounded-[var(--radius-control-web)] py-0.5 text-[var(--text-primary)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]",
              isCollapsed ? "justify-center px-0" : "flex-1 px-0.5",
            )}
          >
            <span
              aria-hidden="true"
              className="erp-btn-primary inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] border text-[var(--accent-primary-ink)]"
            >
              <Shield className="size-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            </span>
            {!isCollapsed ? (
              <span className="min-w-0 flex-1">
                <span className="erp-type-navigation-label block truncate font-semibold text-[var(--text-primary)]">
                  {t("platform.consoleTitle")}
                </span>
                <span className="erp-type-caption block truncate text-[var(--text-muted)]">
                  {t("platform.masterRoleBadge")}
                </span>
              </span>
            ) : null}
          </Link>
        </div>

        {renderNavLinks(isCollapsed)}
        {renderAccountFooter(isCollapsed)}
      </aside>

      {/* Main Workspace Frame */}
      <div className="erp-workspace-frame">
        <header className="erp-mist-bar sticky top-0 z-20 flex min-h-12 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1 sm:px-4 lg:rounded-t-[var(--radius-md)] lg:px-6 print-hidden">
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("platform.toggleMenuAria")}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="size-8 min-h-[max(var(--control-height-sm),var(--target-size))] min-w-[max(var(--control-height-sm),var(--target-size))] shrink-0"
            >
              {mobileMenuOpen ? (
                <X className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <Menu className="size-4 shrink-0" aria-hidden="true" />
              )}
            </Button>
            <span className="erp-type-workspace-title truncate">
              {activeNav ? t(activeNav.labelKey) : t("platform.consoleTitle")}
            </span>
          </div>

          <div className="hidden min-w-0 items-center gap-2 lg:flex">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="platform-sidebar-collapse-toggle"
              onClick={() => void updatePreferences({ sidebarCollapsed: !isCollapsed })}
              aria-label={isCollapsed ? t("shell.expandSidebar") : t("shell.collapseSidebar")}
              title={isCollapsed ? t("shell.expandSidebar") : t("shell.collapseSidebar")}
              className="size-8 min-h-[max(var(--control-height-sm),var(--target-size))] min-w-[max(var(--control-height-sm),var(--target-size))] shrink-0"
            >
              {isCollapsed ? (
                <PanelLeftOpen className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="size-4 shrink-0" aria-hidden="true" />
              )}
            </Button>
            <span className="erp-type-label truncate text-[var(--text-muted)]">
              {t("platform.consoleSubtitle")}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="platform-theme-toggle"
              aria-label={
                resolvedTheme === "DARK"
                  ? `${t("shell.themeLabel")}: ${t("shell.themeOptions.LIGHT")}`
                  : `${t("shell.themeLabel")}: ${t("shell.themeOptions.DARK")}`
              }
              title={
                resolvedTheme === "DARK"
                  ? t("shell.themeOptions.LIGHT")
                  : t("shell.themeOptions.DARK")
              }
              onClick={handleToggleTheme}
              className="size-8 min-h-[max(var(--control-height-sm),var(--target-size))] min-w-[max(var(--control-height-sm),var(--target-size))] shrink-0"
            >
              {resolvedTheme === "DARK" ? (
                <Sun className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="size-4 shrink-0" aria-hidden="true" />
              )}
            </Button>
            <SegmentedControl<AppLocale>
              size="sm"
              ariaLabel={t("shell.localeLabel")}
              value={preferences.locale}
              onChange={(nextLocale) => {
                void updatePreferences({ locale: nextLocale });
              }}
              options={[
                { value: "EN", label: t("auth.localeOptionEn"), testId: "platform-locale-EN" },
                { value: "MY", label: t("auth.localeOptionMy"), testId: "platform-locale-MY" },
              ]}
            />
          </div>
        </header>

        {mobileMenuOpen ? (
          <div className="erp-surface-sidebar border-b border-[var(--border-subtle)] lg:hidden">
            {renderNavLinks(false)}
            {renderAccountFooter(false)}
          </div>
        ) : null}

        <main className="w-full min-w-0 flex-1 px-3 py-4 sm:px-4 sm:py-5 lg:px-6">{children}</main>
      </div>

      <ModalDialog
        open={signOutDialogOpen}
        onClose={() => {
          if (!isSigningOut) {
            setSignOutDialogOpen(false);
          }
        }}
        closeOnBackdropClick={!isSigningOut}
        maxWidthClassName="max-w-md"
        testId="platform-sign-out-dialog"
        title={t("shell.signOutConfirmTitle")}
        description={t("shell.signOutConfirmDesc")}
      >
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            autoFocus
            data-testid="platform-sign-out-cancel-button"
            disabled={isSigningOut}
            onClick={() => setSignOutDialogOpen(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            data-testid="platform-sign-out-confirm-button"
            disabled={isSigningOut}
            onClick={() => void handleConfirmLogout()}
          >
            {isSigningOut ? t("shell.signingOut") : t("common.signOut")}
          </Button>
        </div>
      </ModalDialog>
    </div>
  );
}
