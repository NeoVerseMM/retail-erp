"use client";

import { Command, LayoutGrid, LogOut, Monitor, Moon, PanelLeft, Sun, Columns2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";
import type { NavigationLayout, ThemePreference } from "@/providers/preferences-helpers";

interface AdminUtilityBarProps {
  readonly onOpenCommandPalette: () => void;
  readonly showSidebarToggle?: boolean;
}

export function AdminUtilityBar({
  onOpenCommandPalette,
  showSidebarToggle = false,
}: AdminUtilityBarProps) {
  const router = useRouter();
  const { session, logout, switchTenant } = useAuth();
  const { preferences, isSaving, updatePreferences } = usePreferences();
  const { t } = useI18n();
  const [isSwitchingWorkspace, setIsSwitchingWorkspace] = useState(false);

  const tenant = session?.tenant;
  if (!session || !tenant) {
    return null;
  }

  const activeMemberships = session.memberships.filter(
    (m) => m.status === "ACTIVE" && m.tenantStatus !== "SUSPENDED",
  );

  async function handleSignOut(): Promise<void> {
    await logout();
    router.replace("/login");
  }

  async function handleWorkspaceChange(nextTenantId: string): Promise<void> {
    if (!nextTenantId || nextTenantId === tenant?.id) {
      return;
    }
    setIsSwitchingWorkspace(true);
    try {
      await switchTenant(nextTenantId);
    } finally {
      setIsSwitchingWorkspace(false);
    }
  }

  const layoutOptions: ReadonlyArray<{
    readonly value: NavigationLayout;
    readonly label: string;
    readonly icon: typeof PanelLeft;
  }> = [
    { value: "DRAWER", label: t.shell.layoutOptions.DRAWER, icon: PanelLeft },
    { value: "TOP_MENU", label: t.shell.layoutOptions.TOP_MENU, icon: Columns2 },
    { value: "TILES", label: t.shell.layoutOptions.TILES, icon: LayoutGrid },
  ];

  const themeOptions: ReadonlyArray<{
    readonly value: ThemePreference;
    readonly label: string;
    readonly icon: typeof Sun;
  }> = [
    { value: "LIGHT", label: t.shell.themeOptions.LIGHT, icon: Sun },
    { value: "DARK", label: t.shell.themeOptions.DARK, icon: Moon },
    { value: "SYSTEM", label: t.shell.themeOptions.SYSTEM, icon: Monitor },
  ];

  return (
    <div className="print-hidden border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          {showSidebarToggle ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="sidebar-collapse-toggle"
              aria-label={
                preferences.sidebarCollapsed ? t.shell.expandSidebar : t.shell.collapseSidebar
              }
              title={preferences.sidebarCollapsed ? t.shell.expandSidebar : t.shell.collapseSidebar}
              onClick={() =>
                void updatePreferences({ sidebarCollapsed: !preferences.sidebarCollapsed })
              }
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-50">{tenant.name}</span>
            {tenant.nameSecondary && tenant.nameSecondary !== tenant.name ? (
              <span className="font-myanmar text-xs text-slate-600 dark:text-slate-300">
                {tenant.nameSecondary}
              </span>
            ) : null}
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {tenant.defaultCurrency} ({tenant.currencyScale} decimals)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeMemberships.length > 1 ? (
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="sr-only">{t.shell.workspaceSwitcherLabel}</span>
              <select
                aria-label={t.shell.workspaceSwitcherLabel}
                data-testid="header-workspace-switcher"
                disabled={isSwitchingWorkspace}
                value={tenant.id}
                onChange={(e) => void handleWorkspaceChange(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-sky-400"
              >
                {activeMemberships.map((m) => (
                  <option key={m.tenantId} value={m.tenantId}>
                    {m.tenantName} ({m.workspaceMode})
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="command-palette-trigger"
            className="h-8 gap-1.5 px-2.5 text-xs"
            onClick={onOpenCommandPalette}
          >
            <Command className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.shell.commandPaletteButton}</span>
          </Button>

          <div
            role="group"
            aria-label={t.shell.layoutLabel}
            data-testid="header-layout-switcher"
            className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800"
          >
            {layoutOptions.map((opt) => {
              const Icon = opt.icon;
              const active = preferences.navigationLayout === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`layout-option-${opt.value}`}
                  aria-pressed={active}
                  disabled={isSaving}
                  onClick={() => void updatePreferences({ navigationLayout: opt.value })}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-sky-300"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label={t.shell.themeLabel}
            data-testid="header-theme-switcher"
            className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800"
          >
            {themeOptions.map((opt) => {
              const Icon = opt.icon;
              const active = preferences.themeMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`theme-option-${opt.value}`}
                  aria-pressed={active}
                  aria-label={opt.label}
                  title={opt.label}
                  disabled={isSaving}
                  onClick={() => void updatePreferences({ themeMode: opt.value })}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-sky-300"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label={t.shell.localeLabel}
            data-testid="header-locale-switcher"
            className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800"
          >
            <button
              type="button"
              data-testid="locale-option-EN"
              aria-pressed={preferences.locale === "EN"}
              disabled={isSaving}
              onClick={() => void updatePreferences({ locale: "EN" })}
              className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                preferences.locale === "EN"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-sky-300"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              data-testid="locale-option-MY"
              aria-pressed={preferences.locale === "MY"}
              disabled={isSaving}
              onClick={() => void updatePreferences({ locale: "MY" })}
              className={`font-myanmar rounded px-2 py-1 text-xs font-semibold transition-colors ${
                preferences.locale === "MY"
                  ? "bg-white text-slate-950 shadow-xs dark:bg-slate-950 dark:text-sky-300"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              မြန်မာ
            </button>
          </div>

          <span className="hidden text-xs text-slate-500 dark:text-slate-400 md:inline">
            {session.user.email}
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="sign-out-button"
            className="h-8 gap-1.5 px-2.5 text-xs"
            onClick={() => void handleSignOut()}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.common.signOut}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
