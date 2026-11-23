"use client";

import Link from "next/link";
import { useId, useRef, type CSSProperties } from "react";
import {
  Check,
  ChevronDown,
  Columns2,
  LayoutGrid,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  SlidersHorizontal,
  Sun,
  UserCircle,
} from "lucide-react";
import { LiveWorkspaceBadge } from "@/components/erp-shell/environment-banner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import type { ModuleKey } from "@/i18n/types";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";
import type { NavigationLayout, ThemePreference } from "@/providers/preferences-helpers";

interface AdminUtilityBarProps {
  readonly activeModuleKey: ModuleKey;
  readonly onOpenCommandPalette: () => void;
  readonly onOpenMobileDrawer?: () => void;
}

type AnchorButtonStyle = CSSProperties & { anchorName?: string };
type AnchorPopoverStyle = CSSProperties & { positionAnchor?: string };

function formatWorkspaceOptionLabel(tenantName: string, workspaceMode: string): string {
  const compactName = tenantName.replace(/\s*[—-]\s*(Demo Workspace|UAT Sandbox)$/i, "").trim();
  return `${compactName || tenantName} (${workspaceMode})`;
}

export function AdminUtilityBar({
  activeModuleKey,
  onOpenCommandPalette,
  onOpenMobileDrawer,
}: AdminUtilityBarProps) {
  const { session, switchTenant, logout } = useAuth();
  const { preferences, updatePreferences, isSaving } = usePreferences();
  const { t } = useI18n();
  const viewPopoverId = useId();
  const viewTriggerRef = useRef<HTMLButtonElement>(null);
  const viewPopoverRef = useRef<HTMLDivElement>(null);

  if (!session?.tenant) {
    return null;
  }

  const tenant = session.tenant;
  const activeMemberships = session.memberships.filter(
    (membership) => membership.status === "ACTIVE" && membership.tenantStatus !== "SUSPENDED",
  );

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

  const isTiles = preferences.navigationLayout === "TILES";
  const isDrawer = preferences.navigationLayout === "DRAWER";
  const viewAnchorName = "--erp-view-display-trigger";
  const triggerStyle: AnchorButtonStyle = { anchorName: viewAnchorName };
  const popoverStyle: AnchorPopoverStyle = { positionAnchor: viewAnchorName };

  function syncViewPopoverFallback(): void {
    const trigger = viewTriggerRef.current;
    const popover = viewPopoverRef.current;
    if (!trigger || !popover) {
      return;
    }
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("position-area", "block-end")
    ) {
      popover.style.top = "";
      popover.style.left = "";
      popover.style.right = "";
      popover.style.position = "";
      popover.style.margin = "";
      return;
    }
    const rect = trigger.getBoundingClientRect();
    popover.style.position = "fixed";
    popover.style.margin = "0";
    popover.style.top = `${Math.round(rect.bottom + 6)}px`;
    popover.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
    popover.style.left = "auto";
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-sm sm:px-4 print-hidden dark:border-slate-800 dark:bg-slate-900/95">
      <div className="flex min-h-14 items-center justify-between gap-2">
        {/* Left cluster: menu trigger / collapse / single TILES nav + tenant identity */}
        <div
          data-testid="header-left-cluster"
          className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2"
        >
          {!isTiles && onOpenMobileDrawer ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="mobile-nav-trigger"
              onClick={onOpenMobileDrawer}
              aria-label={t.shell.openNavMenu}
              className="shrink-0 lg:hidden"
            >
              <Menu className="size-4" aria-hidden="true" />
            </Button>
          ) : null}

          {isDrawer ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="sidebar-collapse-toggle"
              onClick={() =>
                void updatePreferences({ sidebarCollapsed: !preferences.sidebarCollapsed })
              }
              aria-label={
                preferences.sidebarCollapsed ? t.shell.expandSidebar : t.shell.collapseSidebar
              }
              title={preferences.sidebarCollapsed ? t.shell.expandSidebar : t.shell.collapseSidebar}
              className="hidden shrink-0 lg:inline-flex"
            >
              {preferences.sidebarCollapsed ? (
                <PanelLeftOpen className="size-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="size-4" aria-hidden="true" />
              )}
            </Button>
          ) : null}

          {isTiles ? (
            <nav
              aria-label={t.shell.primaryNavLabel}
              className="flex shrink-0 items-center gap-1.5"
            >
              <Link
                href="/admin"
                data-testid="tiles-all-modules-button"
                aria-current={activeModuleKey === "dashboard" ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeModuleKey === "dashboard"
                    ? "border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                    : "border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t.common.allModules}</span>
              </Link>
              {activeModuleKey !== "dashboard" ? (
                <span className="hidden text-xs font-medium text-slate-600 sm:inline dark:text-slate-300">
                  / {t.nav[activeModuleKey]}
                </span>
              ) : null}
            </nav>
          ) : null}

          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2">
            <span
              className={`min-w-0 truncate text-sm font-semibold text-slate-900 sm:max-w-[220px] dark:text-slate-100 ${
                isDrawer && !preferences.sidebarCollapsed ? "lg:hidden" : ""
              }`}
            >
              {tenant.name}
            </span>
            <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 2xl:inline dark:bg-slate-800 dark:text-slate-300">
              {tenant.defaultCurrency}
            </span>
            <LiveWorkspaceBadge />
          </div>
        </div>

        {/* Right cluster: Quick Search, Workspace Switcher, Profile, Unified View & Display Popover, Sign out */}
        <div
          data-testid="header-right-cluster"
          className="flex shrink-0 items-center gap-1.5 sm:gap-2"
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="command-palette-trigger"
            onClick={onOpenCommandPalette}
            aria-label={t.shell.commandPaletteTitle}
            className="min-h-8 gap-1.5 px-2.5 text-xs leading-snug 2xl:gap-2.5"
          >
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden 2xl:inline">{t.shell.commandPaletteButton}</span>
            <kbd className="hidden rounded border border-slate-300 bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-600 2xl:inline dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">
              ⌘K
            </kbd>
          </Button>

          {activeMemberships.length > 1 ? (
            <label className="hidden items-center md:inline-flex">
              <span className="sr-only">{t.shell.workspaceSwitcherLabel}</span>
              <select
                aria-label={t.shell.workspaceSwitcherLabel}
                data-testid="header-workspace-switcher"
                value={tenant.id}
                onChange={(event) => {
                  const nextId = event.target.value;
                  if (nextId && nextId !== tenant.id) {
                    void switchTenant(nextId);
                  }
                }}
                className="erp-select inline-block h-9 w-36 truncate rounded-md border border-slate-300 bg-white py-1.5 pr-8 pl-2.5 text-xs leading-normal font-medium text-slate-900 shadow-xs focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:outline-none lg:w-44 2xl:w-48 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-sky-400"
              >
                {activeMemberships.map((membership) => (
                  <option key={membership.tenantId} value={membership.tenantId}>
                    {formatWorkspaceOptionLabel(membership.tenantName, membership.workspaceMode)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <Link
            href="/admin/profile"
            data-testid="header-user-profile-link"
            title={t.shell.myProfileLinkLabel}
            className="hidden max-w-[160px] items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 2xl:inline-flex dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <UserCircle
              className="size-3.5 shrink-0 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <span className="truncate">{session.user.fullName || session.user.email}</span>
          </Link>

          {/* Unified Display & Preferences Dropdown across all viewports */}
          <div>
            <Button
              ref={viewTriggerRef}
              type="button"
              variant="outline"
              size="sm"
              popoverTarget={viewPopoverId}
              style={triggerStyle}
              onClick={syncViewPopoverFallback}
              data-testid="header-view-display-trigger"
              aria-label={t.shell.viewDisplayButton}
              className="min-h-8 gap-1.5 px-2.5 text-xs leading-snug"
            >
              <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{t.shell.viewDisplayButton}</span>
              <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 md:inline dark:bg-slate-800 dark:text-slate-200">
                {preferences.locale === "MY" ? "မြန်မာ" : "EN"}
              </span>
              <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
            </Button>

            <div
              ref={viewPopoverRef}
              id={viewPopoverId}
              popover="auto"
              data-erp-popover="true"
              data-erp-popover-align="end"
              style={popoverStyle}
              data-testid="header-view-display-popover"
              className="w-72 max-w-[calc(100vw-1rem)] space-y-3.5 p-3.5"
            >
              {activeMemberships.length > 1 ? (
                <div className="space-y-1.5 md:hidden">
                  <label
                    htmlFor="popover-workspace-select"
                    className="block text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400"
                  >
                    {t.shell.workspaceSwitcherLabel}
                  </label>
                  <select
                    id="popover-workspace-select"
                    aria-label={t.shell.workspaceSwitcherLabel}
                    data-testid="popover-workspace-switcher"
                    value={tenant.id}
                    onChange={(event) => {
                      const nextId = event.target.value;
                      if (nextId && nextId !== tenant.id) {
                        void switchTenant(nextId);
                      }
                      try {
                        viewPopoverRef.current?.hidePopover?.();
                      } catch {
                        // Ignore if already closed.
                      }
                    }}
                    className="erp-select inline-block h-9 w-full truncate rounded-md border border-slate-300 bg-white py-1.5 pr-8 pl-2.5 text-xs leading-normal font-medium text-slate-900 shadow-xs focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-sky-400"
                  >
                    {activeMemberships.map((membership) => (
                      <option key={membership.tenantId} value={membership.tenantId}>
                        {formatWorkspaceOptionLabel(
                          membership.tenantName,
                          membership.workspaceMode,
                        )}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {t.shell.layoutLabel}
                </p>
                <div className="grid grid-cols-3 gap-1">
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
                        onClick={() => {
                          void updatePreferences({ navigationLayout: opt.value });
                          try {
                            viewPopoverRef.current?.hidePopover?.();
                          } catch {
                            // Ignore if already closed.
                          }
                        }}
                        className={`flex flex-col items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-center text-[11px] leading-tight font-medium ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                            : "border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        }`}
                      >
                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {t.shell.themeLabel}
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {themeOptions.map((opt) => {
                    const Icon = opt.icon;
                    const active = preferences.themeMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        data-testid={`theme-option-${opt.value}`}
                        aria-pressed={active}
                        disabled={isSaving}
                        onClick={() => void updatePreferences({ themeMode: opt.value })}
                        className={`flex flex-col items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-center text-[11px] leading-tight font-medium ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                            : "border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        }`}
                      >
                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {t.shell.localeLabel}
                </p>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    data-testid="locale-option-EN"
                    aria-pressed={preferences.locale === "EN"}
                    disabled={isSaving}
                    onClick={() => void updatePreferences({ locale: "EN" })}
                    className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold ${
                      preferences.locale === "EN"
                        ? "border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                        : "border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    {preferences.locale === "EN" ? (
                      <Check className="size-3 shrink-0" aria-hidden="true" />
                    ) : null}
                    <span>EN</span>
                  </button>
                  <button
                    type="button"
                    data-testid="locale-option-MY"
                    aria-pressed={preferences.locale === "MY"}
                    disabled={isSaving}
                    onClick={() => void updatePreferences({ locale: "MY" })}
                    className={`font-myanmar flex min-h-8 items-center justify-center gap-1 rounded-md border px-2.5 py-1.5 text-xs leading-relaxed font-semibold ${
                      preferences.locale === "MY"
                        ? "border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                        : "border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    {preferences.locale === "MY" ? (
                      <Check className="size-3 shrink-0" aria-hidden="true" />
                    ) : null}
                    <span>မြန်မာ</span>
                  </button>
                </div>
              </div>

              <Link
                href="/admin/profile"
                data-testid="popover-user-profile-link"
                onClick={() => {
                  try {
                    viewPopoverRef.current?.hidePopover?.();
                  } catch {
                    // Ignore if already closed.
                  }
                }}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 2xl:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <UserCircle
                    className="size-4 shrink-0 text-slate-500 dark:text-slate-400"
                    aria-hidden="true"
                  />
                  <span className="truncate">{session.user.fullName || session.user.email}</span>
                </span>
                <span className="shrink-0 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                  {t.shell.myProfileLinkLabel}
                </span>
              </Link>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="sign-out-button"
            onClick={() => void logout()}
            aria-label={t.common.signOut}
            className="gap-1.5 px-2.5 text-xs"
          >
            <LogOut className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{t.common.signOut}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
