"use client";

import {
  Activity,
  Building2,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ReceiptText,
  Shield,
  Sun,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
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

  const navLinks = (
    <nav aria-label={t("platform.consoleTitle")} className="flex flex-1 flex-col gap-0.5 p-2.5">
      {PLATFORM_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileMenuOpen(false)}
            className={cn(
              "erp-type-navigation-label flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control-web)] px-2.5 py-1.5 transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] lg:min-h-9",
              active
                ? "erp-nav-active font-semibold"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                active ? "text-[var(--accent-interactive)]" : "text-[var(--text-muted)]",
              )}
              aria-hidden="true"
            />
            <span className="truncate">{t(item.labelKey)}</span>
          </Link>
        );
      })}
    </nav>
  );

  const accountFooter = (
    <div className="border-t border-[var(--border-subtle)] p-3">
      <div className="mb-2.5 min-w-0 px-1">
        <p className="erp-type-label truncate text-[var(--text-primary)]">
          {session?.user.fullName}
        </p>
        <p className="erp-type-caption truncate text-[var(--text-muted)]">{session?.user.email}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full justify-start gap-2"
        data-testid="platform-logout-button"
        onClick={() => {
          setMobileMenuOpen(false);
          setSignOutDialogOpen(true);
        }}
      >
        <LogOut className="size-4 shrink-0" aria-hidden="true" />
        <span>{t("common.signOut")}</span>
      </Button>
    </div>
  );

  return (
    <div
      lang={locale === "MY" ? "my" : "en"}
      data-locale={locale}
      data-testid="platform-shell"
      className={cn(
        "flex min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]",
        locale === "MY" && "font-myanmar",
      )}
    >
      {/* Desktop Sidebar */}
      <aside className="erp-surface-sidebar sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-[var(--border-subtle)] lg:flex">
        <Link
          href="/platform"
          className="flex h-12 items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 transition-colors hover:bg-[var(--bg-surface-muted)]/60"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
          >
            <Shield className="size-4 shrink-0" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="erp-type-workspace-title truncate">{t("platform.consoleTitle")}</p>
            <p className="erp-type-caption truncate text-[var(--text-muted)]">
              {t("platform.masterRoleBadge")}
            </p>
          </div>
        </Link>

        {navLinks}
        {accountFooter}
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="erp-mist-bar sticky top-0 z-20 flex h-12 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 sm:px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("platform.toggleMenuAria")}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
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
            {navLinks}
            {accountFooter}
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-4 sm:px-4 sm:py-5 lg:px-6">
          {children}
        </main>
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
