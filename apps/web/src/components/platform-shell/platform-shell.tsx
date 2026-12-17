"use client";

import {
  Activity,
  Building2,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ReceiptText,
  Shield,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslationKey } from "@/i18n/types";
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
  const { preferences, updatePreferences } = usePreferences();
  const { t, locale } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isActive = (item: PlatformNavItem): boolean => {
    if (item.matchExact) {
      return pathname === item.href;
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  async function handleLogout(): Promise<void> {
    await logout();
    router.replace("/login/platform");
  }

  const navContent = (
    <nav aria-label={t("platform.consoleTitle")} className="flex flex-1 flex-col gap-1 p-3">
      {PLATFORM_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileMenuOpen(false)}
            className={`erp-type-nav-label flex min-h-[38px] items-center gap-2.5 rounded-[var(--radius-control-web)] px-3 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
              active
                ? "bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{t(item.labelKey)}</span>
          </Link>
        );
      })}

      <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
        <Button asChild size="sm" className="w-full" data-testid="platform-nav-register-shop">
          <Link href="/platform/tenants/new" onClick={() => setMobileMenuOpen(false)}>
            <Plus className="size-4" aria-hidden="true" />
            <span>{t("platform.registerShopButton")}</span>
          </Link>
        </Button>
      </div>
    </nav>
  );

  return (
    <div
      lang={locale === "MY" ? "my" : "en"}
      data-locale={locale}
      data-testid="platform-shell"
      className={`flex min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        locale === "MY" ? "font-myanmar" : ""
      }`}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-[var(--border-subtle)] px-4">
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
          >
            <Shield className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="erp-type-subsection-title truncate">{t("platform.consoleTitle")}</p>
            <p className="erp-type-caption truncate text-[var(--text-muted)]">
              {t("platform.masterRoleBadge")}
            </p>
          </div>
        </div>

        {navContent}

        <div className="border-t border-[var(--border-subtle)] p-3">
          <div className="mb-2.5 min-w-0 px-1">
            <p className="erp-type-label truncate text-[var(--text-primary)]">
              {session?.user.fullName}
            </p>
            <p className="erp-type-caption truncate text-[var(--text-muted)]">
              {session?.user.email}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-start gap-2"
            data-testid="platform-logout-button"
            onClick={() => void handleLogout()}
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            <span>{t("common.signOut")}</span>
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 lg:px-6">
          <div className="flex items-center gap-2.5 lg:hidden">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("platform.toggleMenuAria")}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? (
                <X className="size-4" aria-hidden="true" />
              ) : (
                <Menu className="size-4" aria-hidden="true" />
              )}
            </Button>
            <span className="erp-type-subsection-title truncate">{t("platform.consoleTitle")}</span>
          </div>

          <div className="hidden lg:flex lg:items-center lg:gap-2">
            <span className="erp-type-caption rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-medium text-[var(--text-secondary)]">
              {t("platform.consoleSubtitle")}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="lg:hidden"
              onClick={() => void handleLogout()}
            >
              <LogOut className="size-3.5" aria-hidden="true" />
              <span>{t("common.signOut")}</span>
            </Button>
          </div>
        </header>

        {mobileMenuOpen ? (
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:hidden">
            {navContent}
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
